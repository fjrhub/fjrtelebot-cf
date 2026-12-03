import { Bot } from "grammy";
import { registerStartCommand } from "./start";
import { registerHelpCommand } from "./help";
import { registerBtcCommand } from "./btc"; // <-- Import file baru

export function registerAllCommands(bot: Bot) {
  registerStartCommand(bot);
  registerHelpCommand(bot);
  registerBtcCommand(bot); // <-- Daftarkan di sini
  
  // Tambahkan command baru lainnya di masa depan di baris bawah ini
}