# crypto-prometheus-exporter

[![CI](https://github.com/harbourlark/crypto-prometheus-exporter/actions/workflows/ci.yml/badge.svg)](https://github.com/harbourlark/crypto-prometheus-exporter/actions/workflows/ci.yml)

A strictly typed Prometheus exporter for crypto market data across 10 exchanges, with Hyperliquid perp metrics (funding, open interest, mark price, L2 depth, live WebSocket mids) and a ready Grafana dashboard.

No API keys or private keys are needed. Everything is public market data, plus optional read-only tracking of any Hyperliquid address.

## Quick start

```bash
git clone https://github.com/harbourlark/crypto-prometheus-exporter.git
cd crypto-prometheus-exporter
npm ci && npm run build
npm start
curl -s localhost:9464/metrics | grep hyperliquid_funding
```

With Prometheus (Docker Compose):

```bash
docker compose up --build
# exporter: http://localhost:9464/metrics, Prometheus: http://localhost:9090
```

Import `grafana/dashboard.json` into Grafana and pick your Prometheus data source.

## Endpoints

| Route | Description |
| --- | --- |
| `GET /metrics` | Prometheus exposition format from a dedicated `prom-client` registry |
| `GET /health` | JSON: last scrape time, exchanges up/total, WebSocket state |
| `GET /api/snapshot` | JSON: latest prices, cross-exchange spreads, Hyperliquid perp metrics, watched account |

## Metrics

| Metric | Labels | Description |
| --- | --- | --- |
| `crypto_exchange_price_usd` | exchange, symbol, market_type | Mid price per exchange (perp on Hyperliquid, spot elsewhere) |
| `crypto_exchange_spread_bps` | symbol | Max minus min price across reporting exchanges, in bps |
| `crypto_exchange_scrape_up` | exchange | 1 if every symbol scraped, else 0 |
| `crypto_exchange_scrape_duration_ms` | exchange | Last scrape latency |
| `hyperliquid_funding_rate_hourly` | coin | Hourly funding rate |
| `hyperliquid_funding_apr_percent` | coin | Funding annualised (rate x 24 x 365 x 100) |
| `hyperliquid_open_interest_usd` | coin | Open interest x mark price |
| `hyperliquid_mark_price_usd` | coin | Perp mark price |
| `hyperliquid_orderbook_spread_bps` | coin | L2 best bid/ask spread |
| `hyperliquid_orderbook_bid_depth_usd`, `hyperliquid_orderbook_ask_depth_usd` | coin, levels | USD depth over the top 5 levels |
| `hyperliquid_account_value_usd` | address | Account value of `HYPERLIQUID_WATCH_ADDRESS` |
| `hyperliquid_position_notional_usd` | address, coin | Position notional of the watched address |
| `hyperliquid_ws_mid_price_usd` | coin | Mid price from the `allMids` WebSocket stream |
| `hyperliquid_ws_updates_total` | | Count of `allMids` updates received |

Default Node.js process metrics are also exported with the `crypto_exporter_` prefix.

## Configuration

All optional, see `.env.example`.

| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `9464` | `0` picks a free port |
| `HOST` | `0.0.0.0` | |
| `SYMBOLS` | `BTC,ETH,SOL` | Base assets, quoted in USDT (USD on Coinbase and Kraken) |
| `SCRAPE_INTERVAL_MS` | `15000` | Background loop, scrapes never overlap |
| `EXCHANGE_TIMEOUT_MS` | `10000` | Per request |
| `HYPERLIQUID_WATCH_ADDRESS` | | Any 0x address or vault, read-only |
| `HYPERLIQUID_WS` | `true` | Set `false` to disable the `allMids` stream |
| `HYPERLIQUID_TESTNET` | `false` | |

## Live smoke test

```bash
npm run smoke
```

Starts the exporter on port 0, runs one mainnet scrape across all 10 exchanges, Hyperliquid funding and open interest, L2 books, the HLP vault account and a live `allMids` tick, then checks `/health`, `/api/snapshot` and every metric family on `/metrics`. It fails unless 10/10 exchanges report with 0 errors.

## Exchanges and SDKs

Every exchange call goes through a typed SDK from [Siebly](https://siebly.io), so there are no hand-written endpoints, signatures or raw HTTP calls in this repo. Docs: [docs.siebly.com](https://docs.siebly.com/), with a Hyperliquid guide at [docs.siebly.com/hyperliquid](https://docs.siebly.com/hyperliquid/). More at [siebly.com](https://siebly.com).

| Exchange | npm package | Repository |
| --- | --- | --- |
| Hyperliquid | [`@siebly/hyperliquid-api`](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) |
| Binance | [`binance`](https://www.npmjs.com/package/binance) | [sieblyio/binance](https://github.com/sieblyio/binance) |
| Bybit | [`bybit-api`](https://www.npmjs.com/package/bybit-api) | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) |
| OKX | [`okx-api`](https://www.npmjs.com/package/okx-api) | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) |
| Bitget | [`bitget-api`](https://www.npmjs.com/package/bitget-api) | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) |
| KuCoin | [`kucoin-api`](https://www.npmjs.com/package/kucoin-api) | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) |
| Gate.io | [`gateio-api`](https://www.npmjs.com/package/gateio-api) | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) |
| Coinbase | [`coinbase-api`](https://www.npmjs.com/package/coinbase-api) | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) |
| Kraken | [`@siebly/kraken-api`](https://www.npmjs.com/package/@siebly/kraken-api) | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) |
| HTX | [`@siebly/htx-api`](https://www.npmjs.com/package/@siebly/htx-api) | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) |

## Security

- This exporter only reads public data. It never needs API keys, wallet keys or signing.
- If you extend it with private endpoints, use API keys with the minimum permissions required (read-only for metrics), and lock every key to a strict IP whitelist.
- On Hyperliquid, use a dedicated API (agent) wallet for anything that signs, never your main wallet key. Read-only address tracking needs only the public address.
- Do not expose `/metrics` to the public internet without a reverse proxy or network policy.

## Licence

MIT
