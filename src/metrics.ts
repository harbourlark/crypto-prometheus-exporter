import { Counter, Gauge, Registry, collectDefaultMetrics } from 'prom-client';

export function createMetrics(withDefaults = true) {
  const registry = new Registry();
  if (withDefaults) collectDefaultMetrics({ register: registry, prefix: 'crypto_exporter_' });

  const gauge = <T extends string>(name: string, help: string, labelNames: readonly T[]) =>
    new Gauge<T>({ name, help, labelNames, registers: [registry] });

  return {
    registry,
    price: gauge('crypto_exchange_price_usd', 'Mid price in USD or USDT per exchange and symbol', ['exchange', 'symbol', 'market_type']),
    medianPrice: gauge('crypto_exchange_median_price_usd', 'Cross-exchange median price in USD across healthy venues', ['symbol']),
    spread: gauge('crypto_exchange_spread_bps', 'Cross-exchange max minus min price spread in basis points', ['symbol']),
    up: gauge('crypto_exchange_scrape_up', 'Whether the last scrape of an exchange succeeded (1) or failed (0)', ['exchange']),
    exchangesUpTotal: gauge('crypto_exporter_exchanges_up_total', 'Number of exchanges whose last scrape succeeded', []),
    duration: gauge('crypto_exchange_scrape_duration_ms', 'Duration of the last scrape per exchange in milliseconds', ['exchange']),
    funding: gauge('hyperliquid_funding_rate_hourly', 'Hyperliquid hourly perp funding rate', ['coin']),
    fundingApr: gauge('hyperliquid_funding_apr_percent', 'Hyperliquid funding rate annualised in percent', ['coin']),
    openInterest: gauge('hyperliquid_open_interest_usd', 'Hyperliquid open interest in USD (contracts times mark price)', ['coin']),
    markPrice: gauge('hyperliquid_mark_price_usd', 'Hyperliquid perp mark price in USD', ['coin']),
    bookSpread: gauge('hyperliquid_orderbook_spread_bps', 'Hyperliquid L2 best bid/ask spread in basis points', ['coin']),
    bidDepth: gauge('hyperliquid_orderbook_bid_depth_usd', 'Hyperliquid bid depth in USD over the top N levels', ['coin', 'levels']),
    askDepth: gauge('hyperliquid_orderbook_ask_depth_usd', 'Hyperliquid ask depth in USD over the top N levels', ['coin', 'levels']),
    bookImbalance: gauge('hyperliquid_orderbook_imbalance_ratio', 'Hyperliquid top-N L2 bid/ask depth imbalance in [-1, 1]', ['coin', 'levels']),
    accountValue: gauge('hyperliquid_account_value_usd', 'Read-only Hyperliquid perp account value in USD', ['address']),
    positionNotional: gauge('hyperliquid_position_notional_usd', 'Read-only Hyperliquid position notional in USD', ['address', 'coin']),
    wsMid: gauge('hyperliquid_ws_mid_price_usd', 'Hyperliquid mid price from the allMids WebSocket stream', ['coin']),
    wsUpdates: new Counter({ name: 'hyperliquid_ws_updates_total', help: 'Number of allMids WebSocket updates received', registers: [registry] }),
    lastScrape: gauge('crypto_exporter_last_scrape_timestamp_seconds', 'Unix time of the last completed scrape', []),
  };
}

export type Metrics = ReturnType<typeof createMetrics>;
