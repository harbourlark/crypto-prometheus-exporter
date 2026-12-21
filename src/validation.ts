import { ALL_EXCHANGES, type ExchangeId } from './types.js';

const SYMBOL_RE = /^[A-Z0-9]{1,20}$/;
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

/** Normalises and validates a single base asset symbol (for example BTC, ETH, SOL). */
export function validateSymbol(raw: string): string {
  const base = raw
    .trim()
    .toUpperCase()
    .replace(/[-/_]?(USDT|USDC|USD|PERP)$/, '');
  if (!base || !SYMBOL_RE.test(base)) {
    throw new Error(`Invalid symbol "${raw}": expected 1 to 20 alphanumeric characters`);
  }
  return base;
}

/** Normalises, validates, and deduplicates a list of base symbols. */
export function validateSymbols(rawList: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rawList) {
    const sym = validateSymbol(raw);
    if (!seen.has(sym)) {
      seen.add(sym);
      out.push(sym);
    }
  }
  if (out.length === 0) {
    throw new Error('At least one valid symbol is required');
  }
  return out;
}

/** Validates a TCP port number (0 for ephemeral, or 1 to 65535). */
export function validatePort(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 65535) {
    throw new Error(`Invalid port "${value}": expected an integer between 0 and 65535`);
  }
  return value;
}

/** Validates an integer within an inclusive range. */
export function validateRange(value: number, min: number, max: number, label: string): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${label} "${value}": expected an integer between ${min} and ${max}`);
  }
  return value;
}

/** Validates an optional 42-character EVM address for read-only Hyperliquid tracking. */
export function validateWatchAddress(raw: string | undefined | null): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!ADDRESS_RE.test(trimmed)) {
    throw new Error(`Invalid Hyperliquid watch address "${raw}": expected 0x followed by 40 hex characters`);
  }
  return trimmed;
}

/** Validates and deduplicates an exchange list while preserving order. */
export function dedupeExchanges(list: readonly string[]): ExchangeId[] {
  const allowed = new Set<string>(ALL_EXCHANGES);
  const seen = new Set<ExchangeId>();
  const out: ExchangeId[] = [];
  for (const raw of list) {
    const id = raw.trim().toLowerCase();
    if (!allowed.has(id)) {
      throw new Error(`Unknown exchange "${raw}". Supported: ${ALL_EXCHANGES.join(', ')}`);
    }
    const typed = id as ExchangeId;
    if (!seen.has(typed)) {
      seen.add(typed);
      out.push(typed);
    }
  }
  if (out.length === 0) {
    throw new Error('At least one exchange is required');
  }
  return out;
}
