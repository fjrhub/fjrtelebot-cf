import { Bot } from "grammy";

export function registerHelpCommand(bot: Bot) {
  bot.command("myid", (ctx) => ctx.reply(`${ctx.from?.id}`));
}