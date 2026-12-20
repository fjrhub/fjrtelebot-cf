import { Context, InputFile } from "grammy";

/**
 * Media downloader untuk Telegram Bot di Cloudflare Workers.
 *
 * Perbedaan penting vs versi Node lokal:
 * 1. FormData di Workers TIDAK mendukung ReadableStream, jadi response body
 *    CDN harus di-buffer (Uint8Array) dulu sebelum dibungkus InputFile.
 * 2. Workers maksimal 6 koneksi fetch terbuka simultan & 50 subrequest per
 *    invocation (free plan) -> download dibatasi MAX_PARALLEL_DOWNLOADS.
 * 3. Telegram: photo max 10 MB, video max 50 MB (multipart) -> guard ukuran.
 * 4. Isolate Workers hanya punya 128 MB memory -> media yang melebihi limit
 *    dibuang (log ke wrangler tail), bukan diupload lalu gagal.
 */

// --- Constants ---
const API_BASE_URL = "https://api-faa.my.id/faa";
const MAX_MEDIA_GROUP_SIZE = 10; // Batas Telegram: max 10 item per media group
const MAX_PARALLEL_DOWNLOADS = 3; // Jaga di bawah batas 6 koneksi simultan Workers
const BATCH_DELAY_MS = 800;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // Telegram: photo max 10 MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // Telegram: video max 50 MB

const DEFAULT_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Referer: "https://www.tiktok.com/",
  Origin: "https://www.tiktok.com",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,id;q=0.8",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "cross-site",
};

// --- Small Helpers ---
function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function errStack(err: unknown): string {
  return err instanceof Error && err.stack ? err.stack : String(err);
}

/**
 * Peta item secara paralel dengan batas concurrency, hasil tetap urut.
 * (Workers: max 6 koneksi terbuka per invocation, jadi Promise.all polos
 * untuk 10 file sekaligus bisa error / hang.)
 */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

interface DownloadedMedia {
  type: "photo" | "video";
  buffer: Uint8Array;
  filename: string;
}

/**
 * Download satu media dan buffer ke Uint8Array.
 *
 * PENTING (Cloudflare Workers): FormData tidak mendukung ReadableStream,
 * sehingga `new InputFile(res.body, ...)` gagal saat upload multipart ke
 * Telegram. Karena itu body di-buffer dulu via res.arrayBuffer().
 */
async function downloadMedia(mediaUrl: string, index: number): Promise<DownloadedMedia | null> {
  try {
    const res = await fetch(mediaUrl, { headers: DEFAULT_HEADERS });
    if (!res.ok) {
      // Status 403/302 dari CDN biasanya berarti URL IP-locked atau
      // IP datacenter Cloudflare diblokir. Cek dengan `npx wrangler tail`.
      console.error(
        `[Download] HTTP ${res.status} untuk media #${index}: ${mediaUrl.slice(0, 100)}...`
      );
      return null;
    }

    const buffer = new Uint8Array(await res.arrayBuffer());
    const contentType = res.headers.get("content-type") || "";
    let type: "photo" | "video" =
      contentType.includes("video") || mediaUrl.includes(".mp4") ? "video" : "photo";

    // Guard ukuran sesuai limit Telegram. Foto > 10 MB hampir pasti sebenarnya
    // video yang salah terdeteksi (CDN sering kirim content-type octet-stream).
    const maxBytes = type === "video" ? MAX_VIDEO_BYTES : MAX_PHOTO_BYTES;
    if (buffer.byteLength > maxBytes) {
      if (type === "photo" && buffer.byteLength <= MAX_VIDEO_BYTES) {
        console.warn(
          `[Download] Media #${index} ${buffer.byteLength} bytes > 10MB, direklasifikasi sebagai video`
        );
        type = "video";
      } else {
        console.error(
          `[Download] Media #${index} ${buffer.byteLength} bytes melebihi limit Telegram, dilewati`
        );
        return null;
      }
    }

    const ext = type === "video" ? ".mp4" : ".jpeg";
    return {
      type,
      buffer,
      filename: `media_${Date.now()}_${index}${ext}`,
    };
  } catch (err) {
    console.error(`[Download] Gagal fetch media #${index}:`, errStack(err));
    return null;
  }
}

