import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export function openDb(filename) {
  if (filename !== ':memory:') mkdirSync(path.dirname(path.resolve(filename)), { recursive: true });
  const db = new DatabaseSync(filename);
  // O timeout vem antes do WAL: duas inicializações podem disputar o mesmo bloqueio.
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  db.exec('BEGIN IMMEDIATE');
  try { db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin')),
      totp_secret TEXT, mfa_last_counter INTEGER NOT NULL DEFAULT -1, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      csrf_token TEXT NOT NULL, mfa_verified INTEGER NOT NULL DEFAULT 0 CHECK (mfa_verified IN (0,1)),
      expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS reset_tokens (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL, consumed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS reset_tokens_expiry ON reset_tokens(expires_at);
    CREATE TABLE IF NOT EXISTS addresses (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL DEFAULT '', recipient TEXT NOT NULL, postal_code TEXT NOT NULL,
      street TEXT NOT NULL, number TEXT NOT NULL, complement TEXT NOT NULL DEFAULT '',
      neighborhood TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS addresses_owner ON addresses(user_id);
    CREATE TABLE IF NOT EXISTS auth_failures (
      key TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0, started_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS auth_failures_started ON auth_failures(started_at);
    CREATE TABLE IF NOT EXISTS auth_audit (
      id TEXT PRIMARY KEY, user_id TEXT, action TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS auth_audit_no_update BEFORE UPDATE ON auth_audit
      BEGIN SELECT RAISE(ABORT, 'Registro de auditoria imutável'); END;
    CREATE TRIGGER IF NOT EXISTS auth_audit_no_delete BEFORE DELETE ON auth_audit
      BEGIN SELECT RAISE(ABORT, 'Registro de auditoria imutável'); END;
    INSERT OR IGNORE INTO schema_migrations(version,applied_at) VALUES('001_auth',strftime('%Y-%m-%dT%H:%M:%fZ','now'));
  `); db.exec('COMMIT'); }
  catch (error) { db.exec('ROLLBACK'); db.close(); throw error; }
  return db;
}
