import test from "node:test";
import assert from "node:assert/strict";
import { runCycle } from "../src/runner.js";

class MemoryStore {
  constructor() { this.state = { schemaVersion: 1, checks: {}, incidents: [], observations: [] }; }
  async load() { return structuredClone(this.state); }
  async save(state) { this.state = structuredClone(state); }
}

function config() {
  return { checks: [{ name: "web", type: "http", expectedStatuses: [200], maximumLatencyMs: 1000, bodyContains: null }], settings: { timeoutMs: 100, failureThreshold: 2, recoveryThreshold: 2, retentionDays: 90 }, maintenanceWindows: [], alerts: { webhookUrl: null, headers: {} }, sloTarget: 99.9 };
}

test("opens and resolves incidents at configured thresholds", async () => {
  const store = new MemoryStore();
  const down = async () => ({ status: 503, body: "", latencyMs: 2 });
  const up = async () => ({ status: 200, body: "", latencyMs: 2 });
  await runCycle(config(), store, { prober: down, now: new Date("2026-01-01T00:00:00Z") });
  const opened = await runCycle(config(), store, { prober: down, now: new Date("2026-01-01T00:01:00Z") });
  assert.equal(opened.events[0].event, "incident.opened");
  await runCycle(config(), store, { prober: up, now: new Date("2026-01-01T00:02:00Z") });
  const resolved = await runCycle(config(), store, { prober: up, now: new Date("2026-01-01T00:03:00Z") });
  assert.equal(resolved.events[0].event, "incident.resolved");
  assert.equal(resolved.openIncidents.length, 0);
});

test("excludes maintenance observations from availability", async () => {
  const store = new MemoryStore();
  const input = config();
  input.maintenanceWindows = [{ name: "deploy", starts_at: "2026-01-01T00:00:00Z", ends_at: "2026-01-01T01:00:00Z" }];
  const result = await runCycle(input, store, { prober: async () => { throw new Error("offline"); }, now: new Date("2026-01-01T00:30:00Z") });
  assert.equal(result.checks[0].availability.oneHour, null);
  assert.equal(result.events.length, 0);
});

test("records alert delivery failures without losing incidents", async () => {
  const store = new MemoryStore();
  const input = config(); input.settings.failureThreshold = 1; input.alerts.webhookUrl = "https://alerts.example";
  const result = await runCycle(input, store, { prober: async () => { throw new Error("offline"); }, fetchImplementation: async () => ({ ok: false, status: 500 }), now: new Date("2026-01-01T00:00:00Z") });
  assert.match(result.events[0].notificationError, /500/);
  assert.equal(result.openIncidents.length, 1);
});
