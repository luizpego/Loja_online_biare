import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { openDb } from './db.mjs';
import { getConfig } from './config.mjs';
import { securityMiddleware } from './security.mjs';
import { createAuthRouter } from './auth.mjs';
import { installCommerceSchema } from './commerce-schema.mjs';
import { createCommerceRouter, CommerceError } from './commerce.mjs';
import { serveStorefront, sitemapXml, indexingAllowed } from './seo.mjs';

const publicPath = fileURLToPath(new URL('../public/', import.meta.url));

export function createApp({ config = getConfig(), db: suppliedDb } = {}) {
  mkdirSync(path.dirname(config.databasePath), { recursive: true });
  mkdirSync(config.uploadsPath, { recursive: true });
  const db = suppliedDb || openDb(config.databasePath);
  installCommerceSchema(db);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy || false);
  app.locals.db = db;
  app.locals.config = config;
  const security = securityMiddleware({ db, config });
  app.use(security.middleware);
  app.use(express.json({ limit: '64kb', strict: true }));
  app.get('/healthz', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });
  app.use('/api', createAuthRouter({ db, config }));
  app.use('/api', createCommerceRouter({ db, config, ...security }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Recurso não encontrado.' }));
  app.get('/robots.txt', (_req, res) => {
    const content = indexingAllowed(config) ? `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /conta\nDisallow: /pedidos\nDisallow: /checkout\nDisallow: /sacola\nSitemap: ${config.origin}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n';
    res.type('text/plain').send(content);
  });
  app.get('/sitemap.xml', (_req, res) => res.type('application/xml').send(sitemapXml({ db, config })));
  app.use('/media', express.static(config.uploadsPath, { dotfiles: 'deny', index: false, fallthrough: false, setHeaders: res => { res.set('X-Content-Type-Options', 'nosniff'); } }));
  app.use(express.static(publicPath, { dotfiles: 'deny', index: false, maxAge: config.production ? '1h' : 0 }));
  app.get(['/', '/colecao', '/produto/:slug', '/sacola', '/checkout', '/conta', '/pedidos', '/pedidos/:id', '/admin', '/ajuda', '/privacidade', '/termos', '/trocas', '/recuperar-senha'], serveStorefront({ db, config, publicPath }));
  app.use((_req, res) => res.status(404).sendFile(path.join(publicPath, 'index.html')));
  app.use((err, req, res, _next) => {
    const requestId = randomUUID();
    if (err instanceof CommerceError) return res.status(err.status).json({ error: err.message, code: err.code });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'O arquivo ou a solicitação ultrapassa o limite permitido.' });
    if (err instanceof SyntaxError && 'body' in err) return res.status(400).json({ error: 'Solicitação JSON inválida.' });
    if (err.name === 'ZodError') return res.status(400).json({ error: 'Confira os dados informados.', fields: err.flatten?.().fieldErrors });
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'A imagem deve ter até 8 MB.' });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Não foi possível acessar esse recurso.' });
    console.error(JSON.stringify({ level: 'error', requestId, method: req.method, route: req.route?.path || 'unknown', type: err.name || 'Error' }));
    res.status(500).json({ error: 'Não foi possível concluir esta ação. Tente novamente.', requestId });
  });
  return app;
}
