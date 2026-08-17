import { probe } from "./probes.js";
import { pruneState } from "./store.js";

function maintenanceFor(config, check, now) {
  return config.maintenanceWindows.find((window) => {
    const applies = !window.checks || window.checks.includes(check.name);
    return applies && Date.parse(window.starts_at) <= now.getTime() && now.getTime() < Date.parse(window.ends_at);
  }) ?? null;
}

function assess(check, observation) {
  const failures = [];
  if (observation.latencyMs > check.maximumLatencyMs) failures.push(`Latency ${Math.round(observation.latencyMs)}ms exceeded ${check.maximumLatencyMs}ms`);
  if (check.type === "http") {
    if (!check.expectedStatuses.includes(observation.status)) failures.push(`HTTP ${observation.status} was not expected`);
    if (check.bodyContains !== null && !observation.body.includes(check.bodyContains)) failures.push(`Response body did not contain ${JSON.stringify(check.bodyContains)}`);
  }
  if (check.type === "tls" && observation.certificateDaysRemaining < check.minimumCertificateDays) failures.push(`Certificate expires in ${observation.certificateDaysRemaining} days`);
  return failures;
}

function availability(observations, checkName, since) {
  const samples = observations.filter((item) => item.check === checkName && Date.parse(item.checkedAt) >= since);
  if (!samples.length) return null;
  const eligible = samples.filter((item) => !item.maintenance);
  if (!eligible.length) return null;
  return Math.round((eligible.filter((item) => item.up).length / eligible.length) * 100000) / 1000;
}

async function notify(config, event, fetchImplementation) {
  if (!config.alerts.webhookUrl) return;
  const response = await fetchImplementation(config.alerts.webhookUrl, { method: "POST", headers: { "content-type": "application/json", ...config.alerts.headers }, body: JSON.stringify(event), signal: AbortSignal.timeout(config.settings.timeoutMs) });
  if (!response.ok) throw new Error(`Alert webhook returned HTTP ${response.status}`);
}

export async function runCycle(config, store, { prober = probe, fetchImplementation = fetch, now = new Date() } = {}) {
  const state = pruneState(await store.load(), config.settings.retentionDays, now);
  const observations = await Promise.all(config.checks.map(async (check) => {
    const maintenance = maintenanceFor(config, check, now);
    try {
      const result = await prober(check, config.settings.timeoutMs);
      const failures = assess(check, result);
      return { checkedAt: now.toISOString(), check: check.name, type: check.type, up: failures.length === 0, maintenance: maintenance?.name ?? null, latencyMs: Math.round(result.latencyMs * 100) / 100, details: { ...result, body: undefined }, error: failures.join("; ") || null };
    } catch (error) {
      return { checkedAt: now.toISOString(), check: check.name, type: check.type, up: false, maintenance: maintenance?.name ?? null, latencyMs: null, details: null, error: error.message };
    }
  }));

  const events = [];
  for (const observation of observations) {
    const current = state.checks[observation.check] ?? { consecutiveFailures: 0, consecutiveSuccesses: 0, status: "unknown", incidentId: null };
    if (observation.maintenance) {
      current.status = "maintenance";
    } else if (observation.up) {
      current.consecutiveSuccesses += 1;
      current.consecutiveFailures = 0;
      if (current.incidentId && current.consecutiveSuccesses >= config.settings.recoveryThreshold) {
        const incident = state.incidents.find((item) => item.id === current.incidentId);
        incident.status = "resolved";
        incident.recoveredAt = observation.checkedAt;
        incident.durationSeconds = Math.round((Date.parse(incident.recoveredAt) - Date.parse(incident.openedAt)) / 1000);
        events.push({ event: "incident.resolved", incident });
        current.incidentId = null;
      }
      current.status = current.incidentId ? "recovering" : "up";
    } else {
      current.consecutiveFailures += 1;
      current.consecutiveSuccesses = 0;
      if (!current.incidentId && current.consecutiveFailures >= config.settings.failureThreshold) {
        const incident = { id: `${observation.check.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.parse(observation.checkedAt)}`, check: observation.check, status: "open", openedAt: observation.checkedAt, recoveredAt: null, durationSeconds: null, cause: observation.error };
        state.incidents.push(incident);
        current.incidentId = incident.id;
        events.push({ event: "incident.opened", incident });
      }
      current.status = current.incidentId ? "down" : "degraded";
    }
    current.lastCheckedAt = observation.checkedAt;
    current.lastLatencyMs = observation.latencyMs;
    current.lastError = observation.error;
    state.checks[observation.check] = current;
  }
  state.observations.push(...observations);
  pruneState(state, config.settings.retentionDays, now);
  for (const event of events) {
    try { await notify(config, { ...event, emittedAt: now.toISOString() }, fetchImplementation); }
    catch (error) { event.notificationError = error.message; }
  }
  await store.save(state, observations);
  const windows = { oneHour: 3600000, oneDay: 86400000, sevenDays: 604800000, thirtyDays: 2592000000 };
  const checks = config.checks.map((check) => ({ name: check.name, ...state.checks[check.name], availability: Object.fromEntries(Object.entries(windows).map(([name, duration]) => [name, availability(state.observations, check.name, now.getTime() - duration)])), sloTarget: config.sloTarget }));
  return { schemaVersion: 1, generatedAt: now.toISOString(), checks, observations, events, openIncidents: state.incidents.filter((item) => item.status === "open") };
}
