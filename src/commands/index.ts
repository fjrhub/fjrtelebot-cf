import { Bot } from "grammy";
import { registerStartCommand } from "./start";
import { registerHelpCommand } from "./help";

export function registerAllCommands(bot: Bot) {
  registerStartCommand(bot);
  registerHelpCommand(bot);
  // Tambahkan command baru di sini, contoh: registerSettingCommand(bot);
}