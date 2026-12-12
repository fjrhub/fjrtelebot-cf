import { Bot } from "grammy";

export function registerMessageHandler(bot: Bot) {
  bot.on("message:text", async (ctx) => {
    const input = ctx.message.text.trim();
    if (!input) return;

    // 1. Parsing URL & Slide Exclusion (Mendukung format: "url -1, 2" atau "url -12")
    let mediaUrl = input;
    let excludedSlides: number[] = [];
    
    const match = input.match(/^(.+?)\s*-\s*([\d,\s]+)$/);
    if (match) {
      mediaUrl = match[1].trim();
      excludedSlides = match[2]
        .split(/[\s,]+/) // Pisah berdasarkan koma atau spasi
        .map(Number)
        .filter((n) => !isNaN(n) && n > 0); // Hanya ambil angka valid > 0
    }

    // 2. Cek Regex Sosmed
    const tiktokRegex = /(?:https?:\/\/)?(?:www\.|vm\.|vt\.)?tiktok\.com\/[^\s]+/i;
    const instagramRegex = /(?:https?:\/\/)?(?:www\.)?instagram\.com\/(?:p|reel|reels|tv)\/[A-Za-z0-9_-]+/i;
    const facebookRegex = /(?:https?:\/\/)?(?:www\.|web\.|m\.)?facebook\.com\/[^\s]+/i;

    const isTikTok = tiktokRegex.test(mediaUrl);
    const isInstagram = instagramRegex.test(mediaUrl);
    const isFacebook = facebookRegex.test(mediaUrl);

    // Jika tidak ada URL sosmed yang cocok, abaikan pesan (return)
    if (!isTikTok && !isInstagram && !isFacebook) return;

    // 3. Reply sederhana untuk tahap development
    const platform = isTikTok ? "TikTok" : isInstagram ? "Instagram" : "Facebook";
    
    let replyText = `Anda mengirim: ${mediaUrl}\n\nPlatform terdeteksi: ${platform}`;
    
    if (excludedSlides.length > 0) {
      replyText += `\nKecuali slide: ${excludedSlides.join(", ")}`;
    }

    // Kirim balasan ke user
    await ctx.reply(replyText);
  });
}