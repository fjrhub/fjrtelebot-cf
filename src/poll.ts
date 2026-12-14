// src/poll.ts
declare const process: any;
import "dotenv/config";

// Ekstensi .js wajib di Node.js ESM (akan otomatis map ke file .ts)
import { createBot } from "./bot.js";
import { registerAllCommands } from "./commands/index.js"; // Ubah ke ./commands.js jika file tunggal
import { registerAllHandlers } from "./handlers/index.js"; // Ubah ke ./handlers.js jika file tunggal

const BOT_TOKEN = process.env.BOT_TOKEN || "YOUR_BOT_TOKEN";
const CHAT_ID = process.env.CHAT_ID || "YOUR_CHAT_ID";

// Validasi sederhana untuk Token dan Chat ID
if (BOT_TOKEN === "YOUR_BOT_TOKEN" || !BOT_TOKEN) {
  console.error("❌ ERROR: BOT_TOKEN belum diisi dengan benar di file .env!");
  process.exit(1);
}

if (CHAT_ID === "YOUR_CHAT_ID" || !CHAT_ID) {
  console.error("❌ ERROR: CHAT_ID belum diisi dengan benar di file .env!");
  process.exit(1);
}

const env = { 
  BOT_TOKEN, 
  CHAT_ID 
} as any;

const bot = createBot(env);

registerAllCommands(bot, env);
registerAllHandlers(bot);

console.log("🔄 Starting bot in Long Polling mode...");
bot.start({
  onStart: () => {
    const username = bot.botInfo?.username;
    console.log(`✅ Bot successfully started! (@${username})`);
    console.log(`🔗 Open bot: https://t.me/${username}`); // Link ini bisa diklik di sebagian besar terminal modern
    console.log(`🔒 Dev mode active for Chat ID: ${CHAT_ID}`);
  },
});