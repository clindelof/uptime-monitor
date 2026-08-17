import test from "node:test";
import assert from "node:assert/strict";
import { validateConfig } from "../src/config.js";

test("normalizes a minimal HTTP check", () => {
  const result = validateConfig({ version: 1, checks: [{ name: "web", type: "http", url: "https://example.com" }] });
  assert.equal(result.settings.failureThreshold, 3);
  assert.equal(result.checks[0].method, "GET");
});

test("rejects duplicate names and mutating methods", () => {
  assert.throws(() => validateConfig({ version: 1, checks: [{ name: "web", type: "http", url: "https://example.com" }, { name: "web", type: "dns", host: "example.com" }] }), /unique/);
  assert.throws(() => validateConfig({ version: 1, checks: [{ name: "web", type: "http", method: "POST", url: "https://example.com" }] }), /GET or HEAD/);
});

test("validates maintenance windows", () => {
  assert.throws(() => validateConfig({ version: 1, checks: [{ name: "dns", type: "dns", host: "example.com" }], maintenance_windows: [{ name: "bad", starts_at: "2026-02-02", ends_at: "2026-01-01" }] }), /valid/);
});
