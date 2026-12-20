import { Context, InputFile } from "grammy";

// --- Constants ---
const API_BASE_URL = "https://api-faa.my.id/faa";
const MAX_MEDIA_GROUP_SIZE = 10;
const BATCH_DELAY_MS = 800;
const DEFAULT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Referer": "https://www.tiktok.com/",
  "Origin": "https://www.tiktok.com",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,id;q=0.8",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "cross-site",
};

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
    const apiRes = await fetch(apiUrl, { headers: DEFAULT_HEADERS });
    
    if (!apiRes.ok) throw new Error(`API Downloader HTTP ${apiRes.status}`);

    const apiData = (await apiRes.json()) as any;
    if (!apiData.status || !apiData.result) {
      throw new Error(`API Downloader gagal: ${apiData.message || "Response tidak valid"}`);
    }

    const result = apiData.result;
    const caption = `📥 Sender: <a href="tg://user?id=${userId}">${mention}</a>`;

    if (platform === "Instagram") {
      await handleInstagram(ctx, result, excludedSlides, caption);
    } else if (platform === "TikTok") {
      await handleTikTok(ctx, result, excludedSlides, caption);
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
  caption: string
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
  const res = await fetch(mediaUrl, { headers: DEFAULT_HEADERS });
  if (!res.ok) throw new Error(`Gagal download media: HTTP ${res.status}`);

  // PERBAIKAN 1: Gunakan arrayBuffer() alih-alih res.body untuk kompatibilitas Cloudflare Workers
  const buffer = await res.arrayBuffer();
  const ext = isVideo ? ".mp4" : ".jpeg";
  const inputFile = new InputFile(buffer, `media_${Date.now()}${ext}`);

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

  for (let i = 0; i < groups.length; i++) {
    const chunk = groups[i];

    const downloadPromises = chunk.map(async (mediaUrl, index) => {
      try {
        const res = await fetch(mediaUrl, { headers: DEFAULT_HEADERS });
        if (!res.ok) return null;

        const contentType = res.headers.get("content-type") || "";
        const typeItem: "video" | "photo" =
          contentType.includes("video") || mediaUrl.includes(".mp4") ? "video" : "photo";
        const ext = typeItem === "video" ? ".mp4" : ".jpeg";
        const isFirstItem = i === 0 && index === 0;

        // PERBAIKAN 2: Gunakan arrayBuffer() di sini juga
        const buffer = await res.arrayBuffer();
        
        const baseMedia = {
          media: new InputFile(buffer, `media_${Date.now()}_${index}${ext}`),
          ...(isFirstItem ? { caption, parse_mode: "HTML" } : {}),
        };

        if (typeItem === "video") {
          return { type: "video", ...baseMedia, supports_streaming: true };
        }
        return { type: "photo", ...baseMedia };
      } catch (err) {
        console.error(`[Download Item Error]`, err);
        return null;
      }
    });

    const mediaGroup = (await Promise.all(downloadPromises)).filter((item): item is any => item !== null);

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