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
  const items = value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  return items.length > 0 ? items : fallback;
}

function int(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return value !== undefined && Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ExporterConfig {
  const address = env.HYPERLIQUID_WATCH_ADDRESS?.trim();
  return {
    port: int(env.PORT, 9464),
    host: env.HOST ?? '0.0.0.0',
    symbols: list(env.SYMBOLS, ['BTC', 'ETH', 'SOL']),
    scrapeIntervalMs: Math.max(1000, int(env.SCRAPE_INTERVAL_MS, 15_000)),
    timeoutMs: int(env.EXCHANGE_TIMEOUT_MS, 10_000),
    watchAddress: address && /^0x[a-fA-F0-9]{40}$/.test(address) ? address : null,
    enableWebsocket: env.HYPERLIQUID_WS !== 'false',
    testnet: env.HYPERLIQUID_TESTNET === 'true',
  };
}
