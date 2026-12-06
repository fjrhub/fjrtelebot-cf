import { Bot } from "grammy";

export function registerMyIdCommand(bot: Bot) {
  bot.command("myid", (ctx) => ctx.reply(`ID Telegram kamu: ${ctx.from?.id ?? "Tidak diketahui"}`));
}