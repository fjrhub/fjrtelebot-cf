import { Bot } from "grammy";
import { Env } from "../types";

export async function runScheduledTask(event: ScheduledEvent, env: Env) {
  console.log(`🕒 Cron job dipicu pada: ${new Date(event.scheduledTime).toISOString()}`);

  const bot = new Bot(env.BOT_TOKEN);
  const wibTime = new Date(event.scheduledTime).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour12: false,
  });

  await bot.api.sendMessage(
    env.CHAT_ID,
    `⏰ <b>Cron Job Berjalan!</b>\nWaktu: ${wibTime} WIB`,
    { parse_mode: "HTML" }
  );
}