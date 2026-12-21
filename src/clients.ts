import { RestClient as HyperliquidClient } from '@siebly/hyperliquid-api';
import { MainClient as BinanceClient } from 'binance';
import { RestClientV5 as BybitClient } from 'bybit-api';
import { RestClient as OkxClient } from 'okx-api';
import { RestClientV2 as BitgetClient } from 'bitget-api';
import { SpotClient as KucoinSpotClient } from 'kucoin-api';
import { RestClient as GateClient } from 'gateio-api';
import { CBAdvancedTradeClient } from 'coinbase-api';
import { SpotClient as KrakenSpotClient } from '@siebly/kraken-api';
import { SpotClient as HtxSpotClient } from '@siebly/htx-api';
import type { ExchangeId } from './types.js';

export interface PublicClientMap {
  hyperliquid: HyperliquidClient;
  binance: BinanceClient;
  bybit: BybitClient;
  okx: OkxClient;
  bitget: BitgetClient;
  kucoin: KucoinSpotClient;
  gateio: GateClient;
  coinbase: CBAdvancedTradeClient;
  kraken: KrakenSpotClient;
  htx: HtxSpotClient;
}

const publicClients = new Map<ExchangeId, PublicClientMap[ExchangeId]>();
const hyperliquidClients = new Map<boolean, HyperliquidClient>();

function createPublicClient<E extends ExchangeId>(exchange: E): PublicClientMap[E] {
  switch (exchange) {
    case 'hyperliquid':
      return new HyperliquidClient() as PublicClientMap[E];
    case 'binance':
      return new BinanceClient() as PublicClientMap[E];
    case 'bybit':
      return new BybitClient() as PublicClientMap[E];
    case 'okx':
      return new OkxClient() as PublicClientMap[E];
    case 'bitget':
      return new BitgetClient() as PublicClientMap[E];
    case 'kucoin':
      return new KucoinSpotClient() as PublicClientMap[E];
    case 'gateio':
      return new GateClient() as PublicClientMap[E];
    case 'coinbase':
      return new CBAdvancedTradeClient() as PublicClientMap[E];
    case 'kraken':
      return new KrakenSpotClient() as PublicClientMap[E];
    case 'htx':
      return new HtxSpotClient() as PublicClientMap[E];
  }
}

/** Returns a lazily created, cached public Siebly SDK REST client for an exchange. */
export function getPublicClient<E extends ExchangeId>(exchange: E): PublicClientMap[E] {
  const existing = publicClients.get(exchange);
  if (existing) {
    return existing as PublicClientMap[E];
  }
  const created = createPublicClient(exchange);
  publicClients.set(exchange, created);
  return created;
}

/** Returns a cached Hyperliquid REST client keyed by mainnet/testnet mode. */
export function getHyperliquidClient(testnet = false): HyperliquidClient {
  if (!testnet) {
    const existing = publicClients.get('hyperliquid');
    if (existing) {
      return existing as HyperliquidClient;
    }
    const created = new HyperliquidClient();
    publicClients.set('hyperliquid', created);
    hyperliquidClients.set(false, created);
    return created;
  }
  const existing = hyperliquidClients.get(true);
  if (existing) {
    return existing;
  }
  const created = new HyperliquidClient({ testnet: true });
  hyperliquidClients.set(true, created);
  return created;
}

/** Clears all cached Siebly SDK REST clients. */
export function clearClientCache(): void {
  publicClients.clear();
  hyperliquidClients.clear();
}

/** Returns the number of cached public exchange clients. */
export function publicClientCacheSize(): number {
  return publicClients.size;
}
