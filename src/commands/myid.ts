import { Bot } from "grammy";

export function registerMyIdCommand(bot: Bot) {
  bot.command("myid", (ctx) => {
    const userId = ctx.from?.id;
    ctx.reply(`Your Telegram ID is: <code>${userId}</code>`, {
      parse_mode: "HTML",
    });
  });
}