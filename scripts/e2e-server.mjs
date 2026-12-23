import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { createApp } from '../src/app.mjs';
import { getConfig } from '../src/config.mjs';
import { openDb } from '../src/db.mjs';
import { seedDemo } from './seed-demo.mjs';
import { protectTotpSecret, passwordHashOptions } from '../src/auth.mjs';
import { adminEmail, adminPassword, adminSecret } from '../tests/browser/fixtures.mjs';

const directory = mkdtempSync(path.join(os.tmpdir(), 'biare-e2e-'));
const config = getConfig({ NODE_ENV: 'test', DEMO_MODE: 'true', PORT: '3001', APP_ORIGIN: 'http://127.0.0.1:3001', DATABASE_PATH: path.join(directory, 'test.sqlite'), UPLOADS_PATH: path.join(directory, 'uploads'), ENCRYPTION_KEY: randomBytes(32).toString('base64') });
const db = openDb(config.databasePath);
seedDemo(db, config);
db.prepare('INSERT INTO users(id,name,email,password_hash,role,totp_secret,created_at) VALUES(?,?,?,?,?,?,?)').run('fixture-admin', 'Administradora de teste', adminEmail, await argon2.hash(adminPassword, passwordHashOptions), 'admin', protectTotpSecret(adminSecret, config), new Date().toISOString());
const app = createApp({ config, db });
const server = app.listen(config.port, '127.0.0.1');
const cleanup = () => {
  server.close(() => {
    db.close();
    const resolved = path.resolve(directory);
    if (path.dirname(resolved) === path.resolve(os.tmpdir()) && path.basename(resolved).startsWith('biare-e2e-')) rmSync(resolved, { recursive: true, force: true });
    process.exit(0);
  });
};
process.on('SIGTERM', cleanup);
process.on('SIGINT', cleanup);
