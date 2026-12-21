# Changelog

## 0.1.1 - 2026-12-21

- Added lazy per-exchange Siebly SDK REST client cache (`src/clients.ts`) replacing per-scrape client instantiation across all 10 exchanges and Hyperliquid.
- Added strict input validation and deduplication (`src/validation.ts`) for symbols, ports, scrape/timeout intervals, exchange lists, and read-only Hyperliquid addresses.
- Hardened `src/index.ts` with `realpathSync`-guarded CLI entrypoint (`--port`, `--host`, `--symbols`, `--interval`, `--timeout`, `--watch-address`, `--no-ws`, `--testnet`, `--version`, `--help`, exit code 2 on invalid options) and exported the full programmatic API.
- Added `GET /api/exchanges`, `HEAD` support on `/metrics` and `/health`, and CORS `OPTIONS` preflight headers in `src/server.ts`.
- Expanded zero-key live mainnet `npm run smoke` to verify client caching, validation, CLI flags, HTTP endpoints, 10/10 exchanges, Hyperliquid perp/HLP metrics, and live `allMids` WebSocket teardown.
- Updated `package.json` exports, `prepublishOnly`, clean `files`, and broad SEO keywords; expanded `README.md` and added `SECURITY.md`, `CONTRIBUTING.md`, and `CHANGELOG.md`.

## 0.1.0 - 2026-12-20

- Initial release with Prometheus exporter, 10-exchange market data scraping, Hyperliquid perp/account/WebSocket metrics, Docker Compose setup, and Grafana dashboard.
