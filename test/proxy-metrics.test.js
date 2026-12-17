import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createProxyMonitor } from "../src/proxy-metrics.js";

test("counts distinct live sockets and retains peak after closure", () => {
  const monitor = createProxyMonitor();
  const a = new EventEmitter(), b = new EventEmitter(), closed = new EventEmitter();
  closed.destroyed = true;
  assert.equal(monitor.snapshot().active, 0);
  monitor.observe(a);
  monitor.observe(a);
  monitor.observe(b);
  monitor.observe(closed);
  assert.deepEqual(monitor.snapshot(), {active:2,peak:2,accepted:2,siteCheckSamples:0,siteCheckMeanMs:null});
  a.emit("close"); a.emit("close"); b.emit("close");
  assert.equal(monitor.snapshot().active, 0);
  assert.equal(monitor.snapshot().peak, 2);
  assert.equal(monitor.snapshot().accepted, 2);
});
test("averages only the last 50 finite nonnegative check durations", () => {
  const monitor = createProxyMonitor();
  assert.equal(monitor.snapshot().siteCheckMeanMs, null);
  for (let i=0;i<60;i++) monitor.recordCheck(i);
  monitor.recordCheck(NaN);monitor.recordCheck(-1);monitor.recordCheck(Infinity);
  assert.equal(monitor.snapshot().siteCheckSamples, 50);
  assert.equal(monitor.snapshot().siteCheckMeanMs, 35);
});
