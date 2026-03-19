"use client";

import type { StockPriceData } from "@/lib/types";
import { fmtStockPrice } from "@/lib/utils";

const INSTRUMENTS = [
  { symbol: "AAPL",  name: "Apple Inc." },
  { symbol: "TSLA",  name: "Tesla Inc." },
  { symbol: "NVDA",  name: "NVIDIA Corp." },
  { symbol: "MSFT",  name: "Microsoft Corp." },
  { symbol: "GOOGL", name: "Alphabet Inc." },
];

interface Props {
  pricesData: Record<string, StockPriceData>;
}

export function InstrumentsPanel({ pricesData }: Props) {
  return (
    <div className="term-panel term-panel-accent p-5">
      <div className="term-head">
        <span className="term-section-label">Live Prices</span>
        <span className="font-term" style={{ fontSize: "0.6rem", color: "var(--text-4)" }}>
          ALPACA IEX · 30-MIN ORB BREAKOUT
        </span>
      </div>

      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}
      >
        {INSTRUMENTS.map(({ symbol, name }) => {
          const data = pricesData[symbol];

          return (
            <div key={symbol} className="instr-row" style={{ gridTemplateColumns: "1fr auto" }}>
              <div>
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="font-term" style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--text-1)" }}>
                    {symbol}
                  </span>
                </div>
                <div className="font-ui" style={{ fontSize: "0.6rem", color: "var(--text-4)", marginBottom: "0.25rem" }}>
                  {name}
                </div>
                {data ? (
                  <div className="flex gap-3">
                    <div>
                      <span className="term-section-label" style={{ fontSize: "0.5rem" }}>BID </span>
                      <span className="font-term" style={{ fontSize: "0.65rem", color: "var(--red)" }}>
                        ${fmtStockPrice(data.bid)}
                      </span>
                    </div>
                    <div>
                      <span className="term-section-label" style={{ fontSize: "0.5rem" }}>ASK </span>
                      <span className="font-term" style={{ fontSize: "0.65rem", color: "var(--green)" }}>
                        ${fmtStockPrice(data.ask)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="font-term" style={{ fontSize: "0.65rem", color: "var(--text-4)" }}>
                    Waiting for prices…
                  </div>
                )}
              </div>

              {data && (
                <div style={{ textAlign: "right" }}>
                  <div className="font-term" style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--text-1)" }}>
                    ${fmtStockPrice(data.mid)}
                  </div>
                  <div className="font-term" style={{ fontSize: "0.55rem", color: "var(--text-3)" }}>
                    MID
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
