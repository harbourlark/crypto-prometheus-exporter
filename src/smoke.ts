import { execFileSync } from 'node:child_process';
import {
  clearClientCache,
  dedupeExchanges,
  getHyperliquidClient,
  getPublicClient,
  loadConfig,
  publicClientCacheSize,
  startExporter,
  validatePort,
  validateSymbol,
  validateSymbols,
  validateWatchAddress,
  type SnapshotSummary,
} from './index.js';

const HLP_VAULT = '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303';
const REQUIRED = [
  'crypto_exchange_price_usd', 'crypto_exchange_median_price_usd', 'crypto_exchange_spread_bps',
  'crypto_exchange_scrape_up', 'crypto_exporter_exchanges_up_total', 'crypto_exchange_scrape_duration_ms',
  'hyperliquid_funding_rate_hourly', 'hyperliquid_funding_apr_percent', 'hyperliquid_open_interest_usd', 'hyperliquid_mark_price_usd',
  'hyperliquid_orderbook_spread_bps', 'hyperliquid_orderbook_bid_depth_usd', 'hyperliquid_orderbook_ask_depth_usd', 'hyperliquid_orderbook_imbalance_ratio',
  'hyperliquid_account_value_usd', 'hyperliquid_position_notional_usd', 'hyperliquid_ws_mid_price_usd', 'hyperliquid_ws_updates_total',
];

function assert(condition: unknown, msg: string): asserts condition {
  if (!condition) throw new Error('Smoke check failed: ' + msg);
}

function assertThrows(fn: () => unknown, label: string): void {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  assert(threw, 'expected throw for ' + label);
}

// 1. Client cache reuse and clear
clearClientCache();
assert(publicClientCacheSize() === 0, 'cache starts empty');
const hl1 = getHyperliquidClient(false);
const hl2 = getPublicClient('hyperliquid');
assert(hl1 === hl2, 'Hyperliquid mainnet client is shared across helpers');
assert(publicClientCacheSize() === 1, 'cache size after Hyperliquid');
const bn1 = getPublicClient('binance');
const bn2 = getPublicClient('binance');
assert(bn1 === bn2, 'Binance client is cached');
clearClientCache();
assert(publicClientCacheSize() === 0, 'cache cleared');

// 2. Validation and deduplication checks
assert(validateSymbol('btc-perp') === 'BTC', 'validateSymbol normalises perp');
assert(validateSymbols(['btc', 'BTCUSDT', 'eth']).join(',') === 'BTC,ETH', 'validateSymbols dedupes');
assert(dedupeExchanges(['hyperliquid', 'binance', 'hyperliquid']).join(',') === 'hyperliquid,binance', 'dedupeExchanges');
assert(validatePort(9464) === 9464, 'validatePort');
assert(validateWatchAddress(HLP_VAULT) === HLP_VAULT, 'validateWatchAddress');
assertThrows(() => validateSymbol('!!!'), 'invalid symbol');
assertThrows(() => validatePort(70000), 'out-of-range port');
assertThrows(() => validateWatchAddress('0x1234'), 'short watch address');
assertThrows(() => dedupeExchanges(['unknown-ex']), 'unknown exchange');

// 3. CLI flags: --help, --version, and exit code 2 on unknown flag
const helpOut = execFileSync(process.execPath, ['dist/index.js', '--help'], { encoding: 'utf8' });
assert(helpOut.includes('--watch-address'), 'CLI --help prints flags');
const verOut = execFileSync(process.execPath, ['dist/index.js', '--version'], { encoding: 'utf8' }).trim();
assert(verOut === '0.2.0', 'CLI --version returns 0.2.0, got ' + verOut);
let badExit = 0;
try {
  execFileSync(process.execPath, ['dist/index.js', '--not-a-flag'], { stdio: 'pipe' });
} catch (err: unknown) {
  badExit = (err as { status?: number }).status ?? 0;
}
assert(badExit === 2, 'CLI unknown flag exits with code 2, got ' + badExit);

// 4. Live zero-key mainnet exporter, HTTP endpoints, 10/10 exchanges, Hyperliquid perps + HLP + WebSocket
const config = { ...loadConfig({ HYPERLIQUID_WATCH_ADDRESS: HLP_VAULT, SCRAPE_INTERVAL_MS: '600000' }), port: 0, host: '127.0.0.1' };
const exporter = await startExporter(config, { defaultMetrics: false });
const base = 'http://127.0.0.1:' + exporter.port;

