import { readFile } from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";

function object(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object`);
}

function integer(value, label, minimum, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) throw new Error(`${label} must be an integer between ${minimum} and ${maximum}`);
}

function expand(value) {
  if (typeof value === "string") return value.replace(/\$\{([A-Z0-9_]+)\}/g, (_, name) => {
    if (process.env[name] === undefined) throw new Error(`Environment variable ${name} is required`);
    return process.env[name];
  });
  if (Array.isArray(value)) return value.map(expand);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, expand(item)]));
  return value;
}

export function validateConfig(raw) {
  object(raw, "Configuration");
  if (raw.version !== 1) throw new Error("Configuration version must be 1");
  if (!Array.isArray(raw.checks) || raw.checks.length === 0) throw new Error("At least one check is required");
  const names = new Set();
  const checks = raw.checks.map((check, index) => {
    object(check, `Check ${index + 1}`);
    if (typeof check.name !== "string" || !check.name.trim()) throw new Error(`Check ${index + 1} requires a name`);
    if (names.has(check.name)) throw new Error(`Check names must be unique: ${check.name}`);
    names.add(check.name);
    if (!["http", "tcp", "dns", "tls"].includes(check.type)) throw new Error(`Check ${check.name} has unsupported type ${check.type}`);
    if (check.type === "http") {
      try { new URL(check.url); } catch { throw new Error(`Check ${check.name} requires a valid URL`); }
      if (!/^https?:/.test(check.url)) throw new Error(`Check ${check.name} must use HTTP or HTTPS`);
      if (!["GET", "HEAD"].includes((check.method ?? "GET").toUpperCase())) throw new Error(`Check ${check.name} method must be GET or HEAD`);
    } else if (typeof check.host !== "string" || !check.host) throw new Error(`Check ${check.name} requires a host`);
    if (["tcp", "tls"].includes(check.type)) integer(check.port ?? (check.type === "tls" ? 443 : null), `Check ${check.name} port`, 1, 65535);
    const expectedStatuses = check.expected_statuses ?? [200];
    if (!Array.isArray(expectedStatuses) || expectedStatuses.length === 0 || expectedStatuses.some((status) => !Number.isInteger(status))) throw new Error(`Check ${check.name} expected_statuses must contain integers`);
    const maximumLatencyMs = check.maximum_latency_ms ?? 3000;
    integer(maximumLatencyMs, `Check ${check.name} maximum_latency_ms`, 1);
    return {
      name: check.name.trim(), type: check.type, url: check.url, host: check.host,
      port: check.port ?? (check.type === "tls" ? 443 : null), method: (check.method ?? "GET").toUpperCase(),
      headers: check.headers ?? {}, expectedStatuses, maximumLatencyMs,
      bodyContains: check.body_contains ?? null, minimumCertificateDays: check.minimum_certificate_days ?? 14,
      tags: check.tags ?? []
    };
  });
  const settings = raw.settings ?? {};
  object(settings, "settings");
  const normalizedSettings = {
    intervalSeconds: settings.interval_seconds ?? 60, timeoutMs: settings.timeout_ms ?? 5000,
    failureThreshold: settings.failure_threshold ?? 3, recoveryThreshold: settings.recovery_threshold ?? 2,
    retentionDays: settings.retention_days ?? 90, dataDirectory: settings.data_directory ?? "data",
    reportDirectory: settings.report_directory ?? "reports"
  };
  integer(normalizedSettings.intervalSeconds, "settings.interval_seconds", 10, 86400);
  integer(normalizedSettings.timeoutMs, "settings.timeout_ms", 1, 300000);
  integer(normalizedSettings.failureThreshold, "settings.failure_threshold", 1, 100);
  integer(normalizedSettings.recoveryThreshold, "settings.recovery_threshold", 1, 100);
  integer(normalizedSettings.retentionDays, "settings.retention_days", 1, 3650);
  const maintenanceWindows = raw.maintenance_windows ?? [];
  if (!Array.isArray(maintenanceWindows)) throw new Error("maintenance_windows must be an array");
  for (const window of maintenanceWindows) {
    object(window, "Maintenance window");
    if (!window.name || Number.isNaN(Date.parse(window.starts_at)) || Number.isNaN(Date.parse(window.ends_at)) || Date.parse(window.starts_at) >= Date.parse(window.ends_at)) throw new Error("Maintenance windows require a name and valid starts_at/ends_at range");
  }
  const alerts = raw.alerts ?? {};
  object(alerts, "alerts");
  const sloTarget = raw.slo_target ?? 99.9;
  if (typeof sloTarget !== "number" || sloTarget <= 0 || sloTarget > 100) throw new Error("slo_target must be greater than 0 and no more than 100");
  return expand({ version: 1, checks, settings: normalizedSettings, sloTarget, maintenanceWindows, alerts: { webhookUrl: alerts.webhook_url ?? null, headers: alerts.headers ?? {} } });
}

export async function loadConfig(filePath) {
  return validateConfig(YAML.parse(await readFile(path.resolve(filePath), "utf8")));
}
