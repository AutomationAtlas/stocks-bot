/**
 * Centralised API base URL.
 * - Local dev  → http://localhost:8084
 * - Production → https://api.atlasforgehub.com (stocks-bot runs on same VPS)
 */
export const API_BASE = (() => {
  if (typeof window === "undefined") return "http://localhost:8084";
  const isLocal =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";
  return isLocal ? "http://localhost:8084" : "https://api.atlasforgehub.com";
})();
