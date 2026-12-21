#!/usr/bin/env node
import { realpathSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadConfig, type ExporterConfig } from './config.js';
import { startExporter } from './server.js';
import { validatePort, validateRange, validateSymbols, validateWatchAddress } from './validation.js';

export { loadConfig, type ExporterConfig } from './config.js';
export { createMetrics, type Metrics } from './metrics.js';
export { startExporter, type Exporter } from './server.js';
export { scrapeAll, type Snapshot, type PerpSnapshot } from './scrape.js';
export { MidPriceStream } from './ws.js';
export {
  median,
  computeBookImbalance,
  summariseCrossExchangeSpread,
  rankHyperliquidFundingExtremes,
  buildSnapshotSummary,
  type OrderBookBias,
  type BookImbalance,
  type CrossExchangeSpreadSummary,
  type FundingExtremesSummary,
  type SnapshotSummary,
} from './analytics.js';
export {
  EXCHANGE_DESCRIPTORS,
  isExchangeId,
  normalizeBase,
  fetchExchangeOrderBook,
  bookToTicker,
  fetchTicker,
  compareTickers,
} from './exchanges.js';
export {
  getPublicClient,
  getHyperliquidClient,
  clearClientCache,
  publicClientCacheSize,
  type PublicClientMap,
} from './clients.js';
export {
  validateSymbol,
  validateSymbols,
  validatePort,
  validateRange,
  validateWatchAddress,
  dedupeExchanges,
} from './validation.js';
export {
  ALL_EXCHANGES,
  type ExchangeId,
  type ExchangeDescriptor,
  type BookLevel,
  type NormalizedOrderBook,
  type ExchangeTicker,
  type CompareTickersResult,
} from './types.js';

const HELP_TEXT = `crypto-prometheus-exporter - Prometheus exporter for 10 crypto exchanges and Hyperliquid perps

Usage:
  crypto-prometheus-exporter [options]

Options:
  --port <n>            HTTP listen port (default: 9464, or PORT env)
  --host <addr>         HTTP bind address (default: 0.0.0.0, or HOST env)
  --symbols <a,b,c>     Comma-separated base symbols (default: BTC,ETH,SOL)
  --interval <ms>       Scrape interval in ms (default: 15000, min: 1000)
  --timeout <ms>        Per-exchange timeout in ms (default: 10000, range: 500-120000)
  --watch-address <0x>  Optional read-only Hyperliquid EVM address to track
  --no-ws               Disable Hyperliquid allMids WebSocket stream
  --testnet             Use Hyperliquid testnet for perp/account/WebSocket metrics
  -v, --version         Print version and exit
  -h, --help            Print this help message and exit
`;

function readVersion(): string {
  const pkgPath = new URL('../package.json', import.meta.url);
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version?: string };
  return pkg.version ?? '0.2.0';
}

export interface ParsedCli {
  action: 'run' | 'help' | 'version';
  config?: ExporterConfig;
}

export function parseCliArgs(argv: readonly string[], env: NodeJS.ProcessEnv = process.env): ParsedCli {
  const overrides: Partial<ExporterConfig> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') return { action: 'help' };
    if (arg === '-v' || arg === '--version') return { action: 'version' };
    if (arg === '--no-ws') {
      overrides.enableWebsocket = false;
      continue;
    }
    if (arg === '--testnet') {
      overrides.testnet = true;
      continue;
    }
    const eq = arg.indexOf('=');
    const flag = eq >= 0 ? arg.slice(0, eq) : arg;
    const nextVal = (): string => {
      if (eq >= 0) return arg.slice(eq + 1);
      const val = argv[i + 1];
      if (val === undefined || val.startsWith('-')) {
        throw new Error(`Missing value for ${flag}`);
      }
      i += 1;
      return val;
    };

    switch (flag) {
      case '--port':
        overrides.port = validatePort(Number(nextVal()));
        break;
      case '--host':
        overrides.host = nextVal().trim() || '0.0.0.0';
        break;
      case '--symbols':
        overrides.symbols = validateSymbols(nextVal().split(','));
        break;
      case '--interval':
        overrides.scrapeIntervalMs = validateRange(Number(nextVal()), 1_000, 3_600_000, 'interval');
        break;
      case '--timeout':
        overrides.timeoutMs = validateRange(Number(nextVal()), 500, 120_000, 'timeout');
        break;
      case '--watch-address':
        overrides.watchAddress = validateWatchAddress(nextVal());
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  const base = loadConfig(env);
  return { action: 'run', config: { ...base, ...overrides } };
}

async function runCli(): Promise<void> {
  let parsed: ParsedCli;
  try {
    parsed = parseCliArgs(process.argv.slice(2));
  } catch (err: unknown) {
    console.error('Error:', err instanceof Error ? err.message : String(err));
    console.error('Run with --help for usage.');
    process.exit(2);
  }

  if (parsed.action === 'help') {
    console.log(HELP_TEXT);
    return;
  }
  if (parsed.action === 'version') {
    console.log(readVersion());
    return;
  }

  const config = parsed.config!;
  const exporter = await startExporter(config);
  console.log('crypto-prometheus-exporter listening on http://' + config.host + ':' + exporter.port + '/metrics');
  console.log('symbols=' + config.symbols.join(',') + ' interval=' + config.scrapeIntervalMs + 'ms ws=' + config.enableWebsocket);

  let stopping = false;
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      console.log('Received ' + signal + ', shutting down');
      exporter.stop().then(() => process.exit(0), () => process.exit(1));
    });
  }
}

function isDirectEntrypoint(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(entry);
  } catch {
    return false;
  }
}

if (isDirectEntrypoint()) {
  void runCli();
}
