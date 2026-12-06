import { Bot } from "grammy";

export function registerHelpCommand(bot: Bot) {
  bot.command("help", (ctx) => ctx.reply(`${ctx.from?.id}`));
}