import { WebsocketClient, type WebsocketMessageEvent } from '@siebly/hyperliquid-api';
import type { Metrics } from './metrics.js';

/** Streams Hyperliquid allMids over WebSocket into Prometheus gauges. */
export class MidPriceStream {
  private client: WebsocketClient | null = null;
  connected = false;
  updates = 0;
  lastUpdateAt: string | null = null;
  private waiters: Array<() => void> = [];

  constructor(
    private readonly metrics: Metrics,
    private readonly coins: readonly string[],
    private readonly testnet = false,
  ) {}

  async start(): Promise<void> {
    const client = new WebsocketClient({ testnet: this.testnet });
    this.client = client;
    client.on('message', (event: WebsocketMessageEvent) => {
      if (event.channel !== 'allMids') return;
      this.connected = true;
      this.updates += 1;
      this.lastUpdateAt = new Date().toISOString();
      this.metrics.wsUpdates.inc();
      for (const coin of this.coins) {
        const mid = Number(event.data.mids[coin]);
        if (Number.isFinite(mid) && mid > 0) this.metrics.wsMid.set({ coin }, mid);
      }
      for (const resolve of this.waiters.splice(0)) resolve();
    });
    client.on('exception', (err: unknown) => {
      console.error('[ws] exception', err instanceof Error ? err.message : err);
    });
    await client.subscribe({ type: 'allMids' });
  }

  /** Resolves on the next allMids tick, or rejects after the timeout. */
  nextTick(timeoutMs = 15_000): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No allMids tick within ' + timeoutMs + 'ms')), timeoutMs);
      this.waiters.push(() => { clearTimeout(timer); resolve(); });
    });
  }

  stop(): void {
    this.client?.closeAll();
    this.client = null;
    this.connected = false;
  }
}
