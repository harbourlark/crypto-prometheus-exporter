# Contributing

Contributions are welcome.

## Development workflow

1. Fork and clone the repository.
2. Install dependencies with `npm ci` (Node.js >= 20).
3. Keep TypeScript strict and idiomatic, reusing the exported types from the 10 active Siebly SDKs rather than raw `fetch` calls or hardcoded exchange URLs.
4. Run `npm run typecheck`, `npm run build`, and `npm run smoke` before opening a pull request.
5. Follow the existing module layout (`src/clients.ts`, `src/validation.ts`, `src/exchanges.ts`, `src/scrape.ts`, `src/server.ts`, `src/ws.ts`).
