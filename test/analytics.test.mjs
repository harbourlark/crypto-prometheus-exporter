import test from 'node:test';
import assert from 'node:assert/strict';
import {
  median,
  computeBookImbalance,
  summariseCrossExchangeSpread,
  rankHyperliquidFundingExtremes,
  buildSnapshotSummary,
} from '../dist/analytics.js';

test('median handles odd, even, empty, and non-finite inputs', () => {
  assert.equal(median([]), null);
  assert.equal(median([Number.NaN, Number.POSITIVE_INFINITY]), null);
  assert.equal(median([100, 102, 101]), 101);
  assert.equal(median([100, 104, 102, 106]), 103);
});

test('computeBookImbalance returns bid, ask, and balanced biases accurately', () => {
  const bidHeavy = computeBookImbalance(75_000, 25_000);
  assert.equal(bidHeavy.totalDepthUsd, 100_000);
  assert.equal(bidHeavy.imbalance, 0.5);
  assert.equal(bidHeavy.bidShare, 0.75);
  assert.equal(bidHeavy.bias, 'bid');

  const askHeavy = computeBookImbalance(20_000, 80_000);
  assert.equal(askHeavy.imbalance, -0.6);
  assert.equal(askHeavy.bias, 'ask');

  const balanced = computeBookImbalance(51_000, 49_000);
  assert.equal(balanced.bias, 'balanced');

  const empty = computeBookImbalance(0, 0);
  assert.equal(empty.imbalance, 0);
  assert.equal(empty.bidShare, 0.5);
  assert.equal(empty.bias, 'balanced');
});

test('summariseCrossExchangeSpread computes min, max, median, and spread bps', () => {
  const summary = summariseCrossExchangeSpread('btc', {
    hyperliquid: 100_000,
    binance: 100_050,
    coinbase: 100_100,
    kraken: 0,
  });
  assert.ok(summary);
  assert.equal(summary.symbol, 'BTC');
  assert.equal(summary.venueCount, 3);
  assert.equal(summary.minExchange, 'hyperliquid');
  assert.equal(summary.maxExchange, 'coinbase');
  assert.equal(summary.medianPrice, 100_050);
  assert.equal(summary.spreadUsd, 100);
  assert.equal(summary.spreadBps, 10);

  assert.equal(summariseCrossExchangeSpread('ETH', { hyperliquid: 3500 }), null);
});

test('rankHyperliquidFundingExtremes separates positive, negative, and absolute APR leaders', () => {
  const rows = [
    { coin: 'BTC', markPrice: 100_000, fundingRateHourly: 0.0000125, fundingAprPercent: 10.95, openInterestUsd: 1e9, bookSpreadBps: 0.2, bidDepthUsd: 500_000, askDepthUsd: 450_000, bookImbalance: 0.0526 },
    { coin: 'HYPE', markPrice: 25, fundingRateHourly: 0.0001, fundingAprPercent: 87.6, openInterestUsd: 2e8, bookSpreadBps: 1.5, bidDepthUsd: 100_000, askDepthUsd: 80_000, bookImbalance: 0.1111 },
    { coin: 'SOL', markPrice: 200, fundingRateHourly: -0.00005, fundingAprPercent: -43.8, openInterestUsd: 3e8, bookSpreadBps: 0.8, bidDepthUsd: 120_000, askDepthUsd: 180_000, bookImbalance: -0.2 },
  ];
  const ranked = rankHyperliquidFundingExtremes(rows, 2);
  assert.equal(ranked.count, 3);
  assert.equal(ranked.topPositive[0].coin, 'HYPE');
  assert.equal(ranked.topNegative[0].coin, 'SOL');
  assert.equal(ranked.topByAbsApr[0].coin, 'HYPE');
  assert.equal(ranked.topByAbsApr[1].coin, 'SOL');
});

test('buildSnapshotSummary calculates availability and sorts symbols by spreadBps descending', () => {
  const summary = buildSnapshotSummary({
    timestamp: '2026-12-21T21:00:00.000Z',
    durationMs: 420,
    prices: {
      BTC: { hyperliquid: 100_000, binance: 100_010 },
      SOL: { hyperliquid: 200, coinbase: 200.5 },
    },
    medianPrices: { BTC: 100_005, SOL: 200.25 },
    spreadsBps: { BTC: 1, SOL: 25 },
    exchanges: {
      hyperliquid: { up: true, durationMs: 120 },
      binance: { up: true, durationMs: 90 },
      bybit: { up: true, durationMs: 110 },
      okx: { up: true, durationMs: 100 },
      bitget: { up: true, durationMs: 130 },
      kucoin: { up: true, durationMs: 150 },
      gateio: { up: true, durationMs: 140 },
      coinbase: { up: true, durationMs: 160 },
      kraken: { up: true, durationMs: 170 },
      htx: { up: false, durationMs: 5000, error: 'timeout' },
    },
    hyperliquid: [],
    account: null,
    errors: ['htx BTC: timeout'],
  });
  assert.equal(summary.health.exchangesUp, 9);
  assert.equal(summary.health.exchangesTotal, 10);
  assert.equal(summary.health.availabilityPct, 90);
  assert.equal(summary.symbols[0].symbol, 'SOL');
  assert.equal(summary.symbols[1].symbol, 'BTC');
});
