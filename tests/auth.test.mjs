import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import express from 'express';
import argon2 from 'argon2';
import * as OTPAuth from 'otpauth';
import { openDb } from '../src/db.mjs';
import { getConfig } from '../src/config.mjs';
import { createAuthRouter, protectTotpSecret, passwordHashOptions } from '../src/auth.mjs';
import { securityMiddleware, tokenDigest } from '../src/security.mjs';

const password = 'Uma senha longa e exclusiva 923';
async function fixture(t) {
  const db = openDb(':memory:');
  const config = { production: false, demoMode: true, origin: 'http://127.0.0.1', sessionTtlSeconds: 43200, encryptionKey: randomBytes(32).toString('base64'), databasePath: ':memory:', smtp: {} };
  const app = express();
  const security = securityMiddleware({ db, config });
  app.use(security.middleware);
  app.use(express.json({ limit: '32kb' }));
  app.use('/api', createAuthRouter({ db, config }));
  app.get('/api/admin-check', security.requireAdmin, (req,res) => res.json({ ok: true }));
  app.use((error,req,res,next) => res.status(500).json({ error: 'Falha interna.' }));
  const server = app.listen(0,'127.0.0.1');
  await new Promise(resolve => server.once('listening',resolve));
  config.origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close(); });
  function client() {
    let cookie = ''; let csrf = '';
    return {
      get cookie() { return cookie; }, get csrf() { return csrf; },
      async request(route, options = {}) {
        const headers = { cookie, ...options.headers };
        if (options.method && options.method !== 'GET') { headers['Content-Type'] = 'application/json'; if (!('X-CSRF-Token' in headers)) headers['X-CSRF-Token'] = csrf; }
        const response = await fetch(`${config.origin}/api${route}`, { ...options, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
        const setCookie = response.headers.get('set-cookie');
        if (setCookie) cookie = setCookie.split(';')[0];
        const body = response.status === 204 ? null : await response.json();
        if (body?.csrfToken) csrf = body.csrfToken;
        return { status: response.status, headers: response.headers, body };
      },
      async register(email = 'cliente@example.com', extra = {}) { return this.request('/auth/register', { method: 'POST', body: { name: 'Cliente Biarê',email,password,...extra } }); },
      async login(email = 'cliente@example.com', extra = {}) { return this.request('/auth/login', { method: 'POST', body: { email,password,...extra } }); },
    };
  }
  return { db, config, client };
}

test('configuração de produção recusa HTTP, demonstração e ausência de segredos ou SMTP', () => {
  assert.throws(() => getConfig({ NODE_ENV: 'production' }), /HTTPS/);
  assert.throws(() => getConfig({ NODE_ENV: 'production', APP_ORIGIN: 'https://loja.example', DEMO_MODE: 'true' }), /DEMO_MODE/);
  assert.throws(() => getConfig({ NODE_ENV: 'production', APP_ORIGIN: 'https://loja.example' }), /ENCRYPTION_KEY/);
  assert.throws(() => getConfig({ NODE_ENV: 'production', APP_ORIGIN: 'https://loja.example', ENCRYPTION_KEY: randomBytes(32).toString('base64') }), /SMTP/);
  assert.equal(getConfig({ DEMO_MODE: 'true' }).demoMode,true);
  assert.equal(getConfig({ TRUST_PROXY: 'loopback' }).trustProxy,'loopback');
  assert.throws(() => getConfig({ TRUST_PROXY: 'true' }), /TRUST_PROXY/);
});

test('sessão anônima contém CSRF e cookie protegido, sem dados privados em cache', async t => {
  const { client } = await fixture(t); const browser = client();
  const result = await browser.request('/session');
  assert.equal(result.status,200); assert.equal(result.body.user,null);
  assert.match(result.body.csrfToken,/^[A-Za-z0-9_-]{43}$/);
  assert.match(result.headers.get('set-cookie'),/HttpOnly/);
  assert.match(result.headers.get('set-cookie'),/SameSite=Lax/);
  assert.equal(result.headers.get('cache-control'),'no-store');
  assert.match(result.headers.get('content-security-policy'),/frame-ancestors 'none'/);
});

test('CSRF e origem externa bloqueiam mudança de estado', async t => {
  const { db, client } = await fixture(t); const browser = client();
  await browser.request('/session');
  const noToken = await browser.request('/auth/register',{ method:'POST',headers:{'X-CSRF-Token':''},body:{name:'Maria',email:'maria@example.com',password} });
  assert.equal(noToken.status,403);
  const foreign = await browser.request('/auth/register',{ method:'POST',headers:{origin:'https://terceiro.example'},body:{name:'Maria',email:'maria@example.com',password} });
  assert.equal(foreign.status,403);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n,0);
});

test('cadastro usa Argon2id, ignora privilégios do navegador e não enumera conta existente', async t => {
  const { db, client } = await fixture(t); const browser = client(); await browser.request('/session');
  const first = await browser.register('cliente@example.com',{role:'admin'});
  const repeated = await browser.register();
  assert.equal(first.status,202); assert.deepEqual(repeated.body,first.body);
  const user = db.prepare('SELECT * FROM users').get();
  assert.equal(user.role,'customer'); assert.match(user.password_hash,/^\$argon2id\$/);
  assert.equal(await argon2.verify(user.password_hash,password),true);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n,1);
});

test('senha curta e dados inválidos não criam conta', async t => {
  const { db, client } = await fixture(t); const browser = client(); await browser.request('/session');
  assert.equal((await browser.register('invalido',{password:'123'})).status,400);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n,0);
});

