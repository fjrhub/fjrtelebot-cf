// src/poll.ts
declare const process: any;

import { createBot } from "./bot";
import { registerAllCommands } from "./commands";
import { registerAllHandlers } from "./handlers";

const BOT_TOKEN = process.env.BOT_TOKEN || "GANTI_DENGAN_TOKEN_BOT";
const DEV_ID = process.env.DEV_ID || "GANTI_DENGAN_ID_TELEGRAM_KAMU";

const env = { 
  BOT_TOKEN, 
  CHAT_ID: process.env.CHAT_ID || "", 
  DEV_ID 
} as any;

const bot = createBot(env);

registerAllCommands(bot, env);
registerAllHandlers(bot);

console.log("🔄 Memulai bot dengan mode Long Polling...");
bot.start({
  onStart: () => {
    console.log(`✅ Bot berhasil aktif! (@${bot.botInfo?.username})`);
    console.log(`🔒 Mode Dev aktif untuk ID: ${DEV_ID}`);
  },
});