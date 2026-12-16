import { Bot } from "grammy";
import { registerUrlDetector } from "./url-detector";

export function registerAllHandlers(bot: Bot) {
  registerUrlDetector(bot);
  // Tambahkan handler lain di sini, contoh: registerCallbackHandler(bot);
}