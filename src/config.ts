import { validatePort, validateRange, validateSymbols, validateWatchAddress } from './validation.js';

export interface ExporterConfig {
  port: number;
  host: string;
  symbols: string[];
  scrapeIntervalMs: number;
  timeoutMs: number;
  watchAddress: string | null;
  enableWebsocket: boolean;
  testnet: boolean;
}

function list(value: string | undefined, fallback: string[]): string[] {
  if (!value) return fallback;
  const items = value.split(',').map((s) => s.trim()).filter(Boolean);
  return items.length > 0 ? validateSymbols(items) : fallback;
}

function int(value: string | undefined, fallback: number, min: number, max: number, label: string): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  return validateRange(parsed, min, max, label);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ExporterConfig {
  const rawAddress = env.HYPERLIQUID_WATCH_ADDRESS?.trim();
  let watchAddress: string | null = null;
  if (rawAddress) {
    try {
      watchAddress = validateWatchAddress(rawAddress);
    } catch {
      watchAddress = null;
    }
  }
  return {
    port: validatePort(env.PORT !== undefined && env.PORT.trim() !== '' ? Number(env.PORT) : 9464),
    host: env.HOST?.trim() || '0.0.0.0',
    symbols: list(env.SYMBOLS, ['BTC', 'ETH', 'SOL']),
    scrapeIntervalMs: int(env.SCRAPE_INTERVAL_MS, 15_000, 1_000, 3_600_000, 'SCRAPE_INTERVAL_MS'),
    timeoutMs: int(env.EXCHANGE_TIMEOUT_MS, 10_000, 500, 120_000, 'EXCHANGE_TIMEOUT_MS'),
    watchAddress,
    enableWebsocket: env.HYPERLIQUID_WS !== 'false',
    testnet: env.HYPERLIQUID_TESTNET === 'true',
  };
}
