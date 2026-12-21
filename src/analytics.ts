import type { ExchangeId } from './types.js';
import type { PerpSnapshot, Snapshot } from './scrape.js';

export type OrderBookBias = 'bid' | 'ask' | 'balanced';

export interface BookImbalance {
  bidDepthUsd: number;
  askDepthUsd: number;
  totalDepthUsd: number;
  /** (bidDepthUsd - askDepthUsd) / (bidDepthUsd + askDepthUsd), in [-1, 1]. */
  imbalance: number;
  /** bidDepthUsd / totalDepthUsd, in [0, 1] (0.5 when both sides are zero). */
  bidShare: number;
  bias: OrderBookBias;
}

export interface CrossExchangeSpreadSummary {
  symbol: string;
  venueCount: number;
  minExchange: ExchangeId;
  minPrice: number;
  maxExchange: ExchangeId;
  maxPrice: number;
  medianPrice: number;
  spreadUsd: number;
  spreadBps: number;
}

export interface FundingExtremesSummary {
  count: number;
  meanAprPercent: number | null;
  topPositive: PerpSnapshot[];
  topNegative: PerpSnapshot[];
  topByAbsApr: PerpSnapshot[];
}

export interface SnapshotSummary {
  timestamp: string;
  durationMs: number;
  health: {
    exchangesUp: number;
    exchangesTotal: number;
    availabilityPct: number;
  };
  symbols: CrossExchangeSpreadSummary[];
  funding: FundingExtremesSummary;
}

const round = (value: number, dp = 4): number => Math.round(value * 10 ** dp) / 10 ** dp;

export function median(values: readonly number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
}

export function computeBookImbalance(bidDepthUsd: number, askDepthUsd: number): BookImbalance {
  const bid = Number.isFinite(bidDepthUsd) && bidDepthUsd > 0 ? bidDepthUsd : 0;
  const ask = Number.isFinite(askDepthUsd) && askDepthUsd > 0 ? askDepthUsd : 0;
  const totalDepthUsd = round(bid + ask, 2);
  if (totalDepthUsd === 0) {
    return {
      bidDepthUsd: 0,
      askDepthUsd: 0,
      totalDepthUsd: 0,
      imbalance: 0,
      bidShare: 0.5,
      bias: 'balanced',
    };
  }
  const imbalance = round((bid - ask) / totalDepthUsd, 4);
  const bidShare = round(bid / totalDepthUsd, 4);
  const bias: OrderBookBias = imbalance > 0.05 ? 'bid' : imbalance < -0.05 ? 'ask' : 'balanced';
  return {
    bidDepthUsd: round(bid, 2),
    askDepthUsd: round(ask, 2),
    totalDepthUsd,
    imbalance,
    bidShare,
    bias,
  };
}

export function summariseCrossExchangeSpread(
  symbol: string,
  prices: Partial<Record<ExchangeId, number>>,
): CrossExchangeSpreadSummary | null {
  const entries = (Object.entries(prices) as Array<[ExchangeId, number | undefined]>)
    .filter((entry): entry is [ExchangeId, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0)
    .sort((a, b) => a[1] - b[1]);

  if (entries.length < 2) return null;

  const [minExchange, minPrice] = entries[0];
  const [maxExchange, maxPrice] = entries[entries.length - 1];
  const med = median(entries.map(([, p]) => p)) ?? minPrice;
  const spreadUsd = round(maxPrice - minPrice, 6);
  const spreadBps = round(((maxPrice - minPrice) / minPrice) * 10_000, 2);

  return {
    symbol: symbol.trim().toUpperCase(),
    venueCount: entries.length,
    minExchange,
    minPrice,
    maxExchange,
    maxPrice,
    medianPrice: round(med, 6),
    spreadUsd,
    spreadBps,
  };
}

export function rankHyperliquidFundingExtremes(
  rows: readonly PerpSnapshot[],
  limit = 5,
): FundingExtremesSummary {
  const cap = Math.max(1, Math.floor(limit));
  const valid = rows.filter((r) => Number.isFinite(r.fundingAprPercent));
  if (valid.length === 0) {
    return {
      count: 0,
      meanAprPercent: null,
      topPositive: [],
      topNegative: [],
      topByAbsApr: [],
    };
  }

  const meanAprPercent = round(
    valid.reduce((sum, r) => sum + r.fundingAprPercent, 0) / valid.length,
    4,
  );
  const topPositive = [...valid]
    .filter((r) => r.fundingAprPercent > 0)
    .sort((a, b) => b.fundingAprPercent - a.fundingAprPercent)
    .slice(0, cap);
  const topNegative = [...valid]
    .filter((r) => r.fundingAprPercent < 0)
    .sort((a, b) => a.fundingAprPercent - b.fundingAprPercent)
    .slice(0, cap);
  const topByAbsApr = [...valid]
    .sort((a, b) => Math.abs(b.fundingAprPercent) - Math.abs(a.fundingAprPercent))
    .slice(0, cap);

  return {
    count: valid.length,
    meanAprPercent,
    topPositive,
    topNegative,
    topByAbsApr,
  };
}

export function buildSnapshotSummary(snapshot: Snapshot): SnapshotSummary {
  const exchangeStates = Object.values(snapshot.exchanges);
  const exchangesTotal = exchangeStates.length;
  const exchangesUp = exchangeStates.filter((s) => s.up).length;
  const availabilityPct = exchangesTotal > 0 ? round((exchangesUp / exchangesTotal) * 100, 2) : 0;

  const symbols: CrossExchangeSpreadSummary[] = [];
  for (const [symbol, byExchange] of Object.entries(snapshot.prices)) {
    const summary = summariseCrossExchangeSpread(symbol, byExchange);
    if (summary) symbols.push(summary);
  }
  symbols.sort((a, b) => b.spreadBps - a.spreadBps);

  return {
    timestamp: snapshot.timestamp,
    durationMs: snapshot.durationMs,
    health: {
      exchangesUp,
      exchangesTotal,
      availabilityPct,
    },
    symbols,
    funding: rankHyperliquidFundingExtremes(snapshot.hyperliquid),
  };
}
