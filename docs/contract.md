# Tracewise API contract

All routes run on the FastAPI app (`server.py`). Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`), `Cache-Control: no-store` on `/api/*`, 10 MB body limit (`413`), and per-IP rate limits (`429`) apply globally.

- `GET /api/health` — Returns `{ok, dbConfigured, maxBytes, maxRows}`.
- `GET /api/summary` — Synthetic benchmark summary (accounts, transfers, alert count, cutoff, seed).
- `GET /api/metrics` — Current `eval/metrics.json` ablation table.
- `GET /sample/{name}` — Allowlisted synthetic CSV fixtures (`Tracewise-Demo-Ledger.csv`, `Tracewise-Demo-Labels.csv`, `challenge.csv`, `transfers.csv`, `practice-labels.csv`, `stress.csv`, `stress-labels.csv`).
- `POST /api/inspect` — Preview uploaded CSV headers, row count, and suggested column mapping.
- `POST /api/investigate` — Validate, reject label columns, score ledger (`use_device=true|false`), compute optional `exclude` what-if and optional post-scoring `labels` evaluation.
- `POST /api/evidence` — Counterfactual & retrospective checks (`timeline`, `nodev`, `devices`, `compare`, `omit`, `before`, `through`, `window`). Refuses labels.
- `GET /api/cases`, `POST /api/cases`, `GET /api/cases/{key}`, `POST /api/cases/{key}`, `GET /api/cases/{key}/report` — Optional PostgreSQL versioned case history & PDF export (strict UUIDv4 `X-Workspace` header, 200-case workspace limit). Returns `503` if `DATABASE_URL` is unset (the UI checks `/api/health` first so normal browsing triggers zero 503s).
