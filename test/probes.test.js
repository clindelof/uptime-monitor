import test from "node:test";
import assert from "node:assert/strict";
import { probeHttp } from "../src/probes.js";

test("captures an HTTP observation", async () => {
  const observation = await probeHttp({ url: "https://example.com", method: "GET", headers: {} }, 100, async () => ({ status: 200, url: "https://example.com/", headers: new Headers(), text: async () => "ok" }));
  assert.equal(observation.status, 200);
  assert.equal(observation.body, "ok");
});

test("does not read a response body for HEAD", async () => {
  let read = false;
  await probeHttp({ url: "https://example.com", method: "HEAD", headers: {} }, 100, async () => ({ status: 200, url: "", headers: new Headers(), text: async () => { read = true; return ""; } }));
  assert.equal(read, false);
});
