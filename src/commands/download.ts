import { Context, InputFile } from "grammy";

// --- Constants ---
const API_BASE_URL = "https://api-faa.my.id/faa";
const MAX_MEDIA_GROUP_SIZE = 10;
const DOWNLOAD_CONCURRENCY = 2; // Batas download bersamaan agar aman di memori 128 MB Cloudflare Workers
const BATCH_DELAY_MS = 800;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const API_HEADERS: Record<string, string> = {
  "User-Agent": USER_AGENT,
  Accept: "application/json",
};

function getMediaHeaders(platform: string): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
  };
  if (platform === "TikTok") {
    headers["Referer"] = "https://www.tiktok.com/";
  } else if (platform === "Instagram") {
    headers["Referer"] = "https://www.instagram.com/";
  }
  return headers;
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
      await ctx.reply(`⚠️ Platform <b>${platform}</b> belum disupport.`, {
        parse_mode: "HTML",
      });
      return;
    }

    const apiUrl = `${API_BASE_URL}${endpoint}?url=${encodeURIComponent(url)}`;
    const apiRes = await fetch(apiUrl, { headers: API_HEADERS });

    if (!apiRes.ok) {
      throw new Error(`API Downloader HTTP ${apiRes.status}`);
    }

    // Pastikan response benar-benar JSON (bukan halaman HTML challenge Cloudflare)
    const contentType = apiRes.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error(`API mengembalikan respons non-JSON (${contentType || "unknown"})`);
    }

    const apiData = (await apiRes.json()) as any;
    if (!apiData.status || !apiData.result) {
      throw new Error(`API Downloader gagal: ${apiData.message || "Response tidak valid"}`);
    }

    const result = apiData.result;
    const caption = `📥 Sender: <a href="tg://user?id=${userId}">${mention}</a>`;

    if (platform === "Instagram") {
      await handleInstagram(ctx, result, excludedSlides, caption, platform);
    } else if (platform === "TikTok") {
      await handleTikTok(ctx, result, excludedSlides, caption, platform);
    }
  } catch (err: any) {
    console.error(`[Download Error] ChatId: ${chatId} |`, err.message);
    await ctx
      .reply(`❌ Gagal memproses:\n<code>${err.message}</code>`, { parse_mode: "HTML" })
      .catch(() => {});
  }
}

// --- Platform Handlers ---
async function handleInstagram(
  ctx: Context,
  result: any,
  excludedSlides: number[],
  caption: string,
  platform: string
) {
  let mediaUrls = result.url;
  if (typeof mediaUrls === "string") mediaUrls = [mediaUrls];

  if (!Array.isArray(mediaUrls) || mediaUrls.length === 0) {
    throw new Error("Tidak ada media di hasil API Instagram.");
  }

  const metaIsVideo = result.metadata?.isVideo;
  const isVideo =
    metaIsVideo === true || metaIsVideo === "true" || mediaUrls[0].includes(".mp4");

  if (isVideo || mediaUrls.length === 1) {
    await sendSingleMedia(ctx, mediaUrls[0], isVideo, caption, platform);
  } else {
    await sendMediaGroup(ctx, mediaUrls, excludedSlides, caption, platform);
  }
}

async function handleTikTok(
  ctx: Context,
  result: any,
  excludedSlides: number[],
  caption: string,
  platform: string
) {
  if (result.type === "video") {
    const videoUrl =
      result.alternatives?.selected ||
      result.alternatives?.hd ||
      (typeof result.data === "string" ? result.data : null);
    if (!videoUrl) throw new Error("URL video TikTok tidak ditemukan.");
    await sendSingleMedia(ctx, videoUrl, true, caption, platform);
  } else if (result.type === "image") {
    let imageUrls: string[] = [];
    if (Array.isArray(result.data)) imageUrls = result.data;
    else if (Array.isArray(result.alternatives)) imageUrls = result.alternatives;
    else if (typeof result.data === "string") imageUrls = [result.data];

    if (imageUrls.length === 0) throw new Error("Tidak ada gambar di hasil API TikTok.");
    await sendMediaGroup(ctx, imageUrls, excludedSlides, caption, platform);
  } else {
    throw new Error(`Tipe TikTok tidak dikenali: ${result.type}`);
  }
}

