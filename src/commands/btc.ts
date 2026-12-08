import { Bot } from "grammy";
import { Env } from "../types";

const formatUSD = (num: number) => {
  // Biar harga koin kecil seperti PEPE tidak tampil $0.00
  if (num < 0.01) {
    return new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 8,
    }).format(num);
  }
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
};

const formatIDR = (num: number) =>
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(num);

const coins = [
  { display: "BTC", symbol: "BTCUSDT", cgId: "bitcoin" },
  { display: "ETH", symbol: "ETHUSDT", cgId: "ethereum" },
  { display: "BNB", symbol: "BNBUSDT", cgId: "binancecoin" },
  { display: "SOL", symbol: "SOLUSDT", cgId: "solana" },
  { display: "XRP", symbol: "XRPUSDT", cgId: "ripple" },
  { display: "DOGE", symbol: "DOGEUSDT", cgId: "dogecoin" },
  { display: "XAUT", symbol: "XAUTUSDT", cgId: "tether-gold" },
  { display: "HYPE", symbol: "HYPEUSDT", cgId: "hyperliquid" },
  { display: "TAO", symbol: "TAOUSDT", cgId: "bittensor" },
  { display: "PEPE", symbol: "PEPEUSDT", cgId: "pepe" },
  { display: "LINK", symbol: "LINKUSDT", cgId: "chainlink" },
  { display: "ARB", symbol: "ARBUSDT", cgId: "arbitrum" },
];

interface PriceResult {
  source: string;
  pricesUsd: Record<string, number>;
  pricesIdr?: Record<string, number>;
  usdIdrRate: number;
}

const DEFAULT_HEADERS = {
  Accept: "application/json",
  "User-Agent": "Mozilla/5.0",
};

// Helper ambil kurs USDT/IDR live (fallback ke 16000 jika gagal)
async function getUsdIdrRate(): Promise<number> {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=idr",
      { headers: DEFAULT_HEADERS }
    );
    if (!res.ok) return 16000;
    const data = (await res.json()) as { tether?: { idr?: number } };
    return data?.tether?.idr ?? 16000;
  } catch {
    return 16000;
  }
}

// 1️⃣ Provider 1: Binance Public Market Data
async function fetchFromBinance(): Promise<PriceResult> {
  const res = await fetch("https://data-api.binance.vision/api/v3/ticker/price", {
    headers: DEFAULT_HEADERS,
  });
  if (!res.ok) throw new Error(`Binance HTTP ${res.status} ${res.statusText}`);

  const data = (await res.json()) as { symbol: string; price: string }[];
  const pricesUsd: Record<string, number> = {};

  for (const item of data) {
    const coin = coins.find((c) => c.symbol === item.symbol);
    if (coin) pricesUsd[coin.display] = parseFloat(item.price);
  }

  if (Object.keys(pricesUsd).length === 0) throw new Error("Binance empty data");
  const usdIdrRate = await getUsdIdrRate();

  return { source: "Binance (data-api)", pricesUsd, usdIdrRate };
}

// 2️⃣ Provider 2: MEXC
async function fetchFromMexc(): Promise<PriceResult> {
  const res = await fetch("https://api.mexc.com/api/v3/ticker/price", {
    headers: DEFAULT_HEADERS,
  });
  if (!res.ok) throw new Error(`MEXC HTTP ${res.status} ${res.statusText}`);

  const data = (await res.json()) as { symbol: string; price: string }[];
  const pricesUsd: Record<string, number> = {};

  for (const item of data) {
    const coin = coins.find((c) => c.symbol === item.symbol);
    if (coin) pricesUsd[coin.display] = parseFloat(item.price);
  }

  if (Object.keys(pricesUsd).length === 0) throw new Error("MEXC empty data");
  const usdIdrRate = await getUsdIdrRate();

  return { source: "MEXC", pricesUsd, usdIdrRate };
}

