import { Bot } from "grammy";

export function registerMessageHandler(bot: Bot) {
  bot.on("message:text", (ctx) => ctx.reply(`Anda mengirim: ${ctx.message.text}`));
}