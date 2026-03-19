/**
 * Alpaca Market Data price feed for stocks.
 *
 * Polls /v2/stocks/quotes/latest?symbols=... every pricePollIntervalMs (30s).
 * Stores bid/ask/mid for each symbol.
 * fetchBars() fetches 30-min OHLCV bars for ORB calculation.
 */

import { config } from "./config/env.js";
import { liveConfig } from "./config/configStore.js";
import { logger } from "./logger.js";

// ─── Instrument list ──────────────────────────────────────────────────────────

export const INSTRUMENTS = [
  "AAPL",
  "TSLA",
  "NVDA",
  "MSFT",
  "GOOGL",
] as const;

export type Instrument = typeof INSTRUMENTS[number];

export interface StockPriceData {
  bid: number;
  ask: number;
  mid: number;
  timestamp: string;
}

export interface Bar {
  t: string;  // ISO timestamp
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

// ─── In-memory price store ────────────────────────────────────────────────────

const priceCache = new Map<string, StockPriceData>();
const barsCache  = new Map<string, Bar[]>(); // last 50 bars per symbol

// ─── Alpaca API helpers ───────────────────────────────────────────────────────

function alpacaHeaders(): Record<string, string> {
  return {
    "APCA-API-KEY-ID":     config.alpacaApiKey,
    "APCA-API-SECRET-KEY": config.alpacaSecretKey,
  };
}

// ─── Poll cycle ───────────────────────────────────────────────────────────────

async function pollPrices(): Promise<void> {
  if (!config.alpacaApiKey) return; // no key yet — skip silently

  const symbols = INSTRUMENTS.join(",");
  const url = `https://data.alpaca.markets/v2/stocks/quotes/latest?symbols=${symbols}&feed=iex`;

  try {
    const res = await fetch(url, { headers: alpacaHeaders() });
    if (!res.ok) {
      logger.warn("price_feed", { msg: `Alpaca quotes HTTP ${res.status}`, url });
      return;
    }

    const body = await res.json() as { quotes: Record<string, { ap: number; bp: number; t: string }> };
    for (const [symbol, quote] of Object.entries(body.quotes ?? {})) {
      const bid = quote.bp ?? 0;
      const ask = quote.ap ?? 0;
      priceCache.set(symbol, {
        bid,
        ask,
        mid: (bid + ask) / 2,
        timestamp: quote.t,
      });
    }
  } catch (err) {
    logger.error("price_feed", { msg: "Failed to poll Alpaca prices", err: String(err) });
  }
}

// ─── Bars fetching (used by strategy.ts for ORB) ──────────────────────────────

/**
 * Fetch the last `limit` 30-min bars for a symbol from Alpaca.
 * Returns bars sorted oldest-first.
 */
export async function fetchBars(symbol: string, limit: number): Promise<Bar[]> {
  if (!config.alpacaApiKey) return [];

  const url = `https://data.alpaca.markets/v2/stocks/bars?symbols=${symbol}&timeframe=30Min&limit=${limit}&adjustment=raw&feed=iex`;

  try {
    const res = await fetch(url, { headers: alpacaHeaders() });
    if (!res.ok) {
      logger.warn("price_feed", { msg: `Alpaca bars HTTP ${res.status}`, symbol });
      return [];
    }
    const body = await res.json() as { bars: Record<string, Bar[]> };
    const bars = body.bars?.[symbol] ?? [];
    barsCache.set(symbol, bars);
    return bars;
  } catch (err) {
    logger.error("price_feed", { msg: "Failed to fetch bars", symbol, err: String(err) });
    return [];
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function getPrice(symbol: string): number | undefined {
  return priceCache.get(symbol)?.mid;
}

export function getPriceData(symbol: string): StockPriceData | undefined {
  return priceCache.get(symbol);
}

export function getAllPrices(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [sym, data] of priceCache) {
    out[sym] = data.mid;
  }
  return out;
}

export function getAllPriceData(): Record<string, StockPriceData> {
  const out: Record<string, StockPriceData> = {};
  for (const [sym, data] of priceCache) {
    out[sym] = data;
  }
  return out;
}

export function getRegisteredSymbols(): string[] {
  return [...INSTRUMENTS];
}

// ─── Init ─────────────────────────────────────────────────────────────────────

export function initPriceFeed(): void {
  pollPrices(); // fire immediately
  setInterval(pollPrices, liveConfig.pricePollIntervalMs);
  logger.info("price_feed", {
    msg: `Price feed initialised — polling every ${liveConfig.pricePollIntervalMs}ms`,
    instruments: INSTRUMENTS.join(", "),
  });
}

/** No-op tick kept for broadcaster.ts compatibility */
export function tick(): void {}
