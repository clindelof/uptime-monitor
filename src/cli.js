#!/usr/bin/env node
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "./config.js";
import { toMarkdown } from "./report.js";
import { runCycle } from "./runner.js";
import { FileStore } from "./store.js";

function parse(argv) {
  const result = { config: "uptime.yaml", daemon: false, validate: false };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--config") result.config = argv[++index];
    else if (argv[index] === "--daemon") result.daemon = true;
    else if (argv[index] === "--validate") result.validate = true;
    else if (["--help", "-h"].includes(argv[index])) result.help = true;
    else throw new Error(`Unknown option: ${argv[index]}`);
  }
  return result;
}

const help = `Usage: uptime-monitor [options]\n\n  --config <file>  YAML configuration (default: uptime.yaml)\n  --daemon         Run continuously at the configured interval\n  --validate       Validate configuration without probing\n  --help           Show this help`;

async function execute(config, store) {
  const result = await runCycle(config, store);
  const output = path.resolve(config.settings.reportDirectory);
  await mkdir(output, { recursive: true });
  const markdown = toMarkdown(result);
  await Promise.all([writeFile(path.join(output, "uptime.json"), `${JSON.stringify(result, null, 2)}\n`), writeFile(path.join(output, "uptime.md"), markdown)]);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, markdown);
  console.log(markdown.trim());
}

try {
  const args = parse(process.argv.slice(2));
  if (args.help) { console.log(help); process.exit(0); }
  const config = await loadConfig(args.config);
  if (args.validate) { console.log(`Valid configuration: ${config.checks.length} checks.`); process.exit(0); }
  const store = new FileStore(config.settings.dataDirectory);
  await execute(config, store);
  if (args.daemon) {
    let running = false;
    setInterval(async () => {
      if (running) return;
      running = true;
      try { await execute(config, store); } catch (error) { console.error(`Cycle failed: ${error.message}`); }
      finally { running = false; }
    }, config.settings.intervalSeconds * 1000);
  }
} catch (error) {
  console.error(`uptime-monitor: ${error.message}`);
  process.exit(2);
}
