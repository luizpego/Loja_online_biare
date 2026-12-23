import { createApp } from './app.mjs';
const app = createApp();
const { config, db } = app.locals;
const server = app.listen(config.port, '127.0.0.1', () => {
  console.log(`Biarê: ${config.origin} (${config.demoMode ? 'demonstração, sem cobranças' : 'catálogo real'})`);
});
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
