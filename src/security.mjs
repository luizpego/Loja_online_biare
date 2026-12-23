import { Router } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const tokenDigest = value => createHash('sha256').update(value).digest('hex');
const randomToken = () => randomBytes(32).toString('base64url');
const cookieName = config => config.production ? '__Host-biare.sid' : 'biare.sid';
const safeEqual = (left, right) => {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
};

export function publicUser(row) {
  return row ? { id: row.id, name: row.name, email: row.email, role: row.role } : null;
}

export function issueSession(req, res, db, config, userId = null, mfaVerified = false) {
  if (req.session?.id) db.prepare('DELETE FROM sessions WHERE id = ?').run(req.session.id);
  const token = randomToken();
  const now = Date.now();
  const ttl = userId ? config.sessionTtlSeconds : Math.min(config.sessionTtlSeconds, 3600);
  const session = { id: tokenDigest(token), userId, mfaVerified, csrfToken: randomToken(), expiresAt: now + ttl * 1000 };
  db.prepare('INSERT INTO sessions(id,user_id,csrf_token,mfa_verified,expires_at,created_at) VALUES(?,?,?,?,?,?)')
    .run(session.id, userId, session.csrfToken, mfaVerified ? 1 : 0, session.expiresAt, now);
  res.cookie(cookieName(config), token, { httpOnly: true, secure: config.production, sameSite: 'lax', path: '/', maxAge: ttl * 1000 });
  req.session = session;
  return session;
}

export function securityMiddleware({ db, config }) {
  const middleware = Router();
  middleware.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:'], fontSrc: ["'self'"], connectSrc: ["'self'"], frameAncestors: ["'none'"], formAction: ["'self'"], baseUri: ["'none'"], objectSrc: ["'none'"], upgradeInsecureRequests: config.production ? [] : null } },
    strictTransportSecurity: config.production ? { maxAge: 31536000, includeSubDomains: true } : false,
    crossOriginEmbedderPolicy: false,
  }));
  middleware.use('/api', rateLimit({ windowMs: 60000, limit: 180, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Muitas solicitações. Aguarde um minuto e tente novamente.' } }));
  middleware.use((req, res, next) => {
    if (!req.path.startsWith('/api/')) return next();
    res.set('Cache-Control', 'no-store');
    res.set('Pragma', 'no-cache');
    if (req.path === '/api/payments/webhook') return next();
    const now = Date.now();
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
    db.prepare('DELETE FROM reset_tokens WHERE expires_at < ?').run(now - 86400000);
    db.prepare('DELETE FROM auth_failures WHERE started_at < ?').run(now - 86400000);
    const cookie = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(`${cookieName(config)}=`));
    const token = cookie?.slice(cookieName(config).length + 1);
    const row = token && /^[A-Za-z0-9_-]{43}$/.test(token) ? db.prepare('SELECT * FROM sessions WHERE id = ? AND expires_at > ?').get(tokenDigest(token), now) : null;
    if (row) {
      req.session = { id: row.id, userId: row.user_id, csrfToken: row.csrf_token, mfaVerified: Boolean(row.mfa_verified), expiresAt: row.expires_at };
      req.user = row.user_id ? publicUser(db.prepare('SELECT id,name,email,role FROM users WHERE id = ?').get(row.user_id)) : null;
    } else {
      issueSession(req, res, db, config);
      req.user = null;
    }
    req.csrfToken = req.session.csrfToken;
    next();
  });
  function csrf(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path === '/api/payments/webhook' || req.originalUrl?.split('?')[0] === '/api/payments/webhook') return next();
    const origin = req.headers.origin;
    const fetchSite = req.headers['sec-fetch-site'];
    if ((origin && origin !== config.origin) || fetchSite === 'cross-site' || !safeEqual(req.get('X-CSRF-Token'), req.session?.csrfToken)) {
      return res.status(403).json({ error: 'A sessão desta página expirou. Atualize a página e tente novamente.', code: 'CSRF_INVALID' });
    }
    next();
  }
  middleware.use('/api', csrf);
  const requireUser = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Entre na sua conta para continuar.', code: 'AUTH_REQUIRED' });
  const requireAdmin = (req, res, next) => req.user?.role === 'admin' && req.session?.mfaVerified ? next() : res.status(403).json({ error: 'Acesso administrativo não autorizado.', code: 'ADMIN_REQUIRED' });
  return { middleware, requireUser, requireAdmin, csrf };
}
