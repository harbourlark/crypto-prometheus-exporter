import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { buildSnapshotSummary } from './analytics.js';
import type { ExporterConfig } from './config.js';
import { EXCHANGE_DESCRIPTORS } from './exchanges.js';
import { createMetrics, type Metrics } from './metrics.js';
import { scrapeAll, type Snapshot } from './scrape.js';
import { MidPriceStream } from './ws.js';

export interface Exporter {
  readonly metrics: Metrics;
  readonly stream: MidPriceStream | null;
  readonly port: number;
  scrape(): Promise<Snapshot | null>;
  latest(): Snapshot | null;
  stop(): Promise<void>;
}

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

export async function startExporter(config: ExporterConfig, options: { defaultMetrics?: boolean } = {}): Promise<Exporter> {
  const metrics = createMetrics(options.defaultMetrics ?? true);
  const stream = config.enableWebsocket ? new MidPriceStream(metrics, config.symbols, config.testnet) : null;
  let latest: Snapshot | null = null;
  let running: Promise<Snapshot | null> | null = null;

  const scrape = (): Promise<Snapshot | null> => {
    // Non-overlapping guard: callers share the in-flight scrape.
    running ??= scrapeAll(config, metrics)
      .then((snap) => (latest = snap))
      .catch((err: unknown) => {
        console.error('[scrape] failed', err instanceof Error ? err.message : err);
        return latest;
      })
      .finally(() => { running = null; });
    return running;
  };

  const server: Server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json', ...CORS_HEADERS });
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify(body, null, 2));
    };

    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return json(405, { error: 'Method not allowed' });
    }

    if (path === '/metrics') {
      metrics.registry.metrics().then(
        (body) => {
          res.writeHead(200, { 'content-type': metrics.registry.contentType });
          res.end(req.method === 'HEAD' ? undefined : body);
        },
        (err: unknown) => json(500, { error: String(err) }),
      );
      return;
    }
    if (path === '/health') {
      const states = latest ? Object.values(latest.exchanges) : [];
      return json(200, {
        status: latest ? 'ok' : 'starting',
        lastScrape: latest?.timestamp ?? null,
        exchangesUp: states.filter((s) => s.up).length,
        exchangesTotal: states.length,
        wsConnected: stream?.connected ?? false,
        wsUpdates: stream?.updates ?? 0,
      });
    }
    if (path === '/api/exchanges') {
      return json(200, { count: EXCHANGE_DESCRIPTORS.length, exchanges: EXCHANGE_DESCRIPTORS });
    }
    if (path === '/api/snapshot') return json(latest ? 200 : 503, latest ?? { error: 'No scrape yet' });
    if (path === '/api/summary') {
      return json(latest ? 200 : 503, latest ? buildSnapshotSummary(latest) : { error: 'No scrape yet' });
    }
    json(404, { error: 'Not found', routes: ['/metrics', '/health', '/api/exchanges', '/api/snapshot', '/api/summary'] });
  });

  await new Promise<void>((resolve) => server.listen(config.port, config.host, resolve));
  const port = (server.address() as AddressInfo).port;
  if (stream) await stream.start();

  const timer = setInterval(() => void scrape(), config.scrapeIntervalMs);
  void scrape();

  return {
    metrics, stream, port, scrape,
    latest: () => latest,
    async stop() {
      clearInterval(timer);
      stream?.stop();
      await running;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
