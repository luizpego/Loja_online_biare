import { Router } from 'express';
import { randomBytes, randomUUID, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import argon2 from 'argon2';
import * as OTPAuth from 'otpauth';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { issueSession, publicUser, tokenDigest } from './security.mjs';

export const passwordHashOptions = { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 };
const commonPasswords = new Set(['123456789012', 'password1234', '123456789123', 'senha12345678', 'abcdefghijkl', 'qwerty1234567']);
const passwordSchema = z.string().min(12, 'Use ao menos 12 caracteres.').max(128, 'Use até 128 caracteres.').refine(value => !commonPasswords.has(value.toLowerCase()), 'Escolha uma senha menos comum.');
const emailSchema = z.string().trim().email('Informe um e-mail válido.').max(254).transform(value => value.toLowerCase());
const nameSchema = z.string().trim().min(2, 'Informe seu nome.').max(100);
const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128), totp: z.string().regex(/^\d{6}$/).optional() });
const registerSchema = z.object({ name: nameSchema, email: emailSchema, password: passwordSchema });
const states = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
const addressSchema = z.object({
  label: z.string().trim().max(60).default(''), recipient: nameSchema,
  postalCode: z.string().regex(/^\d{5}-?\d{3}$/, 'Informe um CEP válido.').transform(value => value.replace('-', '')),
  street: z.string().trim().min(2).max(150), number: z.string().trim().min(1).max(20),
  complement: z.string().trim().max(100).default(''), neighborhood: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(100), state: z.enum(states),
});
const genericResetMessage = 'Se este e-mail estiver cadastrado, enviaremos as instruções de recuperação.';
const genericRegisterMessage = 'Se os dados permitem o cadastro, sua conta foi criada. Entre com seu e-mail e senha.';
const dummyHash = argon2.hash(randomBytes(32), passwordHashOptions);
const MAX_CONCURRENT_PASSWORD_WORK = 2;
let activePasswordWork = 0;

function boundedPasswordWork(handler) {
  return async (req, res) => {
    if (activePasswordWork >= MAX_CONCURRENT_PASSWORD_WORK) return res.status(429).json({ error: 'O acesso está ocupado. Aguarde alguns segundos e tente novamente.', code: 'AUTH_BUSY' });
    activePasswordWork += 1;
    try { await handler(req, res); }
    // Desconectar o cliente não libera o limite antes de o Argon2 terminar.
    finally { activePasswordWork -= 1; }
  };
}

function parse(schema, body, res) {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) fields[issue.path.join('.')] ||= issue.message;
  res.status(400).json({ error: 'Confira os campos informados.', fields });
  return null;
}

function audit(db, action, userId = null) {
  db.prepare('INSERT INTO auth_audit(id,user_id,action,created_at) VALUES(?,?,?,?)').run(randomUUID(), userId, action, new Date().toISOString());
}

function encryptionKey(config) {
  if (config.encryptionKey) return Buffer.from(config.encryptionKey, 'base64');
  if (config.production) throw new Error('Chave de proteção administrativa não configurada.');
  const keyFile = `${config.databasePath}.key`;
  try { return Buffer.from(readFileSync(keyFile, 'utf8').trim(), 'base64'); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    mkdirSync(path.dirname(keyFile), { recursive: true });
    const key = randomBytes(32);
    try { writeFileSync(keyFile, key.toString('base64'), { flag: 'wx', mode: 0o600 }); }
    catch (writeError) {
      if (writeError.code === 'EEXIST') return Buffer.from(readFileSync(keyFile, 'utf8').trim(), 'base64');
      throw writeError;
    }
    return key;
  }
}

export function protectTotpSecret(secret, config) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(config), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(value => value.toString('base64url')).join('.');
}

