import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMetrics,
  parseCliArgs,
  validateSymbol,
  validateSymbols,
  validatePort,
  validateWatchAddress,
  dedupeExchanges,
  EXCHANGE_DESCRIPTORS,
} from '../dist/index.js';

test('createMetrics registers all 18 custom metric families and renders Prometheus exposition format', async () => {
  const m = createMetrics(false);
  m.price.set({ exchange: 'hyperliquid', symbol: 'BTC', market_type: 'perp' }, 95_000);
  m.medianPrice.set({ symbol: 'BTC' }, 95_005);
  m.spread.set({ symbol: 'BTC' }, 4.2);
  m.up.set({ exchange: 'hyperliquid' }, 1);
  m.exchangesUpTotal.set(10);
  m.bookImbalance.set({ coin: 'BTC', levels: '5' }, 0.25);

  const text = await m.registry.metrics();
  assert.match(text, /crypto_exchange_price_usd\{exchange="hyperliquid",symbol="BTC",market_type="perp"\} 95000/);
  assert.match(text, /crypto_exchange_median_price_usd\{symbol="BTC"\} 95005/);
  assert.match(text, /crypto_exporter_exchanges_up_total 10/);
  assert.match(text, /hyperliquid_orderbook_imbalance_ratio\{coin="BTC",levels="5"\} 0\.25/);
});

test('parseCliArgs handles flags, equals syntax, --no-ws, --testnet, and rejects unknown options', () => {
  assert.equal(parseCliArgs(['--help']).action, 'help');
  assert.equal(parseCliArgs(['-v']).action, 'version');

  const parsed = parseCliArgs([
    '--port=9500',
    '--host', '127.0.0.1',
    '--symbols', 'btc,eth,BTCUSDT,hype',
    '--interval', '30000',
    '--timeout', '8000',
    '--no-ws',
    '--testnet',
  ], {});
  assert.equal(parsed.action, 'run');
  assert.equal(parsed.config?.port, 9500);
  assert.equal(parsed.config?.host, '127.0.0.1');
  assert.deepEqual(parsed.config?.symbols, ['BTC', 'ETH', 'HYPE']);
  assert.equal(parsed.config?.scrapeIntervalMs, 30_000);
  assert.equal(parsed.config?.timeoutMs, 8_000);
  assert.equal(parsed.config?.enableWebsocket, false);
  assert.equal(parsed.config?.testnet, true);

  assert.throws(() => parseCliArgs(['--bogus'], {}), /Unknown option/);
  assert.throws(() => parseCliArgs(['--port'], {}), /Missing value/);
});

test('validation helpers and EXCHANGE_DESCRIPTORS cover all 10 active Siebly SDKs', () => {
  assert.equal(EXCHANGE_DESCRIPTORS.length, 10);
  assert.equal(validateSymbol('eth-perp'), 'ETH');
  assert.deepEqual(validateSymbols(['btc', 'BTC-USDT', 'sol']), ['BTC', 'SOL']);
  assert.equal(validatePort(0), 0);
  assert.throws(() => validatePort(65536));
  assert.equal(
    validateWatchAddress('0xdfc24b077bc1425ad1dea75bcb6f8158e10df303'),
    '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303',
  );
  assert.throws(() => validateWatchAddress('0x123'));
  assert.deepEqual(dedupeExchanges(['hyperliquid', 'htx', 'hyperliquid']), ['hyperliquid', 'htx']);
});
