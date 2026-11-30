import { Bot } from "grammy";

export function registerStartCommand(bot: Bot) {
  bot.command("start", (ctx) => ctx.reply("Halo! Bot sudah berjalan 🚀"));
}