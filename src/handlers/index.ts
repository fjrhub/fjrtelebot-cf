import { Bot } from "grammy";
import { registerMessageHandler } from "./message";

export function registerAllHandlers(bot: Bot) {
  registerMessageHandler(bot);
  // Tambahkan handler lain di sini, contoh: registerCallbackHandler(bot);
}