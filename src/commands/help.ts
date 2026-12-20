import { Bot, Context } from "grammy";

interface TekaTekiResponse {
  status: boolean;
  creator?: string;
  result?: {
    soal: string;
    jawaban: string;
  };
}

export function registerHelpCommand(bot: Bot) {
  bot.command("help", async (ctx: Context) => {
    if (!ctx.chat) return;

    try {
      await ctx.api.sendChatAction(ctx.chat.id, "typing");

      const response = await fetch("https://api-faa.my.id/faa/tekateki");

      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status}`);
      }

      const result: TekaTekiResponse = await response.json();

      if (result.status && result.result?.soal && result.result?.jawaban) {
        const { soal, jawaban } = result.result;
        const message = `🧩 *Teka-Teki*\n\n${soal}\n\n🔑 *Jawaban:* ||${jawaban}||`;
        
        await ctx.reply(message, { parse_mode: "Markdown" });
      } else {
        await ctx.reply("❌ Gagal mendapatkan teka-teki. Format data dari server tidak sesuai.");
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      console.error("[Help Command] Fetch error:", errorMessage);
      
      await ctx.reply("❌ Terjadi kesalahan saat mengambil data teka-teki. Silakan coba lagi nanti.");
    }
  });
}