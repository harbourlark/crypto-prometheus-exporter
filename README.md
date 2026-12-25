# crypto-prometheus-exporter

[![npm version](https://img.shields.io/npm/v/crypto-prometheus-exporter.svg)](https://www.npmjs.com/package/crypto-prometheus-exporter)
[![CI](https://github.com/harbourlark/crypto-prometheus-exporter/actions/workflows/ci.yml/badge.svg)](https://github.com/harbourlark/crypto-prometheus-exporter/actions/workflows/ci.yml)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

A strictly typed Prometheus exporter, alerting rule pack, and Grafana dashboard for real-time crypto market data across **10 exchanges**, powered by the [Siebly](https://siebly.io) TypeScript SDKs ([siebly.com](https://siebly.com) | [docs.siebly.com](https://docs.siebly.com)), with dedicated [Hyperliquid](https://docs.siebly.com/hyperliquid/) perp metrics (funding rate, annualised funding APR, open interest, mark price, L2 order book depth and imbalance, optional read-only address tracking, and live `allMids` WebSocket gauges).

Zero API keys or private keys are required. All market data is public, and Hyperliquid account tracking is strictly read-only by public EVM address.

## Architecture

```text
  10 Siebly TypeScript SDKs (cached REST clients + Hyperliquid allMids WS)
  ┌─────────────────────────────────────────────────────────────────────┐
  │ Hyperliquid  Binance  Bybit  OKX  Bitget  KuCoin  Gate.io  Coinbase │
  │ Kraken       HTX                                                    │
  └───────────────────────────────┬─────────────────────────────────────┘
                                  │
                     Non-overlapping scrape loop
                      + live allMids WS stream
                                  ▼
                  ┌───────────────────────────────┐
                  │  crypto-prometheus-exporter   │
                  │  - GET /metrics (prom-client) │
                  │  - GET /health                │
                  │  - GET /api/exchanges         │
                  │  - GET /api/snapshot          │
                  │  - GET /api/summary           │
                  └───────────────┬───────────────┘
                                  │
           Prometheus scrape + alerting rules -> Grafana dashboard
```

## Quick start

```bash
git clone https://github.com/harbourlark/crypto-prometheus-exporter.git
cd crypto-prometheus-exporter
npm ci && npm run build
npm start
curl -s http://localhost:9464/metrics | grep hyperliquid_funding
```

Run with CLI flags:

```bash
node dist/index.js --port 9464 --symbols BTC,ETH,SOL,HYPE --interval 15000
node dist/index.js --watch-address 0xdfc24b077bc1425ad1dea75bcb6f8158e10df303
```

With Prometheus (Docker Compose):

```bash
docker compose up --build
# exporter: http://localhost:9464/metrics
# prometheus: http://localhost:9090
```

## Prometheus alerting rules

A drop-in rule pack is included in [`prometheus-alerts.yml`](./prometheus-alerts.yml) covering:

- `CryptoExchangeScrapeDown`: fires when any exchange has `crypto_exchange_scrape_up == 0` for 2 minutes
- `CryptoExporterDegradedVenues`: fires when `crypto_exporter_exchanges_up_total < 8`
- `CryptoCrossExchangeSpreadWide`: fires when cross-exchange spread exceeds 50 bps
- `HyperliquidFundingAprExtreme`: fires when `abs(hyperliquid_funding_apr_percent) > 100`
- `HyperliquidOrderbookSpreadWide`: fires when Hyperliquid L2 top-of-book spread exceeds 15 bps
- `CryptoExporterStaleScrape`: fires when no scrape completes for over 120 seconds

Reference it from `prometheus.yml` under `rule_files:` to enable alerting immediately.

## CLI options and environment variables

| CLI flag | Env variable | Default | Description |
| --- | --- | --- | --- |
| `--port <n>` | `PORT` | `9464` | HTTP listen port (0 for ephemeral, 1 to 65535) |
| `--host <addr>` | `HOST` | `0.0.0.0` | HTTP bind address |
| `--symbols <a,b,c>` | `SYMBOLS` | `BTC,ETH,SOL` | Comma-separated base symbols (validated and deduplicated) |
| `--interval <ms>` | `SCRAPE_INTERVAL_MS` | `15000` | Scrape interval in ms (1000 to 3600000) |
| `--timeout <ms>` | `EXCHANGE_TIMEOUT_MS` | `10000` | Per-exchange timeout in ms (500 to 120000) |
| `--watch-address <0x>` | `HYPERLIQUID_WATCH_ADDRESS` | none | Optional read-only Hyperliquid EVM address |
| `--no-ws` | `HYPERLIQUID_WS=false` | enabled | Disable Hyperliquid `allMids` WebSocket stream |
| `--testnet` | `HYPERLIQUID_TESTNET=true` | `false` | Use Hyperliquid testnet for perp/account/WebSocket metrics |
| `-v, --version` | | | Print package version and exit |
| `-h, --help` | | | Print usage help and exit |

## HTTP endpoints

| Route | Method | Description |
| --- | --- | --- |
| `/metrics` | `GET`, `HEAD` | Prometheus exposition format from a dedicated `prom-client` registry |
| `/health` | `GET`, `HEAD` | JSON health: last scrape time, exchanges up/total, WebSocket state |
| `/api/exchanges` | `GET`, `HEAD` | JSON list of all 10 supported exchanges and their Siebly SDKs |
| `/api/snapshot` | `GET`, `HEAD` | JSON snapshot of latest prices, median prices, spreads, Hyperliquid perps, and watched account |
| `/api/summary` | `GET`, `HEAD` | JSON analytics summary: venue availability %, ranked cross-exchange spreads, and Hyperliquid funding extremes |

## Exported metrics

| Metric | Labels | Description |
| --- | --- | --- |
| `crypto_exchange_price_usd` | `exchange`, `symbol`, `market_type` | Mid price per exchange (perp on Hyperliquid, spot elsewhere) |
| `crypto_exchange_median_price_usd` | `symbol` | Cross-exchange median price in USD across healthy venues |
| `crypto_exchange_spread_bps` | `symbol` | Max minus min price across reporting exchanges, in bps |
| `crypto_exchange_scrape_up` | `exchange` | `1` if every symbol scraped cleanly, else `0` |
| `crypto_exporter_exchanges_up_total` | | Count of exchanges whose last scrape succeeded (`0` to `10`) |
| `crypto_exchange_scrape_duration_ms` | `exchange` | Last scrape latency per exchange |
| `hyperliquid_funding_rate_hourly` | `coin` | Hourly funding rate |
| `hyperliquid_funding_apr_percent` | `coin` | Funding annualised (`rate * 24 * 365 * 100`) |
| `hyperliquid_open_interest_usd` | `coin` | Open interest multiplied by mark price |
| `hyperliquid_mark_price_usd` | `coin` | Perp mark price |
| `hyperliquid_orderbook_spread_bps` | `coin` | L2 best bid/ask spread in bps |
| `hyperliquid_orderbook_bid_depth_usd`, `hyperliquid_orderbook_ask_depth_usd` | `coin`, `levels` | USD depth over the top 5 levels |
| `hyperliquid_orderbook_imbalance_ratio` | `coin`, `levels` | Top-5 L2 bid/ask imbalance in `[-1, 1]` |
| `hyperliquid_account_value_usd` | `address` | Account value of `HYPERLIQUID_WATCH_ADDRESS` |
| `hyperliquid_position_notional_usd` | `address`, `coin` | Position notional of the watched address |
| `hyperliquid_ws_mid_price_usd` | `coin` | Mid price from the live `allMids` WebSocket stream |
| `hyperliquid_ws_updates_total` | | Count of `allMids` WebSocket updates received |
| `crypto_exporter_last_scrape_timestamp_seconds` | | Unix timestamp of the last completed scrape |

Default Node.js process metrics are also exported with the `crypto_exporter_` prefix.

## Programmatic usage and zero-network analytics subpath

```typescript
import { loadConfig, startExporter } from 'crypto-prometheus-exporter';
import {
  buildSnapshotSummary,
  computeBookImbalance,
  summariseCrossExchangeSpread,
} from 'crypto-prometheus-exporter/analytics';

const config = {
  ...loadConfig(),
  port: 9464,
  symbols: ['BTC', 'ETH', 'SOL'],
};

const exporter = await startExporter(config);
const snapshot = await exporter.scrape();
if (snapshot) {
  const summary = buildSnapshotSummary(snapshot);
  console.log('Availability:', summary.health.availabilityPct + '%');
  console.log('Widest spread:', summary.symbols[0]);
}
await exporter.stop();
```

## Supported exchanges (all 10 active Siebly SDKs)

| Exchange | Siebly SDK | Market format | GitHub | Docs |
| --- | --- | --- | --- | --- |
| Hyperliquid | `@siebly/hyperliquid-api` | `BTC-PERP` | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) | [docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/) |
| Binance | `binance` | `BTCUSDT` | [sieblyio/binance](https://github.com/sieblyio/binance) | [docs.siebly.com/binance/](https://docs.siebly.com/binance/) |
| Bybit | `bybit-api` | `BTCUSDT` | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) | [docs.siebly.com/bybit/](https://docs.siebly.com/bybit/) |
| OKX | `okx-api` | `BTC-USDT` | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) | [docs.siebly.com/okx/](https://docs.siebly.com/okx/) |
| Bitget | `bitget-api` | `BTCUSDT` | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) | [docs.siebly.com/bitget/](https://docs.siebly.com/bitget/) |
| KuCoin | `kucoin-api` | `BTC-USDT` | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) | [docs.siebly.com/kucoin/](https://docs.siebly.com/kucoin/) |
| Gate.io | `gateio-api` | `BTC_USDT` | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) | [docs.siebly.com/gateio/](https://docs.siebly.com/gateio/) |
| Coinbase | `coinbase-api` | `BTC-USD` | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) | [docs.siebly.com/coinbase/](https://docs.siebly.com/coinbase/) |
| Kraken | `@siebly/kraken-api` | `XBTUSD` | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) | [docs.siebly.com/kraken/](https://docs.siebly.com/kraken/) |
| HTX | `@siebly/htx-api` | `btcusdt` | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) | [docs.siebly.com/htx/](https://docs.siebly.com/htx/) |

Documentation: [docs.siebly.com](https://docs.siebly.com) | Hyperliquid docs: [docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/) | Site: [siebly.io](https://siebly.io) / [siebly.com](https://siebly.com)

## Security and API key hygiene

This exporter uses public market data endpoints and read-only Hyperliquid address queries only, so it does not require any API keys or private keys. If you extend it to scrape private account balances or order state on centralised exchanges, always create dedicated read-only API keys with the minimum permissions required and strict IP whitelists. On Hyperliquid, prefer read-only address queries or scoped API wallets rather than exposing a main wallet private key. See [SECURITY.md](./SECURITY.md) for reporting details.

## Verification

Run the zero-network unit test suite and the zero-key live mainnet smoke check:

```bash
npm run typecheck
npm run build
npm test
npm run smoke
```

## Troubleshooting

- **One exchange shows `crypto_exchange_scrape_up == 0`**: Check `GET /api/snapshot` for the per-exchange `error` string; some symbols are not listed on every exchange, or an exchange may enforce regional IP restrictions.
- **`GET /api/snapshot` or `GET /api/summary` returns 503 right after boot**: The first scrape is still in flight; wait a few seconds or poll `GET /health` until `status` is `"ok"`.
- **High scrape latency**: Increase `--timeout` or `--interval` when tracking many symbols across all 10 exchanges.

## Related Siebly open-source tools

- [hyperliquid-api-mcp](https://github.com/harbourlark/hyperliquid-api-mcp): MCP server for Hyperliquid market data, funding, L2 books, and account state
- [crypto-exchange-mcp-server](https://github.com/harbourlark/crypto-exchange-mcp-server): Multi-exchange MCP server across all 10 Siebly SDKs
- [otel-crypto-exchange](https://github.com/harbourlark/otel-crypto-exchange): OpenTelemetry tracing and metrics across all 10 exchanges
- [hyperliquid-live-chart](https://github.com/harbourlark/hyperliquid-live-chart): Real-time Hyperliquid Lightweight Charts web app

## Licence

MIT. See [LICENSE](./LICENSE).
