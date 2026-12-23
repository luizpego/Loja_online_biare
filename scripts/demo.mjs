import { getConfig } from '../src/config.mjs';
import { openDb } from '../src/db.mjs';
import { seedDemo } from './seed-demo.mjs';
import { createApp } from '../src/app.mjs';

const config = getConfig();
if (!config.demoMode || config.production) throw new Error('Use somente a configuração de demonstração.');
const db = openDb(config.databasePath);
const seeded = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='commerce_meta'").get();
if (!seeded || !db.prepare("SELECT value FROM commerce_meta WHERE key='demo_seed'").get()) seedDemo(db, config);
const app = createApp({ db, config });
const server = app.listen(config.port, '127.0.0.1', () => console.log(`Demonstração Biarê: ${config.origin}\nSem cobranças ou entregas reais. Use Ctrl+C para encerrar.`));
const stop = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
