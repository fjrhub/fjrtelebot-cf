import { Bot } from "grammy";
import { Env } from "../types";

const formatUSD = (num: number) =>
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);

const formatIDR = (num: number) =>
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(num);

const coins = [
  { symbol: "BTCUSDT", display: "BTC" },
  { symbol: "ETHUSDT", display: "ETH" },
  { symbol: "BNBUSDT", display: "BNB" },
  { symbol: "SOLUSDT", display: "SOL" },
  { symbol: "XRPUSDT", display: "XRP" },
  { symbol: "DOGEUSDT", display: "DOGE" },
  { symbol: "XAUTUSDT", display: "XAUT" },
  { symbol: "HYPEUSDT", display: "HYPE" },
  { symbol: "TAOUSDT", display: "TAO" },
  { symbol: "PEPEUSDT", display: "PEPE" },
  { symbol: "LINKUSDT", display: "LINK" },
  { symbol: "ARBUSDT", display: "ARB" },
];

interface BinanceTicker {
  symbol: string;
  lastPrice: string;
}

interface CoinGeckoPrice {
  tether: {
    idr: number;
  };
}

// ✅ Terima env sebagai parameter kedua
export function registerBtcCommand(bot: Bot, env: Env) {
  bot.command("btc", async (ctx) => {
    try {
      // ✅ Tambahkan headers agar tidak diblokir (403) oleh Binance
      const binanceRes = await fetch("https://api.binance.com/api/v3/ticker/24hr", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "application/json",
        },
      });

      if (!binanceRes.ok) {
        throw new Error(`Binance HTTP error! status: ${binanceRes.status} ${binanceRes.statusText}`);
      }
      
      const binanceData = await binanceRes.json() as BinanceTicker[];

      const dataMap = binanceData.reduce((acc: Record<string, BinanceTicker>, curr: BinanceTicker) => {
        acc[curr.symbol] = curr;
        return acc;
      }, {});

      let usdtToIdr = 16000;
      try {
        const cgRes = await fetch(
          "https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=idr",
          { headers: { "User-Agent": "Mozilla/5.0" } } // Tambahkan header juga di sini untuk jaga-jaga
        );
        if (cgRes.ok) {
          const cgData = await cgRes.json() as CoinGeckoPrice;
          usdtToIdr = cgData.tether.idr;
        }
      } catch (e) {
        console.warn("Failed to fetch USDT/IDR exchange rate, using fallback value.");
      }

      const rows = coins
        .map((coin) => {
          const priceData = dataMap[coin.symbol];
          if (!priceData) return null;

          const priceUsdt = parseFloat(priceData.lastPrice);
          const priceIdr = priceUsdt * usdtToIdr;

          return {
            symbol: coin.display,
            usd: `$${formatUSD(priceUsdt)}`,
            idr: `Rp${formatIDR(priceIdr)}`,
          };
        })
        .filter(Boolean) as { symbol: string; usd: string; idr: string }[];

      if (rows.length === 0) {
        return ctx.reply("❌ Price data is not available on Binance.");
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

      const message = `💰 *Crypto Prices*\n\n\`\`\`\n${table}\n\`\`\`\n\n📊 *USDT/IDR Rate:* Rp${formatIDR(usdtToIdr)}\n\n_Source: Binance (Spot) + CoinGecko (IDR Rate)_`;

      await ctx.reply(message, { parse_mode: "Markdown" });
    } catch (err: any) {
      console.error("Crypto price fetch error:", err);

      // 1. Pesan umum untuk pengguna yang mengetik command
      await ctx.reply("❌ Failed to fetch crypto prices. Please try again later.");

      // 2. Kirim log error detail HANYA ke CHAT_ID (Admin)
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