try {
  const [snap] = await Promise.all([exporter.scrape(), exporter.stream?.nextTick(20_000)]);
  assert(snap, 'scrape returned a snapshot');
  assert(publicClientCacheSize() === 10, 'expected 10 cached public clients after scrape, got ' + publicClientCacheSize());

  const health = (await (await fetch(base + '/health')).json()) as { exchangesUp: number; exchangesTotal: number; wsConnected: boolean };
  const exchangesRes = (await (await fetch(base + '/api/exchanges')).json()) as { count: number };
  const snapshot = (await (await fetch(base + '/api/snapshot')).json()) as typeof snap;
  const summaryRes = await fetch(base + '/api/summary');
  const summary = (await summaryRes.json()) as SnapshotSummary;
  const metricsRes = await fetch(base + '/metrics');
  const text = await metricsRes.text();
  const notFoundRes = await fetch(base + '/unknown');
  const methodNotAllowedRes = await fetch(base + '/health', { method: 'POST' });
  const optionsRes = await fetch(base + '/api/exchanges', { method: 'OPTIONS' });

  for (const [ex, state] of Object.entries(snapshot.exchanges)) {
    console.log((state.up ? 'ok   ' : 'FAIL ') + ex.padEnd(12) + String(state.durationMs).padStart(5) + 'ms  BTC=' + (snapshot.prices.BTC?.[ex as keyof typeof snapshot.exchanges] ?? '-') + (state.error ? '  ' + state.error : ''));
  }
  console.log('spreads bps', snapshot.spreadsBps);
  console.log('median prices', snapshot.medianPrices);
  for (const p of snapshot.hyperliquid) console.log('hyperliquid', p);
  console.log('HLP vault account value USD', snapshot.account?.accountValueUsd, 'positions', Object.keys(snapshot.account?.positions ?? {}).length);
  console.log('ws ticks', exporter.stream?.updates, 'ws BTC mid', text.match(/hyperliquid_ws_mid_price_usd\{coin="BTC"\} (\S+)/)?.[1]);
  console.log('health', health);
  console.log('summary availability', summary.health.availabilityPct + '%', 'symbols', summary.symbols.length);

  const missing = REQUIRED.filter((name) => !text.includes('# TYPE ' + name + ' '));
  assert(missing.length === 0, 'missing metrics ' + missing.join(', '));
  assert(metricsRes.headers.get('content-type')?.startsWith('text/plain'), 'metrics content type');
  assert(exchangesRes.count === 10, 'expected 10 exchange descriptors');
  assert(summaryRes.status === 200, 'expected 200 on /api/summary');
  assert(summary.health.exchangesUp === 10 && summary.health.availabilityPct === 100, 'expected 100% availability in /api/summary');
  assert(summary.symbols.length === config.symbols.length, 'expected summary for every symbol');
  assert(summary.funding.count === config.symbols.length, 'expected funding summary for every Hyperliquid symbol');
  assert(notFoundRes.status === 404, 'expected 404 on unknown route');
  assert(methodNotAllowedRes.status === 405, 'expected 405 on POST /health');
  assert(optionsRes.status === 204, 'expected 204 on OPTIONS /api/exchanges');
  assert(health.exchangesUp === 10 && health.exchangesTotal === 10, 'expected 10/10 exchanges up, got ' + health.exchangesUp + '/' + health.exchangesTotal);
  assert(snapshot.errors.length === 0, 'errors: ' + snapshot.errors.join(' | '));
  assert(snapshot.hyperliquid.length === config.symbols.length, 'hyperliquid perp rows');
  assert((snapshot.account?.accountValueUsd ?? 0) > 0, 'HLP vault account value');
  assert(health.wsConnected, 'WebSocket tick received');
  console.log('\nSmoke OK: cache + validation + CLI + HTTP + /api/summary + ' + REQUIRED.length + ' metric families, 10/10 exchanges ok, 0 errors, ' + text.split('\n').filter((l) => l && !l.startsWith('#')).length + ' samples');
} finally {
  await exporter.stop();
}
process.exit(0);