// 3️⃣ Provider 3: CoinGecko
async function fetchFromCoinGecko(): Promise<PriceResult> {
  const ids = coins.map((c) => c.cgId).join(",");

  const [usdRes, idrRes] = await Promise.all([
    fetch(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&per_page=250&page=1&sparkline=false`,
      { headers: DEFAULT_HEADERS }
    ),
    fetch(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=idr&ids=${ids}&per_page=250&page=1&sparkline=false`,
      { headers: DEFAULT_HEADERS }
    ),
  ]);

  if (!usdRes.ok) throw new Error(`CoinGecko USD HTTP ${usdRes.status}`);
  if (!idrRes.ok) throw new Error(`CoinGecko IDR HTTP ${idrRes.status}`);

  const usdData = (await usdRes.json()) as { id: string; current_price: number }[];
  const idrData = (await idrRes.json()) as { id: string; current_price: number }[];

  const pricesUsd: Record<string, number> = {};
  const pricesIdr: Record<string, number> = {};

  for (const item of usdData) {
    const coin = coins.find((c) => c.cgId === item.id);
    if (coin) pricesUsd[coin.display] = item.current_price;
  }
  for (const item of idrData) {
    const coin = coins.find((c) => c.cgId === item.id);
    if (coin) pricesIdr[coin.display] = item.current_price;
  }

  if (Object.keys(pricesUsd).length === 0) throw new Error("CoinGecko empty data");

  return { source: "CoinGecko", pricesUsd, pricesIdr, usdIdrRate: 16000 };
}

export function registerBtcCommand(bot: Bot, env: Env) {
  bot.command("btc", async (ctx) => {
    const providers = [
      { name: "Binance", fn: fetchFromBinance },
      { name: "MEXC", fn: fetchFromMexc },
      { name: "CoinGecko", fn: fetchFromCoinGecko },
    ];

    let result: PriceResult | null = null;
    const errors: string[] = [];

    // Coba satu per satu secara berurutan
    for (const provider of providers) {
      try {
        result = await provider.fn();
        break; // Langsung berhenti begitu ada yang berhasil
      } catch (err: any) {
        console.warn(`${provider.name} failed:`, err.message);
        errors.push(`${provider.name}: ${err.message}`);
      }
    }

    if (!result) {
      await ctx.reply("❌ Failed to fetch crypto prices from all sources. Please try again later.");

      if (env.CHAT_ID) {
        const errorMsg = `🚨 *Bot Error Alert*\n\n*Command:* /btc\n*Errors:*\n\`${errors.join("\n")}\`\n*Time:* ${new Date().toISOString()}`;
        try {
          await bot.api.sendMessage(env.CHAT_ID, errorMsg, { parse_mode: "Markdown" });
        } catch (adminErr) {
          console.error("Failed to send error log to admin:", adminErr);
        }
      }
      return;
    }

    const rows = coins
      .map((coin) => {
        const priceUsd = result!.pricesUsd[coin.display];
        if (priceUsd === undefined) return null;

        const priceIdr =
          result!.pricesIdr?.[coin.display] ?? priceUsd * result!.usdIdrRate;

        return {
          symbol: coin.display,
          usd: `$${formatUSD(priceUsd)}`,
          idr: `Rp${formatIDR(priceIdr)}`,
        };
      })
      .filter(Boolean) as { symbol: string; usd: string; idr: string }[];

    const maxSymbol = Math.max(...rows.map((r) => r.symbol.length));
    const maxUsd = Math.max(...rows.map((r) => r.usd.length));
    const maxIdr = Math.max(...rows.map((r) => r.idr.length));

    const table = rows
      .map(
        (r) =>
          `${r.symbol.padEnd(maxSymbol)} ${r.usd.padStart(maxUsd)} │ ${r.idr.padStart(maxIdr)}`
      )
      .join("\n");

    const message = `💰 *Crypto Prices*\n\n\`\`\`\n${table}\n\`\`\`\n\n_Source: ${result.source}_`;

    await ctx.reply(message, { parse_mode: "Markdown" });
  });
}