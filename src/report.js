export function toMarkdown(result) {
  const lines = ["# Uptime status", "", `Generated ${result.generatedAt}.`, "", "| Check | State | Latency | 1h | 24h | 7d | 30d |", "|---|---:|---:|---:|---:|---:|---:|"];
  const display = (value) => value === null ? "n/a" : `${value}%`;
  for (const check of result.checks) lines.push(`| ${check.name} | ${check.status} | ${check.lastLatencyMs ?? "n/a"} ms | ${display(check.availability.oneHour)} | ${display(check.availability.oneDay)} | ${display(check.availability.sevenDays)} | ${display(check.availability.thirtyDays)} |`);
  if (result.openIncidents.length) lines.push("", "## Open incidents", "", ...result.openIncidents.map((incident) => `- **${incident.check}** since ${incident.openedAt}: ${incident.cause}`));
  if (result.events.length) lines.push("", "## Events", "", ...result.events.map((event) => `- ${event.event}: ${event.incident.check}${event.notificationError ? ` (alert failed: ${event.notificationError})` : ""}`));
  return `${lines.join("\n")}\n`;
}
