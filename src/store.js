import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

function emptyState() {
  return { schemaVersion: 1, checks: {}, incidents: [], observations: [] };
}

export class FileStore {
  constructor(directory) {
    this.directory = path.resolve(directory);
    this.statePath = path.join(this.directory, "state.json");
    this.logPath = path.join(this.directory, "observations.jsonl");
  }

  async load() {
    try { return JSON.parse(await readFile(this.statePath, "utf8")); }
    catch (error) { if (error.code === "ENOENT") return emptyState(); throw error; }
  }

  async save(state, observations) {
    await mkdir(this.directory, { recursive: true });
    if (observations.length) await appendFile(this.logPath, `${observations.map((item) => JSON.stringify(item)).join("\n")}\n`);
    const temporary = `${this.statePath}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`);
    await rename(temporary, this.statePath);
  }
}

export function pruneState(state, retentionDays, now = new Date()) {
  const cutoff = now.getTime() - retentionDays * 86400000;
  state.observations = state.observations.filter((item) => Date.parse(item.checkedAt) >= cutoff);
  state.incidents = state.incidents.filter((item) => item.status === "open" || Date.parse(item.recoveredAt) >= cutoff);
  return state;
}
