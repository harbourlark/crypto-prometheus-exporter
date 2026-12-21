import type { RestClient } from '@siebly/hyperliquid-api';
import { computeBookImbalance, summariseCrossExchangeSpread } from './analytics.js';
import { getHyperliquidClient } from './clients.js';
import { fetchTicker } from './exchanges.js';
import { ALL_EXCHANGES, type ExchangeId } from './types.js';
import type { ExporterConfig } from './config.js';
import type { Metrics } from './metrics.js';

const BOOK_LEVELS = 5;

export interface PerpSnapshot {
  coin: string;
  markPrice: number;
  fundingRateHourly: number;
  fundingAprPercent: number;
  openInterestUsd: number;
  bookSpreadBps: number | null;
  bidDepthUsd: number | null;
  askDepthUsd: number | null;
  bookImbalance: number | null;
}

export interface Snapshot {
  timestamp: string;
  durationMs: number;
  prices: Record<string, Partial<Record<ExchangeId, number>>>;
  medianPrices: Record<string, number>;
  spreadsBps: Record<string, number>;
  exchanges: Record<ExchangeId, { up: boolean; durationMs: number; error?: string }>;
  hyperliquid: PerpSnapshot[];
  account: { address: string; accountValueUsd: number; positions: Record<string, number> } | null;
  errors: string[];
}

const round = (value: number, dp = 2) => Math.round(value * 10 ** dp) / 10 ** dp;
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function scrapeExchange(exchange: ExchangeId, config: ExporterConfig, metrics: Metrics, snap: Snapshot) {
  const started = performance.now();
  const results = await Promise.allSettled(config.symbols.map((s) => fetchTicker(exchange, s, config.timeoutMs)));
  const failures: string[] = [];
  results.forEach((result, i) => {
    const symbol = config.symbols[i];
    if (result.status === 'fulfilled') {
      const marketType = exchange === 'hyperliquid' ? 'perp' : 'spot';
      metrics.price.set({ exchange, symbol, market_type: marketType }, result.value.midPrice);
      (snap.prices[symbol] ??= {})[exchange] = result.value.midPrice;
    } else {
      failures.push(symbol + ': ' + message(result.reason));
    }
  });
  const durationMs = Math.round(performance.now() - started);
  const up = failures.length === 0;
  metrics.up.set({ exchange }, up ? 1 : 0);
  metrics.duration.set({ exchange }, durationMs);
  snap.exchanges[exchange] = up ? { up, durationMs } : { up, durationMs, error: failures.join('; ') };
  for (const f of failures) snap.errors.push(exchange + ' ' + f);
}

