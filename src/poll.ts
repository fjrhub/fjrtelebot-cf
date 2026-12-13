// src/poll.ts
declare const process: any;
import "dotenv/config";

import { createBot } from "./bot";
import { registerAllCommands } from "./commands";
import { registerAllHandlers } from "./handlers";

const BOT_TOKEN = process.env.BOT_TOKEN || "YOUR_BOT_TOKEN";
const CHAT_ID = process.env.CHAT_ID || "YOUR_CHAT_ID";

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
    console.log(`✅ Bot successfully started! (@${bot.botInfo?.username})`);
    console.log(`🔒 Dev mode active for Chat ID: ${CHAT_ID}`);
  },
});