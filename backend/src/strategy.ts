/**
 * Opening Range Breakout (ORB) strategy for stocks.
 *
 * Runs every POLL_INTERVAL_MS (60s).
 * For each stock symbol, fetches the last N 30-min bars from Alpaca.
 * Identifies the ORB: the first 30-min bar of the trading day (9:30–10:00 AM ET).
 *
 * BUY signal:
 *   - Current price > ORB high (breakout above opening range)
 *   - Latest bar is bullish (close > open — momentum confirmation)
 *   - No existing position for this symbol
 *   - Market hours only (9:30 AM–4:00 PM ET, Mon–Fri)
 *   - ORB resets at start of each new trading day
 */

import { liveConfig } from "./config/configStore.js";
import { getPrice, fetchBars, INSTRUMENTS, Bar } from "./priceFeed.js";
import { trader } from "./trader.js";
import { riskEngine } from "./risk.js";
import { logger } from "./logger.js";
import { broadcastStrategyEvent, broadcastConsecutiveLossPause, StrategyEventPayload } from "./ws/broadcaster.js";

const POLL_INTERVAL_MS = 60_000; // check for breakouts every minute

// ─── ET Timezone helpers ──────────────────────────────────────────────────────

function getETOffset(): number {
  // Simple approximation: EDT (UTC-4) from March to November, EST (UTC-5) otherwise
  const now = new Date();
  const month = now.getUTCMonth() + 1; // 1-12
  return (month >= 3 && month <= 11) ? -4 : -5;
}

function getTodayDateET(): string {
  const now = new Date();
  const etMs = now.getTime() + getETOffset() * 3600000;
  return new Date(etMs).toISOString().slice(0, 10);
}

function getETHour(isoStr: string): number {
  const d = new Date(isoStr);
  return (d.getUTCHours() + getETOffset() + 24) % 24;
}

function getETMin(isoStr: string): number {
  return new Date(isoStr).getUTCMinutes();
}

function getETDate(isoStr: string): string {
  const d = new Date(isoStr);
  const etMs = d.getTime() + getETOffset() * 3600000;
  return new Date(etMs).toISOString().slice(0, 10);
}

// ─── Market hours check (Eastern Time) ───────────────────────────────────────

function isMarketHours(): boolean {
  const now = new Date();
  const etOffset = getETOffset();
  const etHour   = (now.getUTCHours() + etOffset + 24) % 24;
  const etMinute = now.getUTCMinutes();
  const etTime   = etHour * 60 + etMinute;
  const marketOpen  = 9 * 60 + 30;  // 9:30 AM
  const marketClose = 16 * 60;      // 4:00 PM
  const dayOfWeek = now.getUTCDay();
  return dayOfWeek >= 1 && dayOfWeek <= 5 && etTime >= marketOpen && etTime < marketClose;
}

// ─── ORB extraction ───────────────────────────────────────────────────────────

function getORBFromBars(bars: Bar[]): { orbHigh: number; orbLow: number; date: string } | null {
  if (!bars.length) return null;
  // Sort ascending by timestamp
  const sorted = [...bars].sort((a, b) => a.t.localeCompare(b.t));
  const todayET = getTodayDateET();
  // The ORB is the bar that starts at 09:30 ET on today's date
  const orbBar = sorted.find((b) => {
    const barDateET = getETDate(b.t);
    const barHourET = getETHour(b.t);
    const barMinET  = getETMin(b.t);
    return barDateET === todayET && barHourET === 9 && barMinET === 30;
  });
  if (!orbBar) return null;
  return { orbHigh: orbBar.h, orbLow: orbBar.l, date: todayET };
}

// ─── State ────────────────────────────────────────────────────────────────────

type Signal    = "ORB_BREAK" | "NONE";
type ActionKind = "BOUGHT" | "BLOCKED" | "SKIPPED";

interface ORBState {
  orbHigh:          number | null;
  orbLow:           number | null;
  orbDate:          string | null;
  signal:           Signal;
  lastBar:          Bar | null;
  lastAction:       ActionKind | null;
  lastActionDetail: string | null;
  lastActionAt:     string | null;
}

const instrumentStates = new Map<string, ORBState>();

function getOrCreateState(symbol: string): ORBState {
  let state = instrumentStates.get(symbol);
  if (!state) {
    state = {
      orbHigh:          null,
      orbLow:           null,
      orbDate:          null,
      signal:           "NONE",
      lastBar:          null,
      lastAction:       null,
      lastActionDetail: null,
      lastActionAt:     null,
    };
    instrumentStates.set(symbol, state);
  }
  return state;
}