// --- Media Sending Helpers ---
async function sendSingleMedia(
  ctx: Context,
  mediaUrl: string,
  isVideo: boolean,
  caption: string,
  platform: string
) {
  const res = await fetch(mediaUrl, { headers: getMediaHeaders(platform) });
  if (!res.ok) throw new Error(`Gagal download media: HTTP ${res.status}`);

  const buffer = await res.arrayBuffer();
  if (buffer.byteLength === 0) throw new Error("File media kosong.");

  const ext = isVideo ? ".mp4" : ".jpeg";
  const inputFile = new InputFile(new Uint8Array(buffer), `media_${Date.now()}${ext}`);

  if (isVideo) {
    await ctx.api.sendVideo(ctx.chat!.id, inputFile, {
      caption,
      parse_mode: "HTML",
      supports_streaming: true,
    });
  } else {
    await ctx.api.sendPhoto(ctx.chat!.id, inputFile, { caption, parse_mode: "HTML" });
  }
}

async function sendMediaGroup(
  ctx: Context,
  mediaUrls: string[],
  excludedSlides: number[],
  caption: string,
  platform: string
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

  const mediaHeaders = getMediaHeaders(platform);

  for (let i = 0; i < groups.length; i++) {
    const chunk = groups[i];
    const mediaGroup: any[] = [];

    // Download bertahap (per DOWNLOAD_CONCURRENCY) agar tidak OOM di Cloudflare Workers
    for (let j = 0; j < chunk.length; j += DOWNLOAD_CONCURRENCY) {
      const subChunk = chunk.slice(j, j + DOWNLOAD_CONCURRENCY);
      const subPromises = subChunk.map(async (mediaUrl, subIndex) => {
        const index = j + subIndex;
        try {
          const res = await fetch(mediaUrl, { headers: mediaHeaders });
          if (!res.ok) return null;

          const buffer = await res.arrayBuffer();
          if (buffer.byteLength === 0) return null;

          const contentType = res.headers.get("content-type") || "";
          const typeItem: "video" | "photo" =
            contentType.includes("video") || mediaUrl.includes(".mp4") ? "video" : "photo";
          const ext = typeItem === "video" ? ".mp4" : ".jpeg";
          const isFirstItem = i === 0 && index === 0;

          const baseMedia = {
            media: new InputFile(
              new Uint8Array(buffer),
              `media_${Date.now()}_${index}${ext}`
            ),
            ...(isFirstItem ? { caption, parse_mode: "HTML" } : {}),
          };

          if (typeItem === "video") {
            return { type: "video", ...baseMedia, supports_streaming: true };
          }
          return { type: "photo", ...baseMedia };
        } catch {
          return null;
        }
      });

      const downloaded = (await Promise.all(subPromises)).filter(
        (item): item is any => item !== null
      );
      mediaGroup.push(...downloaded);
    }

    if (mediaGroup.length > 0) {
      try {
        await ctx.api.sendMediaGroup(ctx.chat!.id, mediaGroup as any);
      } catch (err: any) {
        console.error("[Download] Gagal kirim grup, fallback per-item:", err.message);
        for (const item of mediaGroup) {
          if (item.type === "photo") {
            await ctx.api.sendPhoto(ctx.chat!.id, item.media, {
              caption: item.caption,
              parse_mode: "HTML",
            });
          } else {
            await ctx.api.sendVideo(ctx.chat!.id, item.media, {
              caption: item.caption,
              parse_mode: "HTML",
              supports_streaming: true,
            });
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