"use client";

import { useEffect, useState } from "react";
import type { StrategyEvent, StrategyStatus } from "@/lib/types";
import { API_BASE } from "@/lib/api";
import { fmtStockPrice, timeAgo } from "@/lib/utils";

const INSTRUMENTS = ["AAPL", "TSLA", "NVDA", "MSFT", "GOOGL"];

interface Props {
  strategyEvents: StrategyEvent[];
}

export function StrategyPanel({ strategyEvents }: Props) {
  const [status,  setStatus]  = useState<StrategyStatus | null>(null);
  const [loading, setLoading] = useState(false);

  async function fetchStatus() {
    try {
      const res  = await fetch(`${API_BASE}/api/strategy/status`);
      const json = await res.json() as StrategyStatus;
      setStatus(json);
    } catch { /* ignore */ }
  }

  useEffect(() => { void fetchStatus(); }, []);
  useEffect(() => { if (strategyEvents.length > 0) void fetchStatus(); }, [strategyEvents.length]);

  async function toggleStrategy() {
    if (!status) return;
    setLoading(true);
    const endpoint = status.enabled ? "/api/strategy/disable" : "/api/strategy/enable";
    try { await fetch(`${API_BASE}${endpoint}`, { method: "POST" }); }
    finally { setLoading(false); void fetchStatus(); }
  }

  return (
    <div className="term-panel term-panel-accent p-5">
      <div className="term-head">
        <span className="term-section-label">
          Opening Range Breakout Strategy
          {status && (
            <span className="font-term" style={{ fontSize: "0.6rem", color: "var(--text-4)", marginLeft: "0.75rem", fontWeight: 400 }}>
              {status.config.lookback}× {status.config.timeframe} · ${ status.config.sizeUsd} per trade
            </span>
          )}
        </span>
        <div className="flex items-center gap-2">
          <span className={`badge ${status?.enabled ? "badge-active" : "badge-inactive"}`}>
            {status?.enabled ? "ACTIVE" : "INACTIVE"}
          </span>
          <button
            className={`term-btn-toggle-${status?.enabled ? "on" : "off"}`}
            onClick={toggleStrategy}
            disabled={loading}
          >
            {status?.enabled ? "DISABLE" : "ENABLE"}
          </button>
        </div>
      </div>

      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}
      >
        {INSTRUMENTS.map((symbol) => {
          const state    = status?.instruments[symbol];
          const isBreak  = state?.signal === "ORB_BREAK";
          const hasOrb   = state?.orbHigh != null && state?.orbLow != null;

          return (
            <div
              key={symbol}
              className="strat-row"
              style={{
                gridTemplateColumns: "1fr auto",
                borderColor: isBreak ? "rgba(0,184,255,0.4)" : undefined,
              }}
            >
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-term" style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text-1)" }}>
                    {symbol}
                  </span>
                  {isBreak && (
                    <span className="badge badge-orb-break" style={{ padding: "0.1rem 0.4rem", fontSize: "0.55rem" }}>
                      ORB BREAK
                    </span>
                  )}
                </div>

                {/* ORB high / low */}
                {hasOrb && (
                  <div className="font-term" style={{ fontSize: "0.6rem", color: "var(--text-3)" }}>
                    ORB H ${fmtStockPrice(state!.orbHigh!)} · L ${fmtStockPrice(state!.orbLow!)}
                  </div>
                )}

                {/* ORB date */}
                {state?.orbDate && (
                  <div className="font-term" style={{ fontSize: "0.55rem", color: "var(--text-4)", marginTop: "0.1rem" }}>
                    range date {state.orbDate}
                  </div>
                )}

                {/* Last action */}
                {state?.lastAction && (
                  <div className="font-term" style={{ fontSize: "0.6rem", color: "var(--text-4)", marginTop: "0.15rem" }}>
                    {state.lastAction} · {state.lastActionAt ? timeAgo(state.lastActionAt) : ""}
                  </div>
                )}

                {/* No ORB yet */}
                {!hasOrb && (
                  <div className="font-term" style={{ fontSize: "0.6rem", color: "var(--text-4)" }}>
                    ORB not yet established
                  </div>
                )}
              </div>

              {/* Latest bar close */}
              {state?.lastBar && (
                <div style={{ textAlign: "right" }}>
                  <div className="font-term" style={{ fontSize: "0.65rem", color: state.lastBar.c >= state.lastBar.o ? "var(--green)" : "var(--red)" }}>
                    ${fmtStockPrice(state.lastBar.c)}
                  </div>
                  <div className="font-term" style={{ fontSize: "0.55rem", color: "var(--text-4)" }}>
                    {state.lastBar.c >= state.lastBar.o ? "▲" : "▼"}
                  </div>
                  <div className="font-term" style={{ fontSize: "0.5rem", color: "var(--text-4)", marginTop: "0.1rem" }}>
                    30-min bar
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
