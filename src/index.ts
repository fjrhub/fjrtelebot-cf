import { webhookCallback } from "grammy";
import { Env } from "./types";
import { createBot } from "./bot";
import { registerAllCommands } from "./commands";
import { registerAllHandlers } from "./handlers";
import { runScheduledTask } from "./cron";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      if (!env.BOT_TOKEN) {
        return new Response("❌ BOT_TOKEN belum di-set! Cek Settings → Variables.", { status: 500 });
      }

      const bot = createBot(env);

      // ✅ Oper env ke registerAllCommands
      registerAllCommands(bot, env);
      registerAllHandlers(bot);

      if (request.method === "POST") {
        const handler = webhookCallback(bot, "cloudflare-mod");
        return await handler(request);
      }

      return new Response("✅ Bot is running! (Webhook aktif, jangan buka via browser untuk tes bot)");
    } catch (err: any) {
      console.error("WORKER ERROR:", err?.message || err);
      return new Response(`Internal Error: ${err?.message}`, { status: 500 });
    }
  },

  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    try {
      await runScheduledTask(event, env);
    } catch (err: any) {
      console.error("CRON ERROR:", err?.message || err);
    }
  },
};