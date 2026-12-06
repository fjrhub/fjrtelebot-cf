import { Bot } from "grammy";

export function registerMyIdCommand(bot: Bot) {
  bot.command("myid", (ctx) => {
    const userId = ctx.from?.id;

    if (!userId) {
      return ctx.reply(
        "Failed to retrieve ID. Ensure that this command is sent from a private chat or a regular group.",
      );
    }

    ctx.reply(`Your Telegram ID: ${userId}`);
  });
}