test('login troca a sessão; logout e expiração revogam acesso ao perfil', async t => {
  const { db, client } = await fixture(t); const browser = client(); await browser.request('/session'); await browser.register();
  const before = browser.cookie; const login = await browser.login();
  assert.equal(login.status,200); assert.notEqual(browser.cookie,before);
  assert.equal((await browser.request('/profile')).status,200);
  await browser.request('/auth/logout',{method:'POST',body:{}});
  assert.equal((await browser.request('/profile')).status,401);
  await browser.login();
  db.prepare('UPDATE sessions SET expires_at = ? WHERE user_id IS NOT NULL').run(Date.now()-1);
  assert.equal((await browser.request('/profile')).status,401);
});

test('cliente comum não acessa administração nem altera função no perfil', async t => {
  const { client } = await fixture(t); const browser = client(); await browser.request('/session'); await browser.register(); await browser.login();
  assert.equal((await browser.request('/admin-check')).status,403);
  assert.equal((await browser.request('/profile',{method:'PATCH',body:{name:'Admin',role:'admin'}})).status,400);
});

test('MFA obrigatório, código válido permite administração e repetição é recusada', async t => {
  const { db, config, client } = await fixture(t);
  const secret = new OTPAuth.Secret({size:20});
  const totp = new OTPAuth.TOTP({issuer:'Biarê',label:'admin@example.com',secret,period:30,digits:6});
  db.prepare('INSERT INTO users(id,name,email,password_hash,role,totp_secret,created_at) VALUES(?,?,?,?,?,?,?)').run(randomUUID(),'Admin','admin@example.com',await argon2.hash(password,passwordHashOptions),'admin',protectTotpSecret(secret.base32,config),new Date().toISOString());
  const browser = client(); await browser.request('/session');
  assert.equal((await browser.login('admin@example.com')).body.code,'MFA_REQUIRED');
  const token = totp.generate();
  assert.equal((await browser.login('admin@example.com',{totp:token})).status,200);
  assert.equal((await browser.request('/admin-check')).status,200);
  const other = client(); await other.request('/session');
  assert.equal((await other.login('admin@example.com',{totp:token})).status,401);
  assert.notEqual(db.prepare('SELECT totp_secret FROM users').get().totp_secret,secret.base32);
});

test('endereços são validados e isolados por titular', async t => {
  const { client } = await fixture(t); const a = client(); const b = client();
  await a.request('/session'); await a.register('a@example.com'); await a.login('a@example.com');
  await b.request('/session'); await b.register('b@example.com'); await b.login('b@example.com');
  const address = {label:'Casa',recipient:'Cliente A',postalCode:'01001-000',street:'Praça da Sé',number:'1',complement:'',neighborhood:'Sé',city:'São Paulo',state:'SP'};
  const created = await a.request('/addresses',{method:'POST',body:address}); assert.equal(created.status,201);
  const id = created.body.address.id;
  assert.deepEqual((await b.request('/addresses')).body.addresses,[]);
  assert.equal((await b.request(`/addresses/${id}`,{method:'DELETE',body:{}})).status,404);
  assert.equal((await b.request(`/addresses/${id}`,{method:'PATCH',body:address})).status,404);
  assert.equal((await a.request('/addresses')).body.addresses[0].postalCode,'01001000');
});

test('recuperação sem SMTP informa indisponibilidade sem emitir token', async t => {
  const { db, client } = await fixture(t); const browser = client(); await browser.request('/session'); await browser.register();
  const result = await browser.request('/auth/forgot-password',{method:'POST',body:{email:'cliente@example.com'}});
  assert.equal(result.status,503); assert.equal(result.body.code,'EMAIL_UNCONFIGURED');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM reset_tokens').get().n,0);
});

test('token de recuperação só funciona uma vez e revoga sessões existentes', async t => {
  const { db, client } = await fixture(t); const browser = client(); await browser.request('/session'); await browser.register(); await browser.login();
  const user = db.prepare('SELECT id FROM users').get(); const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO reset_tokens(id,user_id,expires_at) VALUES(?,?,?)').run(tokenDigest(token),user.id,Date.now()+60000);
  const recovery = client(); await recovery.request('/session');
  const body = {token,password:'Outra senha extensa e privada 715'};
  assert.equal((await recovery.request('/auth/reset-password',{method:'POST',body})).status,200);
  assert.equal((await recovery.request('/auth/reset-password',{method:'POST',body})).status,400);
  assert.equal((await browser.request('/profile')).status,401);
  // A revogação também invalida o CSRF antigo; o cliente obtém uma sessão anônima nova.
  await browser.request('/session');
  assert.equal((await browser.login()).status,401);
  assert.equal((await browser.login('cliente@example.com',{password:body.password})).status,200);
});

test('tentativas repetidas de login são limitadas e logs de auditoria não podem ser alterados', async t => {
  const { db, client } = await fixture(t); const browser = client(); await browser.request('/session'); await browser.register();
  for(let i=0;i<8;i++) assert.equal((await browser.login('cliente@example.com',{password:'senha errada'})).status,401);
  assert.equal((await browser.login()).status,429);
  assert.throws(() => db.prepare('UPDATE auth_audit SET action = ?').run('apagado'),/imutável/);
  assert.throws(() => db.prepare('DELETE FROM auth_audit').run(),/imutável/);
});

test('quatro logins simultâneos executam no máximo dois trabalhos de senha e recusam excesso sem fila', async t => {
  const { client } = await fixture(t);
  const registration = client(); await registration.request('/session'); await registration.register();
  const browsers = Array.from({ length: 4 }, () => client());
  await Promise.all(browsers.map(browser => browser.request('/session')));
  const results = await Promise.all(browsers.map(browser => browser.login()));
  assert.equal(results.filter(result => result.status === 200).length, 2);
  assert.equal(results.filter(result => result.status === 429 && result.body.code === 'AUTH_BUSY').length, 2);
});
