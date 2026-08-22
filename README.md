# uptime-monitor

A small, stateful uptime monitoring foundation for HTTP, TCP, DNS, and TLS services. It turns repeated synthetic checks into availability history, incidents, recoveries, SLO measurements, and alert events.

`service-readiness-check` answers whether dependencies are ready at deployment time. `uptime-monitor` records whether they remain available over time.

## Features

- HTTP status, body, and latency assertions
- TCP connectivity and DNS resolution checks
- TLS chain validation and certificate-expiry thresholds
- Configurable failure and recovery thresholds
- Durable state plus an append-only JSON Lines observation ledger
- Automatic incident opening, recovery, and duration tracking
- Rolling 1-hour, 24-hour, 7-day, and 30-day availability
- Maintenance windows excluded from availability calculations
- Generic webhook notifications for incident lifecycle events
- One-shot mode for schedulers and daemon mode for containers
- JSON and Markdown status reports

## Quick start

Requires Node.js 22.19 or later.

```sh
npm ci
cp config.no-alerts.example.yaml uptime.yaml
npm run monitor -- --config uptime.yaml
```

The default invocation runs one monitoring cycle. Use daemon mode for continuous operation:

```sh
npm run monitor -- --config uptime.yaml --daemon
```

State is stored in `data/state.json`; the append-only ledger is `data/observations.jsonl`. Current reports are written to `reports/uptime.json` and `reports/uptime.md`.

## Configuration

```yaml
version: 1
slo_target: 99.9
settings:
  interval_seconds: 60
  timeout_ms: 5000
  failure_threshold: 3
  recovery_threshold: 2
  retention_days: 90
checks:
  - name: Website
    type: http
    url: https://example.com/
    expected_statuses: [200]
    maximum_latency_ms: 2000
  - name: Certificate
    type: tls
    host: example.com
    port: 443
    minimum_certificate_days: 14
```

See [config.example.yaml](config.example.yaml) for every check type, maintenance windows, and environment-backed webhook credentials. HTTP checks permit only `GET` and `HEAD` so monitoring cannot mutate the target service.

## Incident semantics

A failed sample moves a check to `degraded`. Once `failure_threshold` consecutive samples fail, the monitor opens an incident and marks the check `down`. An open incident resolves only after `recovery_threshold` consecutive successful samples. This suppresses one-off network noise while preserving every raw observation.

Checks during maintenance are recorded but do not change incident counters or availability percentages. Existing incidents remain open until normal checks demonstrate recovery.

## Webhook events

The monitor sends `incident.opened` and `incident.resolved` JSON events. A webhook delivery failure is reported in the cycle output but never discards monitoring state. Use environment variables for URLs, tokens, or other credentials.

## Docker

```sh
docker build -t uptime-monitor .
docker run --rm \
  -v "$PWD/uptime.yaml:/app/uptime.yaml:ro" \
  -v uptime-data:/app/data \
  -v "$PWD/reports:/app/reports" \
  uptime-monitor --config uptime.yaml --daemon
```

Persist `/app/data`; losing that volume resets incident counters and rolling history.

## Scheduling

For reliable one-minute checks, run the daemon on a container platform or VM. GitHub Actions scheduling is suitable for a low-cost demonstration but is not guaranteed to execute at exact intervals. The [example workflow](examples/github-actions/monitor.yml) caches state between runs and uploads the current report. Copy it into `.github/workflows/` only after adding an `uptime.yaml` configuration to your repository.

For multi-region monitoring, run independent instances with region-specific data stores, then send their events to a shared incident correlator. This repository deliberately keeps regional consensus and a public status-page UI outside its initial scope.

## Development

```sh
npm ci
npm run check
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## License

MIT