// --- Main Execution ---
export async function executeDownload(
  ctx: Context,
  url: string,
  excludedSlides: number[],
  platform: string
) {
  const chatId = ctx.chat?.id;
  const userId = ctx.from?.id;
  if (!chatId || !userId) return;

  const mention = ctx.from.username ? `@${ctx.from.username}` : ctx.from.first_name;

  try {
    await ctx.api.sendChatAction(chatId, "upload_photo").catch(() => {});

    const endpoint =
      platform === "Instagram" ? "/igdl" : platform === "TikTok" ? "/tiktok" : null;

    if (!endpoint) {
      await ctx.reply(`⚠️ Platform <b>${escapeHtml(platform)}</b> belum disupport.`, {
        parse_mode: "HTML",
      });
      return;
    }

    const apiUrl = `${API_BASE_URL}${endpoint}?url=${encodeURIComponent(url)}`;
    const apiRes = await fetch(apiUrl, { headers: DEFAULT_HEADERS });

    if (!apiRes.ok) throw new Error(`API Downloader HTTP ${apiRes.status}`);

    const apiData = (await apiRes.json()) as any;
    if (!apiData.status || !apiData.result) {
      throw new Error(`API Downloader gagal: ${apiData.message || "Response tidak valid"}`);
    }

    const result = apiData.result;
    const caption = `📥 Sender: <a href="tg://user?id=${userId}">${escapeHtml(mention)}</a>`;

    if (platform === "Instagram") {
      await handleInstagram(ctx, result, excludedSlides, caption);
    } else if (platform === "TikTok") {
      await handleTikTok(ctx, result, excludedSlides, caption);
    }
  } catch (err) {
    // Log stack penuh supaya terbaca di `npx wrangler tail`
    console.error(`[Download Error] ChatId: ${chatId}\n`, errStack(err));
    await ctx
      .reply(`❌ Gagal memproses:\n<code>${escapeHtml(errMessage(err))}</code>`, {
        parse_mode: "HTML",
      })
      .catch(() => {});
  }
}

// --- Platform Handlers ---
async function handleInstagram(
  ctx: Context,
  result: any,
  excludedSlides: number[],
  caption: string
) {
  let mediaUrls = result.url;
  if (typeof mediaUrls === "string") mediaUrls = [mediaUrls];

  if (!Array.isArray(mediaUrls) || mediaUrls.length === 0) {
    throw new Error("Tidak ada media di hasil API Instagram.");
  }

  const metaIsVideo = result.metadata?.isVideo;
  const isVideo =
    metaIsVideo === true ||
    metaIsVideo === "true" ||
    (typeof mediaUrls[0] === "string" && (mediaUrls[0] as string).includes(".mp4"));

  if (isVideo || mediaUrls.length === 1) {
    await sendSingleMedia(ctx, mediaUrls[0], isVideo, caption);
  } else {
    await sendMediaGroup(ctx, mediaUrls, excludedSlides, caption);
  }
}

async function handleTikTok(
  ctx: Context,
  result: any,
  excludedSlides: number[],
  caption: string
) {
  if (result.type === "video") {
    const videoUrl =
      result.alternatives?.selected ||
      result.alternatives?.hd ||
      (typeof result.data === "string" ? result.data : null);
    if (!videoUrl) throw new Error("URL video TikTok tidak ditemukan.");
    await sendSingleMedia(ctx, videoUrl, true, caption);
  } else if (result.type === "image") {
    let imageUrls: string[] = [];
    if (Array.isArray(result.data)) imageUrls = result.data;
    else if (Array.isArray(result.alternatives)) imageUrls = result.alternatives;
    else if (typeof result.data === "string") imageUrls = [result.data];

    if (imageUrls.length === 0) throw new Error("Tidak ada gambar di hasil API TikTok.");
    await sendMediaGroup(ctx, imageUrls, excludedSlides, caption);
  } else {
    throw new Error(`Tipe TikTok tidak dikenali: ${result.type}`);
  }
}

