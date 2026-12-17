// In-process diagnostics only. Never collect URLs, user identifiers or IPs.
export function createProxyMonitor() {
  const active = new Set();
  const timings = [];
  let peak = 0;
  let accepted = 0;
  return {
    observe(socket) {
      if (socket.destroyed || active.has(socket)) return;
      active.add(socket);
      accepted++;
      peak = Math.max(peak, active.size);
      socket.once("close", () => active.delete(socket));
    },
    recordCheck(ms) {
      if (!Number.isFinite(ms) || ms < 0) return;
      timings.push(ms);
      if (timings.length > 50) timings.shift();
    },
    snapshot() {
      return {
        active: active.size, peak, accepted,
        siteCheckSamples: timings.length,
        siteCheckMeanMs: timings.length ? Math.round(timings.reduce((sum, ms) => sum + ms, 0) / timings.length) : null
      };
    }
  };
}
export const proxyMonitor = createProxyMonitor();