let enabled: boolean = liveConfig.strategyEnabled;
let pauseUntil = 0;

// ─── Strategy tick ────────────────────────────────────────────────────────────

async function strategyTick(): Promise<void> {
  // Consecutive loss pause
  if (enabled && trader.getConsecutiveLosses() >= liveConfig.riskConsecutiveLossPause) {
    const pauseMs  = liveConfig.riskConsecutiveLossPauseMinutes * 60_000;
    const pauseMin = liveConfig.riskConsecutiveLossPauseMinutes;
    const n        = trader.getConsecutiveLosses();
    pauseUntil = Date.now() + pauseMs;
    trader.resetConsecutiveLosses();
    disable();
    logger.warn("strategy", { msg: `${n} consecutive losses — pausing ${pauseMin} min` });
    broadcastConsecutiveLossPause(n, pauseMin);
  }
  if (!enabled && pauseUntil > 0 && Date.now() >= pauseUntil) {
    pauseUntil = 0;
    enable();
    logger.info("strategy", { msg: "Consecutive loss pause expired — strategy re-enabled" });
  }

  for (const symbol of INSTRUMENTS) {
    await processSymbol(symbol);
  }
}

async function processSymbol(symbol: string): Promise<void> {
  const state = getOrCreateState(symbol);

  // ── Only trade during market hours ───────────────────────────────────────
  if (!isMarketHours()) {
    // Reset signal outside market hours but keep ORB data
    state.signal = "NONE";
    return;
  }

  // ── Fetch last N 30-min bars ─────────────────────────────────────────────
  const bars = await fetchBars(symbol, liveConfig.strategyLookback);

  if (!bars.length) {
    state.signal = "NONE";
    return;
  }

  // Latest bar for momentum check
  const sorted  = [...bars].sort((a, b) => a.t.localeCompare(b.t));
  const lastBar = sorted[sorted.length - 1];
  state.lastBar = lastBar;

  // ── Extract ORB (first 30-min bar of today: 9:30 AM ET) ──────────────────
  const todayET = getTodayDateET();

  // Reset ORB if it's a new trading day
  if (state.orbDate !== todayET) {
    state.orbHigh = null;
    state.orbLow  = null;
    state.orbDate = null;
  }

  // Attempt to find the ORB bar
  const orb = getORBFromBars(bars);
  if (orb) {
    state.orbHigh = orb.orbHigh;
    state.orbLow  = orb.orbLow;
    state.orbDate = orb.date;
  }

  const currentPrice = getPrice(symbol);
  if (!currentPrice) {
    state.signal = "NONE";
    return;
  }

  // ── Signal detection ─────────────────────────────────────────────────────
  const orbHigh = state.orbHigh;
  if (orbHigh === null) {
    // ORB not yet established (before 10:00 AM or market just opened)
    state.signal = "NONE";
    return;
  }

  const breakoutAbove = currentPrice > orbHigh;
  const bullishBar    = lastBar.c > lastBar.o; // momentum confirmation

  const prevSignal = state.signal;
  state.signal = (breakoutAbove && bullishBar) ? "ORB_BREAK" : "NONE";

  if (state.signal !== "NONE" && state.signal !== prevSignal) {
    logger.info("strategy_event", {
      symbol,
      signal:       state.signal,
      currentPrice,
      orbHigh,
      orbLow:       state.orbLow,
      enabled,
      msg: `${state.signal} signal for ${symbol} at ${currentPrice.toFixed(2)} (ORB high ${orbHigh.toFixed(2)})`,
    });
  }

  if (!enabled) return;

  const snapshot   = trader.getSnapshot();
  const hasPosition = snapshot.positions.some((p) => p.symbol === symbol);

  // ── BUY signal ────────────────────────────────────────────────────────────
  if (state.signal === "ORB_BREAK" && !hasPosition) {
    // Cooldown after stop-out
    const cooldownMs = liveConfig.riskCooldownAfterStopMin * 60_000;
    if (trader.isInCooldown(symbol, cooldownMs)) {
      const detail = `BLOCKED_COOLDOWN: ${liveConfig.riskCooldownAfterStopMin} min cooldown active after SL`;
      recordAction(state, "BLOCKED", detail);
      emitAndLog(symbol, "ORB_BREAK", "BLOCKED", detail, currentPrice);
      return;
    }

    // Max entries per symbol
    if (trader.getEntryCount(symbol) >= liveConfig.riskMaxEntriesPerInstrument) {
      const detail = `BLOCKED_MAX_ENTRIES: already entered ${trader.getEntryCount(symbol)}× (max ${liveConfig.riskMaxEntriesPerInstrument})`;
      recordAction(state, "BLOCKED", detail);
      emitAndLog(symbol, "ORB_BREAK", "BLOCKED", detail, currentPrice);
      return;
    }

    // Max concurrent positions
    if (snapshot.positions.length >= liveConfig.riskMaxPositions) {
      const detail = `BLOCKED_MAX_POSITIONS: ${snapshot.positions.length}/${liveConfig.riskMaxPositions} open`;
      recordAction(state, "BLOCKED", detail);
      emitAndLog(symbol, "ORB_BREAK", "BLOCKED", detail, currentPrice);
      return;
    }

    const qty       = liveConfig.strategySizeUsd / currentPrice;
    const riskCheck = riskEngine.checkBuy(symbol, qty, currentPrice, snapshot);

    if (!riskCheck.ok) {
      const detail = riskCheck.violations[0].message;
      recordAction(state, "BLOCKED", detail);
      emitAndLog(symbol, "ORB_BREAK", "BLOCKED", detail, currentPrice);
      return;
    }

    const result = trader.buy(symbol, qty, currentPrice, { slPct: liveConfig.riskSlPct });

    if (result.ok) {
      const detail = `bought ${qty.toFixed(4)} shares at $${currentPrice.toFixed(2)} (SL ${(liveConfig.riskSlPct * 100).toFixed(2)}%)`;
      recordAction(state, "BOUGHT", detail);
      emitAndLog(symbol, "ORB_BREAK", "BOUGHT", detail, currentPrice, result.trade.total);
      logger.info("trade", {
        tradeId: result.trade.id, side: "buy", symbol,
        qty, price: currentPrice, total: result.trade.total, balanceAfter: result.trade.balanceAfter,
        orbHigh, orbLow: state.orbLow, slPct: liveConfig.riskSlPct,
      });
    } else {
      recordAction(state, "SKIPPED", result.error);
      emitAndLog(symbol, "ORB_BREAK", "SKIPPED", result.error, currentPrice);
    }
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function recordAction(state: ORBState, action: ActionKind, detail: string): void {
  state.lastAction       = action;
  state.lastActionDetail = detail;
  state.lastActionAt     = new Date().toISOString();
}

function emitAndLog(
  symbol: string,
  signal: string,
  action: ActionKind,
  detail: string,
  price: number,
  size?: number,
): void {
  const payload: StrategyEventPayload = {
    symbol,
    signal: signal as "ORB_BREAK" | "NONE",
    action,
    detail,
    price,
    ...(size !== undefined ? { size } : {}),
  };
  broadcastStrategyEvent(payload);
  logger.info("strategy_event", { symbol, signal, action, detail, price });
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function enable(): void  { enabled = true; }
export function disable(): void { enabled = false; }
export function isEnabled(): boolean { return enabled; }

export interface StrategyStatus {
  enabled: boolean;
  config: {
    sizeUsd:          number;
    lookback:         number;
    timeframe:        string;
    consecutiveTicks: number;
  };
  instruments: Record<string, {
    signal:           Signal;
    orbHigh:          number | null;
    orbLow:           number | null;
    orbDate:          string | null;
    lastBar:          Bar | null;
    lastAction:       ActionKind | null;
    lastActionDetail: string | null;
    lastActionAt:     string | null;
  }>;
}

export function getStatus(): StrategyStatus {
  const instruments: StrategyStatus["instruments"] = {};
  for (const [sym, state] of instrumentStates) {
    instruments[sym] = { ...state };
  }
  return {
    enabled,
    config: {
      sizeUsd:          liveConfig.strategySizeUsd,
      lookback:         liveConfig.strategyLookback,
      timeframe:        liveConfig.strategyTimeframe,
      consecutiveTicks: liveConfig.strategyConsecutiveTicks,
    },
    instruments,
  };
}

// ─── Init ─────────────────────────────────────────────────────────────────────

export function initStrategy(): void {
  // Pre-populate state for all symbols
  for (const symbol of INSTRUMENTS) {
    getOrCreateState(symbol);
  }

  strategyTick(); // fire immediately
  setInterval(() => { void strategyTick(); }, POLL_INTERVAL_MS);

  logger.info("strategy_event", {
    msg: `ORB strategy initialised — enabled=${enabled}, sizeUsd=${liveConfig.strategySizeUsd}, ` +
         `lookback=${liveConfig.strategyLookback} × ${liveConfig.strategyTimeframe} bars`,
  });
}