async function scrapeHyperliquid(client: RestClient, config: ExporterConfig, metrics: Metrics, snap: Snapshot) {
  const [meta, contexts] = await client.getPerpAssetContexts();
  const wanted = new Set(config.symbols);
  const books = await Promise.allSettled(config.symbols.map((coin) => client.getOrderBook({ coin })));

  meta.universe.forEach((asset, i) => {
    const ctx = contexts[i];
    if (!ctx || !wanted.has(asset.name)) return;
    const coin = asset.name;
    const markPrice = Number(ctx.markPx);
    const fundingRateHourly = Number(ctx.funding);
    const fundingAprPercent = round(fundingRateHourly * 24 * 365 * 100, 4);
    const openInterestUsd = round(Number(ctx.openInterest) * markPrice);
    metrics.markPrice.set({ coin }, markPrice);
    metrics.funding.set({ coin }, fundingRateHourly);
    metrics.fundingApr.set({ coin }, fundingAprPercent);
    metrics.openInterest.set({ coin }, openInterestUsd);

    const row: PerpSnapshot = {
      coin,
      markPrice,
      fundingRateHourly,
      fundingAprPercent,
      openInterestUsd,
      bookSpreadBps: null,
      bidDepthUsd: null,
      askDepthUsd: null,
      bookImbalance: null,
    };
    const book = books[config.symbols.indexOf(coin)];
    if (book?.status === 'fulfilled' && book.value?.levels) {
      const [bids, asks] = book.value.levels;
      const depth = (levels: typeof bids) => round(levels.slice(0, BOOK_LEVELS).reduce((sum, l) => sum + Number(l.px) * Number(l.sz), 0));
      const bestBid = Number(bids[0]?.px);
      const bestAsk = Number(asks[0]?.px);
      if (bestBid > 0 && bestAsk > 0) {
        row.bookSpreadBps = round(((bestAsk - bestBid) / ((bestAsk + bestBid) / 2)) * 10_000, 4);
        metrics.bookSpread.set({ coin }, row.bookSpreadBps);
      }
      row.bidDepthUsd = depth(bids);
      row.askDepthUsd = depth(asks);
      const { imbalance } = computeBookImbalance(row.bidDepthUsd, row.askDepthUsd);
      row.bookImbalance = imbalance;
      metrics.bidDepth.set({ coin, levels: String(BOOK_LEVELS) }, row.bidDepthUsd);
      metrics.askDepth.set({ coin, levels: String(BOOK_LEVELS) }, row.askDepthUsd);
      metrics.bookImbalance.set({ coin, levels: String(BOOK_LEVELS) }, imbalance);
    } else if (book?.status === 'rejected') {
      snap.errors.push('hyperliquid l2 ' + coin + ': ' + message(book.reason));
    }
    snap.hyperliquid.push(row);
  });
}

async function scrapeAccount(client: RestClient, address: string, metrics: Metrics, snap: Snapshot) {
  const summary = await client.getPerpAccountSummary({ user: address });
  const accountValueUsd = Number(summary.marginSummary.accountValue);
  metrics.accountValue.set({ address }, accountValueUsd);
  const positions: Record<string, number> = {};
  for (const { position } of summary.assetPositions) {
    const notional = Number(position.positionValue);
    positions[position.coin] = notional;
    metrics.positionNotional.set({ address, coin: position.coin }, notional);
  }
  snap.account = { address, accountValueUsd, positions };
}

export async function scrapeAll(config: ExporterConfig, metrics: Metrics): Promise<Snapshot> {
  const started = performance.now();
  const snap: Snapshot = {
    timestamp: new Date().toISOString(),
    durationMs: 0,
    prices: {},
    medianPrices: {},
    spreadsBps: {},
    exchanges: {} as Snapshot['exchanges'],
    hyperliquid: [],
    account: null,
    errors: [],
  };
  const client = getHyperliquidClient(config.testnet);

  metrics.price.reset();
  metrics.medianPrice.reset();
  metrics.spread.reset();
  metrics.positionNotional.reset();

  const tasks: Promise<void>[] = ALL_EXCHANGES.map((ex) => scrapeExchange(ex, config, metrics, snap));
  tasks.push(scrapeHyperliquid(client, config, metrics, snap).catch((err) => { snap.errors.push('hyperliquid perps: ' + message(err)); }));
  if (config.watchAddress) {
    const address = config.watchAddress;
    tasks.push(scrapeAccount(client, address, metrics, snap).catch((err) => { snap.errors.push('hyperliquid account: ' + message(err)); }));
  }
  await Promise.all(tasks);

  let upCount = 0;
  for (const state of Object.values(snap.exchanges)) {
    if (state.up) upCount += 1;
  }
  metrics.exchangesUpTotal.set(upCount);

  for (const [symbol, byExchange] of Object.entries(snap.prices)) {
    const summary = summariseCrossExchangeSpread(symbol, byExchange);
    if (!summary) continue;
    snap.medianPrices[symbol] = summary.medianPrice;
    snap.spreadsBps[symbol] = summary.spreadBps;
    metrics.medianPrice.set({ symbol }, summary.medianPrice);
    metrics.spread.set({ symbol }, summary.spreadBps);
  }

  snap.durationMs = Math.round(performance.now() - started);
  metrics.lastScrape.set(Date.now() / 1000);
  return snap;
}