function revealTotpSecret(encrypted, config) {
  const [iv, tag, ciphertext] = encrypted.split('.').map(value => Buffer.from(value, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(config), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function totpCounter(user, token, config) {
  if (!token || !user.totp_secret) return null;
  const totp = new OTPAuth.TOTP({ issuer: 'Biarê', label: user.email, algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(revealTotpSecret(user.totp_secret, config)) });
  const delta = totp.validate({ token, window: 1 });
  if (delta === null) return null;
  const counter = Math.floor(Date.now() / 30000) + delta;
  return counter > user.mfa_last_counter ? counter : null;
}

const addressView = row => ({ id: row.id, label: row.label, recipient: row.recipient, postalCode: row.postal_code, street: row.street, number: row.number, complement: row.complement, neighborhood: row.neighborhood, city: row.city, state: row.state });

export function createAuthRouter({ db, config }) {
  const router = Router();
  const requireUser = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Entre na sua conta para continuar.', code: 'AUTH_REQUIRED' });
  const mailer = config.smtp?.host ? nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, secure: config.smtp.secure, requireTLS: !config.smtp.secure, auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.password } : undefined, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 10000 }) : null;

  function isThrottled(key) {
    const row = db.prepare('SELECT attempts,started_at FROM auth_failures WHERE key = ?').get(key);
    return row && Date.now() - row.started_at < 15 * 60000 && row.attempts >= 8;
  }
  function fail(key) {
    const now = Date.now();
    db.prepare(`INSERT INTO auth_failures(key,attempts,started_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN started_at<? THEN 1 ELSE attempts+1 END,started_at=CASE WHEN started_at<? THEN excluded.started_at ELSE started_at END`).run(key, now, now - 15 * 60000, now - 15 * 60000);
  }

  router.get('/session', (req, res) => res.json({ user: req.user, csrfToken: req.session.csrfToken, demoMode: config.demoMode, mfaVerified: req.session.mfaVerified }));

  router.post('/auth/register', boundedPasswordWork(async (req, res) => {
    const data = parse(registerSchema, req.body, res);
    if (!data) return;
    const key = `register:${tokenDigest(req.ip || 'unknown')}`;
    if (isThrottled(key)) return res.status(429).json({ error: 'Muitas tentativas. Tente novamente em 15 minutos.' });
    fail(key);
    // O hash também é calculado para e-mails existentes para reduzir diferenças de tempo.
    const hash = await argon2.hash(data.password, passwordHashOptions);
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(data.email);
    if (!existing) {
      const id = randomUUID();
      db.prepare('INSERT OR IGNORE INTO users(id,name,email,password_hash,created_at) VALUES(?,?,?,?,?)').run(id, data.name, data.email, hash, new Date().toISOString());
      audit(db, 'account.created', id);
    }
    res.status(202).json({ message: genericRegisterMessage });
  }));

  router.post('/auth/login', boundedPasswordWork(async (req, res) => {
    const data = parse(loginSchema, req.body, res);
    if (!data) return;
    const accountKey = `login:${tokenDigest(data.email)}`;
    const ipKey = `login-ip:${tokenDigest(req.ip || 'unknown')}`;
    if (isThrottled(accountKey) || isThrottled(ipKey)) return res.status(429).json({ error: 'Muitas tentativas. Tente novamente em 15 minutos.' });
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(data.email);
    const valid = await argon2.verify(user?.password_hash || await dummyHash, data.password);
    if (!user || !valid) {
      fail(accountKey); fail(ipKey);
      return res.status(401).json({ error: 'E-mail, senha ou código de autenticação inválidos.' });
    }
    let mfaVerified = false;
    if (user.role === 'admin') {
      const counter = totpCounter(user, data.totp, config);
      if (counter === null) {
        fail(accountKey); fail(ipKey);
        return res.status(401).json({ error: 'Informe um código válido do autenticador administrativo.', code: 'MFA_REQUIRED' });
      }
      const changed = db.prepare('UPDATE users SET mfa_last_counter = ? WHERE id = ? AND mfa_last_counter < ?').run(counter, user.id, counter);
      if (!changed.changes) return res.status(401).json({ error: 'Este código já foi utilizado. Aguarde um novo código.' });
      mfaVerified = true;
    }
    db.prepare('DELETE FROM auth_failures WHERE key = ?').run(accountKey);
    issueSession(req, res, db, config, user.id, mfaVerified);
    audit(db, 'session.created', user.id);
    res.json({ user: publicUser(user), csrfToken: req.session.csrfToken, mfaVerified });
  }));

  router.post('/auth/logout', (req, res) => {
    if (req.user) audit(db, 'session.revoked', req.user.id);
    issueSession(req, res, db, config);
    res.json({ message: 'Você saiu da sua conta.', csrfToken: req.session.csrfToken });
  });

  router.post('/auth/forgot-password', async (req, res) => {
    const data = parse(z.object({ email: emailSchema }), req.body, res);
    if (!data) return;
    const key = `reset:${tokenDigest(req.ip || 'unknown')}`;
    if (isThrottled(key)) return res.status(429).json({ error: 'Muitas solicitações. Tente novamente em 15 minutos.' });
    fail(key);
    if (!mailer || !config.smtp.from) return res.status(503).json({ error: 'A recuperação por e-mail ainda não está disponível. Entre em contato com a loja.', code: 'EMAIL_UNCONFIGURED' });
    const user = db.prepare('SELECT id,email,name FROM users WHERE email = ?').get(data.email);
    if (user) {
      const token = randomBytes(32).toString('base64url');
      const digest = tokenDigest(token);
      db.prepare('DELETE FROM reset_tokens WHERE user_id = ?').run(user.id);
      db.prepare('INSERT INTO reset_tokens(id,user_id,expires_at) VALUES(?,?,?)').run(digest, user.id, Date.now() + 15 * 60000);
      const url = `${config.origin}/conta?reset=${token}`;
      // A resposta não aguarda o SMTP, para não revelar a existência da conta pelo tempo de envio.
      setImmediate(async () => {
        try {
          await mailer.sendMail({ from: config.smtp.from, to: user.email, subject: 'Recuperação de acesso — Biarê', text: `Recebemos uma solicitação para alterar sua senha. Acesse ${url}\n\nO link expira em 15 minutos e só pode ser utilizado uma vez. Se você não solicitou, ignore esta mensagem.` });
          audit(db, 'password.reset_requested', user.id);
        } catch {
          db.prepare('DELETE FROM reset_tokens WHERE id = ?').run(digest);
          // Não gravamos destinatário, token nem resposta SMTP nos logs.
          console.error('Falha no envio de recuperação de senha. Verifique o serviço SMTP.');
        }
      });
    }
    res.status(202).json({ message: genericResetMessage });
  });

  router.post('/auth/reset-password', boundedPasswordWork(async (req, res) => {
    const data = parse(z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password: passwordSchema }), req.body, res);
    if (!data) return;
    const key = `reset-confirm:${tokenDigest(req.ip || 'unknown')}`;
    if (isThrottled(key)) return res.status(429).json({ error: 'Muitas tentativas. Tente novamente em 15 minutos.' });
    fail(key);
    const digest = tokenDigest(data.token);
    const token = db.prepare('SELECT * FROM reset_tokens WHERE id = ? AND expires_at > ? AND consumed_at IS NULL').get(digest, Date.now());
    if (!token) return res.status(400).json({ error: 'O link é inválido ou expirou. Solicite outro link.' });
    const hash = await argon2.hash(data.password, passwordHashOptions);
    db.exec('BEGIN IMMEDIATE');
    try {
      const consumed = db.prepare('UPDATE reset_tokens SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL AND expires_at > ?').run(Date.now(), digest, Date.now());
      if (!consumed.changes) { db.exec('ROLLBACK'); return res.status(400).json({ error: 'O link é inválido ou expirou. Solicite outro link.' }); }
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, token.user_id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(token.user_id);
      audit(db, 'password.changed', token.user_id);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    issueSession(req, res, db, config);
    res.json({ message: 'Senha alterada. Entre novamente na sua conta.', csrfToken: req.session.csrfToken });
  }));

  router.get('/profile', requireUser, (req, res) => res.json({ user: req.user }));
  router.patch('/profile', requireUser, (req, res) => {
    const data = parse(z.object({ name: nameSchema }).strict(), req.body, res);
    if (!data) return;
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(data.name, req.user.id);
    audit(db, 'profile.changed', req.user.id);
    res.json({ user: { ...req.user, name: data.name } });
  });
  router.post('/auth/revoke-sessions', requireUser, boundedPasswordWork(async (req, res) => {
    const data = parse(z.object({ password: z.string().min(1).max(128) }), req.body, res);
    if (!data) return;
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!await argon2.verify(user.password_hash, data.password)) return res.status(401).json({ error: 'Senha inválida.' });
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.user.id);
    audit(db, 'sessions.revoked_all', req.user.id);
    issueSession(req, res, db, config);
    res.json({ message: 'Todos os acessos foram encerrados.', csrfToken: req.session.csrfToken });
  }));

  router.get('/addresses', requireUser, (req, res) => res.json({ addresses: db.prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id).map(addressView) }));
  router.post('/addresses', requireUser, (req, res) => {
    const data = parse(addressSchema, req.body, res);
    if (!data) return;
    if (db.prepare('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?').get(req.user.id).n >= 10) return res.status(409).json({ error: 'Você pode manter até dez endereços. Remova um endereço para continuar.' });
    const id = randomUUID();
    db.prepare('INSERT INTO addresses(id,user_id,label,recipient,postal_code,street,number,complement,neighborhood,city,state,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id, req.user.id, data.label, data.recipient, data.postalCode, data.street, data.number, data.complement, data.neighborhood, data.city, data.state, new Date().toISOString());
    res.status(201).json({ address: { id, ...data } });
  });
  router.patch('/addresses/:id', requireUser, (req, res) => {
    const data = parse(addressSchema, req.body, res);
    if (!data) return;
    const changed = db.prepare('UPDATE addresses SET label=?,recipient=?,postal_code=?,street=?,number=?,complement=?,neighborhood=?,city=?,state=? WHERE id=? AND user_id=?').run(data.label,data.recipient,data.postalCode,data.street,data.number,data.complement,data.neighborhood,data.city,data.state,req.params.id,req.user.id);
    if (!changed.changes) return res.status(404).json({ error: 'Endereço não encontrado.' });
    res.json({ address: { id: req.params.id, ...data } });
  });
  router.delete('/addresses/:id', requireUser, (req, res) => {
    const changed = db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
    if (!changed.changes) return res.status(404).json({ error: 'Endereço não encontrado.' });
    res.status(204).end();
  });
  return router;
}
