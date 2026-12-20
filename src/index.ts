#!/usr/bin/env node
import { loadConfig } from './config.js';
import { startExporter } from './server.js';

const config = loadConfig();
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
