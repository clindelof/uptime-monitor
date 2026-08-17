import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FileStore, pruneState } from "../src/store.js";

test("persists state and append-only observations", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "uptime-store-"));
  try {
    const store = new FileStore(directory);
    const state = { schemaVersion: 1, checks: {}, incidents: [], observations: [] };
    const observation = { check: "web", checkedAt: "2026-01-01T00:00:00Z", up: true };
    await store.save(state, [observation]);
    assert.deepEqual(await store.load(), state);
    assert.match(await readFile(path.join(directory, "observations.jsonl"), "utf8"), /"web"/);
  } finally { await rm(directory, { recursive: true }); }
});

test("prunes resolved history but retains open incidents", () => {
  const state = { observations: [{ checkedAt: "2025-01-01T00:00:00Z" }], incidents: [{ status: "open", openedAt: "2025-01-01T00:00:00Z" }, { status: "resolved", recoveredAt: "2025-01-01T00:00:00Z" }] };
  pruneState(state, 30, new Date("2026-01-01T00:00:00Z"));
  assert.equal(state.observations.length, 0);
  assert.equal(state.incidents.length, 1);
});