// --- Media Sending Helpers ---
async function sendSingleMedia(
  ctx: Context,
  mediaUrl: string,
  isVideo: boolean,
  caption: string
) {
  const downloaded = await downloadMedia(mediaUrl, 0);
  if (!downloaded) {
    throw new Error("Gagal download media dari CDN (detail di log wrangler tail).");
  }

  // Jika metadata API bilang photo tapi ternyata video (lihat downloadMedia)
  const finalIsVideo = isVideo || downloaded.type === "video";
  const chatId = ctx.chat!.id;
  const inputFile = new InputFile(downloaded.buffer, downloaded.filename);

  if (finalIsVideo) {
    await ctx.api.sendVideo(chatId, inputFile, {
      caption,
      parse_mode: "HTML",
      supports_streaming: true,
    });
  } else {
    await ctx.api.sendPhoto(chatId, inputFile, { caption, parse_mode: "HTML" });
  }
}

/**
 * sendPhoto dengan fallback ke sendVideo. Content-type dari CDN Instagram/
 * TikTok sering salah (application/octet-stream), jadi kalau Telegram
 * menolak sebagai photo, coba kirim sebagai video.
 */
async function sendPhotoWithFallback(
  ctx: Context,
  chatId: number,
  media: InputFile,
  caption?: string
) {
  try {
    await ctx.api.sendPhoto(chatId, media, { caption, parse_mode: "HTML" });
  } catch (err) {
    console.error("[Download] sendPhoto gagal, mencoba sebagai video:", errMessage(err));
    await ctx.api.sendVideo(chatId, media, {
      caption,
      parse_mode: "HTML",
      supports_streaming: true,
    });
  }
}

async function sendMediaGroup(
  ctx: Context,
  mediaUrls: string[],
  excludedSlides: number[],
  caption: string
) {
  const excludeSet = new Set(
    Array.isArray(excludedSlides)
      ? excludedSlides.filter((n) => typeof n === "number" && n > 0)
      : []
  );
  const filteredUrls = mediaUrls.filter((_, i) => !excludeSet.has(i + 1));

  if (filteredUrls.length === 0) {
    await ctx.reply("⚠️ Semua slide dikecualikan.", { parse_mode: "HTML" });
    return;
  }

  const groups: string[][] = [];
  for (let i = 0; i < filteredUrls.length; i += MAX_MEDIA_GROUP_SIZE) {
    groups.push(filteredUrls.slice(i, i + MAX_MEDIA_GROUP_SIZE));
  }

  const chatId = ctx.chat!.id;

  for (let i = 0; i < groups.length; i++) {
    const chunk = groups[i];

    // Concurrency dibatasi (Workers: max 6 koneksi & 50 subrequest/invocation),
    // hasil tetap urut sesuai index slide.
    const downloadedList = await mapLimit(chunk, MAX_PARALLEL_DOWNLOADS, downloadMedia);

    const mediaGroup = downloadedList
      .filter((item): item is DownloadedMedia => item !== null)
      .map((item, index) => {
        const isFirstItem = i === 0 && index === 0;
        const baseMedia = {
          media: new InputFile(item.buffer, item.filename),
          ...(isFirstItem ? { caption, parse_mode: "HTML" as const } : {}),
        };
        return item.type === "video"
          ? { type: "video" as const, ...baseMedia, supports_streaming: true }
          : { type: "photo" as const, ...baseMedia };
      });

    if (mediaGroup.length > 0) {
      try {
        // Cast ke 'any': grammy typing InputMediaPhoto | InputMediaVideo,
        // array mixed butuh cast standar seperti versi sebelumnya.
        await ctx.api.sendMediaGroup(chatId, mediaGroup as any);
      } catch (err) {
        console.error("[Download] Gagal kirim grup, fallback per-item:", errMessage(err));
        for (const item of mediaGroup) {
          try {
            if (item.type === "photo") {
              await sendPhotoWithFallback(ctx, chatId, item.media, item.caption);
            } else {
              await ctx.api.sendVideo(chatId, item.media, {
                caption: item.caption,
                parse_mode: "HTML",
                supports_streaming: true,
              });
            }
          } catch (itemErr) {
            console.error("[Download] Gagal kirim item:", errMessage(itemErr));
          }
        }
      }
    } else if (i === 0) {
      await ctx.reply("❌ Gagal mengunduh media. Link mungkin expired atau dibatasi.", {
        parse_mode: "HTML",
      });
    }

    if (i < groups.length - 1) {
      await new Promise((r) => setTimeout(r, BATCH_DELAY_MS));
    }
  }
}