# Security Policy

## Scope

`crypto-prometheus-exporter` queries public market data endpoints across 10 exchanges and optional read-only Hyperliquid account state via public EVM addresses. It does not require API keys, secrets, or private keys.

## Best practices if you extend this exporter

- Never commit API keys, private keys, or `.env` files to version control.
- If you add authenticated exchange metrics, create dedicated read-only API keys with the minimum permissions required and strict IP whitelists.
- For Hyperliquid, use read-only public addresses for monitoring or scoped API wallets where signing is required.
- Bind `--host 127.0.0.1` or place `/metrics` and `/api/snapshot` behind a private network or reverse proxy in production.

## Reporting a vulnerability

Please open a private security advisory on GitHub at https://github.com/harbourlark/crypto-prometheus-exporter/security/advisories/new with reproduction details.
