import { Bot } from "grammy";
import { executeDownload } from "../commands/download";

const PLATFORMS = [
  { name: "TikTok", regex: /(?:https?:\/\/)?(?:www\.|vm\.|vt\.)?tiktok\.com\/[^\s]+/i },
  { name: "Instagram", regex: /(?:https?:\/\/)?(?:www\.)?instagram\.com\/(?:p|reel|reels|tv)\/[A-Za-z0-9_-]+/i },
  { name: "Facebook", regex: /(?:https?:\/\/)?(?:www\.|web\.|m\.)?facebook\.com\/[^\s]+/i },
];

function parseInput(text: string) {
  const match = text.match(/^(.+?)\s*-\s*([\d,\s]+)$/);
  if (!match) return { url: text.trim(), excludedSlides: [] as number[] };
  const excludedSlides = match[2]
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => !isNaN(n) && n > 0);
  return { url: match[1].trim(), excludedSlides };
}

function detectPlatform(url: string) {
  return PLATFORMS.find((p) => p.regex.test(url)) ?? null;
}

export function registerUrlDetector(bot: Bot) {
  bot.on("message:text", async (ctx) => {
    const { url, excludedSlides } = parseInput(ctx.message.text);
    const platform = detectPlatform(url);
    if (!platform) return;

    await ctx.api.deleteMessage(ctx.chat.id, ctx.message.message_id).catch(() => {});
    await executeDownload(ctx, url, excludedSlides, platform.name);
  });
}