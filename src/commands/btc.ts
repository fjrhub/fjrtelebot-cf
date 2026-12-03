import { Bot } from "grammy";
import { Env } from "../types";

const formatUSD = (num: number) =>
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);

const formatIDR = (num: number) =>
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(num);

// ✅ Mapping ke CoinGecko ID (lebih reliable dari CF Workers)
const coins = [
  { display: "BTC", id: "bitcoin" },
  { display: "ETH", id: "ethereum" },
  { display: "BNB", id: "binancecoin" },
  { display: "SOL", id: "solana" },
  { display: "XRP", id: "ripple" },
  { display: "DOGE", id: "dogecoin" },
  { display: "XAUT", id: "tether-gold" },
  { display: "HYPE", id: "hyperliquid" },
  { display: "TAO", id: "bittensor" },
  { display: "PEPE", id: "pepe" },
  { display: "LINK", id: "chainlink" },
  { display: "ARB", id: "arbitrum" },
];

interface CoinGeckoMarket {
  id: string;
  current_price: number;
}

export function registerBtcCommand(bot: Bot, env: Env) {
  bot.command("btc", async (ctx) => {
    try {
      const ids = coins.map((c) => c.id).join(",");
      const headers = {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0",
      };

      // ✅ 1 request untuk semua koin dalam USD (efisien, hemat rate limit)
      const usdRes = await fetch(
        `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&order=market_cap_desc&per_page=250&page=1&sparkline=false`,
        { headers }
      );
      if (!usdRes.ok) {
        throw new Error(`CoinGecko USD HTTP error! status: ${usdRes.status} ${usdRes.statusText}`);
      }
      const usdData = (await usdRes.json()) as CoinGeckoMarket[];

      // ✅ 1 request untuk semua koin dalam IDR
      const idrRes = await fetch(
        `https://api.coingecko.com/api/v3/coins/markets?vs_currency=idr&ids=${ids}&order=market_cap_desc&per_page=250&page=1&sparkline=false`,
        { headers }
      );
      if (!idrRes.ok) {
        throw new Error(`CoinGecko IDR HTTP error! status: ${idrRes.status} ${idrRes.statusText}`);
      }
      const idrData = (await idrRes.json()) as CoinGeckoMarket[];

      // ✅ Build map untuk lookup cepat
      const usdMap = usdData.reduce((acc: Record<string, number>, curr) => {
        acc[curr.id] = curr.current_price;
        return acc;
      }, {});
      const idrMap = idrData.reduce((acc: Record<string, number>, curr) => {
        acc[curr.id] = curr.current_price;
        return acc;
      }, {});

      const rows = coins
        .map((coin) => {
          const priceUsd = usdMap[coin.id];
          const priceIdr = idrMap[coin.id];
          if (priceUsd === undefined) return null;

          return {
            symbol: coin.display,
            usd: `$${formatUSD(priceUsd)}`,
            idr: `Rp${formatIDR(priceIdr ?? priceUsd * 16000)}`, // fallback jika IDR gagal
          };
        })
        .filter(Boolean) as { symbol: string; usd: string; idr: string }[];

      if (rows.length === 0) {
        return ctx.reply("❌ Price data is not available.");
      }

      const maxSymbol = Math.max(...rows.map((r) => r.symbol.length));
      const maxUsd = Math.max(...rows.map((r) => r.usd.length));
      const maxIdr = Math.max(...rows.map((r) => r.idr.length));

      const table = rows
        .map(
          (r) =>
            `${r.symbol.padEnd(maxSymbol)} ${r.usd.padStart(maxUsd)} │ ${r.idr.padStart(maxIdr)}`
        )
        .join("\n");

      const message = `💰 *Crypto Prices*\n\n\`\`\`\n${table}\n\`\`\`\n\n_Source: CoinGecko_`;

      await ctx.reply(message, { parse_mode: "Markdown" });
    } catch (err: any) {
      console.error("Crypto price fetch error:", err);
      await ctx.reply("❌ Failed to fetch crypto prices. Please try again later.");

      // ✅ Kirim log error detail HANYA ke CHAT_ID (Admin)
      if (env.CHAT_ID) {
        const errorMsg = `🚨 *Bot Error Alert*\n\n*Command:* /btc\n*Error:* \`${err.message}\`\n*Time:* ${new Date().toISOString()}`;
        try {
          await bot.api.sendMessage(env.CHAT_ID, errorMsg, { parse_mode: "Markdown" });
        } catch (adminErr) {
          console.error("Failed to send error log to admin:", adminErr);
        }
      }
    }
  });
}