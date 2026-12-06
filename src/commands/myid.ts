import { Bot } from "grammy";

export function registerMyIdCommand(bot: Bot) {
  bot.command("myid", (ctx) => {
    const userId = ctx.from?.id ?? "Unknown";
    ctx.reply(`Your Telegram ID: \`${userId}\``, {
      parse_mode: "MarkdownV2",
    });
  });
}