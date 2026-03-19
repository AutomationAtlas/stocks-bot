import dotenv from "dotenv";

dotenv.config();

export const config = {
  port:         parseInt(process.env.PORT ?? "8084", 10),
  nodeEnv:      process.env.NODE_ENV ?? "development",
  paperTrading: process.env.PAPER_TRADING !== "false", // default true
  paperBalance: parseFloat(process.env.PAPER_BALANCE ?? "10000"), // USD

  // Alpaca Market Data API
  alpacaApiKey:    process.env.ALPACA_API_KEY    ?? "",
  alpacaSecretKey: process.env.ALPACA_SECRET_KEY ?? "",

  // Strategy
  strategyEnabled:          process.env.STRATEGY_ENABLED !== "false",   // default true
  strategySizeUsd:          parseFloat(process.env.STRATEGY_SIZE_USD    ?? "500"),
  strategyLookback:         parseInt(process.env.STRATEGY_LOOKBACK      ?? "10",  10), // bars
  strategyConsecutiveTicks: parseInt(process.env.STRATEGY_CONSECUTIVE_TICKS ?? "1", 10),

  // Tiered exits (stock-appropriate)
  riskSlPct:       parseFloat(process.env.RISK_SL_PCT        ?? "0.02"),  // 2%
  riskTp1Pct:      parseFloat(process.env.RISK_TP1_PCT       ?? "0.03"),  // 3%
  riskTp1Qty:      parseFloat(process.env.RISK_TP1_QTY       ?? "0.50"),  // sell 50%
  riskTp1SlOffset: parseFloat(process.env.RISK_TP1_SL_OFFSET ?? "0.01"),  // move SL to -1% after TP1
  riskTp2Pct:      parseFloat(process.env.RISK_TP2_PCT       ?? "0.06"),  // 6%
  riskTp2Qty:      parseFloat(process.env.RISK_TP2_QTY       ?? "0.50"),  // sell 50% of remaining
  riskTrailPct:    parseFloat(process.env.RISK_TRAIL_PCT      ?? "0.015"), // 1.5% trailing stop
  riskHardStopPct: parseFloat(process.env.RISK_HARD_STOP_PCT  ?? "0.04"), // 4%
} as const;
