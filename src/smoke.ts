import { loadConfig } from './config.js';
import { startExporter } from './server.js';

const HLP_VAULT = '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303';
const REQUIRED = [
  'crypto_exchange_price_usd', 'crypto_exchange_spread_bps', 'crypto_exchange_scrape_up', 'crypto_exchange_scrape_duration_ms',
  'hyperliquid_funding_rate_hourly', 'hyperliquid_funding_apr_percent', 'hyperliquid_open_interest_usd', 'hyperliquid_mark_price_usd',
  'hyperliquid_orderbook_spread_bps', 'hyperliquid_orderbook_bid_depth_usd', 'hyperliquid_orderbook_ask_depth_usd',
  'hyperliquid_account_value_usd', 'hyperliquid_position_notional_usd', 'hyperliquid_ws_mid_price_usd', 'hyperliquid_ws_updates_total',
];

function assert(condition: unknown, msg: string): asserts condition {
  if (!condition) throw new Error('Smoke check failed: ' + msg);
}

const config = { ...loadConfig({ HYPERLIQUID_WATCH_ADDRESS: HLP_VAULT, SCRAPE_INTERVAL_MS: '600000' }), port: 0, host: '127.0.0.1' };
const exporter = await startExporter(config, { defaultMetrics: false });
const base = 'http://127.0.0.1:' + exporter.port;

try {
  const [snap] = await Promise.all([exporter.scrape(), exporter.stream?.nextTick(20_000)]);
  assert(snap, 'scrape returned a snapshot');

  const health = (await (await fetch(base + '/health')).json()) as { exchangesUp: number; exchangesTotal: number; wsConnected: boolean };
  const snapshot = (await (await fetch(base + '/api/snapshot')).json()) as typeof snap;
  const metricsRes = await fetch(base + '/metrics');
  const text = await metricsRes.text();

  for (const [ex, state] of Object.entries(snapshot.exchanges)) {
    console.log((state.up ? 'ok   ' : 'FAIL ') + ex.padEnd(12) + String(state.durationMs).padStart(5) + 'ms  BTC=' + (snapshot.prices.BTC?.[ex as keyof typeof snapshot.exchanges] ?? '-') + (state.error ? '  ' + state.error : ''));
  }
  console.log('spreads bps', snapshot.spreadsBps);
  for (const p of snapshot.hyperliquid) console.log('hyperliquid', p);
  console.log('HLP vault account value USD', snapshot.account?.accountValueUsd, 'positions', Object.keys(snapshot.account?.positions ?? {}).length);
  console.log('ws ticks', exporter.stream?.updates, 'ws BTC mid', text.match(/hyperliquid_ws_mid_price_usd\{coin="BTC"\} (\S+)/)?.[1]);
  console.log('health', health);

  const missing = REQUIRED.filter((name) => !text.includes('# TYPE ' + name + ' '));
  assert(missing.length === 0, 'missing metrics ' + missing.join(', '));
  assert(metricsRes.headers.get('content-type')?.startsWith('text/plain'), 'metrics content type');
  assert(health.exchangesUp === 10 && health.exchangesTotal === 10, 'expected 10/10 exchanges up, got ' + health.exchangesUp + '/' + health.exchangesTotal);
  assert(snapshot.errors.length === 0, 'errors: ' + snapshot.errors.join(' | '));
  assert(snapshot.hyperliquid.length === config.symbols.length, 'hyperliquid perp rows');
  assert((snapshot.account?.accountValueUsd ?? 0) > 0, 'HLP vault account value');
  assert(health.wsConnected, 'WebSocket tick received');
  console.log('\nSmoke OK: ' + REQUIRED.length + ' metric families, 10/10 exchanges ok, 0 errors, ' + text.split('\n').filter((l) => l && !l.startsWith('#')).length + ' samples');
} finally {
  await exporter.stop();
}
process.exit(0);
