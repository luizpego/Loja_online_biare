import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { openDb } from '../src/db.mjs';
import { installCommerceSchema } from '../src/commerce-schema.mjs';
import { serveStorefront, sitemapXml, indexingAllowed } from '../src/seo.mjs';

const publicPath = fileURLToPath(new URL('../public/', import.meta.url));
function fixture(t, options = {}) {
  const db = openDb(':memory:');
  installCommerceSchema(db);
  t.after(() => db.close());
  db.prepare('INSERT INTO categories VALUES(?,?,?,NULL,1)').run('category', 'Vestidos', 'vestidos');
  db.prepare('INSERT INTO products VALUES(?,?,?,?,?,?,?,?,1,0,?,?)').run('product', 'vestido-do-teste', 'Vestido <script>alert("x")</script>', 'Descrição "especial" </script><script>alert(1)</script> & tecido.', 'category', 12990, null, '["/media/foto.webp"]', '2026-12-23T00:00:00Z', '2026-12-23T00:00:00Z');
  db.prepare('INSERT INTO variants VALUES(?,?,?,?,?,1)').run('variant', 'product', 'M', 'Preto', 2);
  const config = { origin: 'https://loja.example', company: { name: 'Biarê' }, production: true, demoMode: false, legal: { ready: true }, seo: { indexingEnabled: true }, ...options };
  const handler = serveStorefront({ db, config, publicPath });
  function render(requestPath, query = {}, slug) {
    const headers = new Map([['content-security-policy', "default-src 'self';script-src 'self';style-src 'self';object-src 'none'"]]);
    const response = { statusCode: 200, body: '', set(name, value) { headers.set(name.toLowerCase(), value); return this; }, get(name) { return headers.get(name.toLowerCase()); }, status(code) { this.statusCode = code; return this; }, type() { return this; }, send(body) { this.body = body; return this; } };
    handler({ path: requestPath, query, params: { slug } }, response);
    return response;
  }
  return { db, config, render };
}

test('metadados de produto escapam HTML e publicam preço BRL exato sem inventar avaliações', t => {
  const { render } = fixture(t);
  const res = render('/produto/vestido-do-teste', {}, 'vestido-do-teste');
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /<title>Vestido &lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; \| Biarê<\/title>/u);
  assert.match(res.body, /rel="canonical" href="https:\/\/loja\.example\/produto\/vestido-do-teste"/u);
  const serialized = res.body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u)?.[1];
  assert.ok(serialized);
  assert.equal(serialized.includes('</script>'), false);
  const data = JSON.parse(serialized);
  assert.equal(data.offers.price, '129.90');
  assert.equal(data.offers.priceCurrency, 'BRL');
  assert.equal(data.offers.availability, 'https://schema.org/InStock');
  assert.equal('aggregateRating' in data, false);
  assert.equal('review' in data, false);
  assert.equal('shippingDetails' in data.offers, false);
  assert.equal(data.name, 'Vestido <script>alert("x")</script>');
  const hash = createHash('sha256').update(serialized).digest('base64');
  assert.ok(res.get('Content-Security-Policy').includes(`script-src 'self' 'sha256-${hash}'`));
  assert.ok(res.get('Content-Security-Policy').includes("object-src 'none'"));
  assert.equal(res.get('Content-Security-Policy').includes('unsafe-inline'), false);
});

test('páginas privadas permanecem sem indexação e não refletem consulta ou host recebido', t => {
  const { render } = fixture(t);
  for (const pathname of ['/conta', '/admin', '/pedidos', '/pedidos/segredo', '/checkout', '/sacola']) {
    const res = render(pathname, { reset: 'token-secreto', host: 'atacante.example' });
    assert.equal(res.get('X-Robots-Tag'), 'noindex,nofollow');
    assert.equal(res.body.includes('token-secreto'), false);
    assert.equal(res.body.includes('atacante.example'), false);
    assert.equal(res.body.includes('rel="canonical"'), false);
  }
});

test('metadados preservam símbolos de substituição como texto literal', t => {
  const { db, render } = fixture(t);
  const name = "Nome $& $' $` com < &";
  db.prepare('UPDATE products SET name=?,description=?').run(name, name);
  const res = render('/produto/vestido-do-teste', {}, 'vestido-do-teste');
  const title = res.body.match(/<title>([\s\S]*?)<\/title>/u)?.[1];
  assert.equal(title, 'Nome $&amp; $&#39; $` com &lt; &amp; | Biarê');
  const serialized = res.body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u)?.[1];
  assert.equal(JSON.parse(serialized).name, name);
  assert.equal(res.body.match(/<head>/gu).length, 1);
  assert.equal(res.body.match(/<body>/gu).length, 1);
});

test('demonstração e aprovação pendente bloqueiam indexação e dados estruturados fictícios', t => {
  const { db, config, render } = fixture(t, { demoMode: true });
  assert.equal(indexingAllowed(config), false);
  const res = render('/produto/vestido-do-teste', {}, 'vestido-do-teste');
  assert.equal(res.get('X-Robots-Tag'), 'noindex,nofollow');
  assert.equal(res.body.includes('application/ld+json'), false);
  assert.equal(sitemapXml({ db, config }).includes('<loc>'), false);
  assert.equal(indexingAllowed({ ...config, demoMode: false, legal: { ready: false } }), false);
  assert.equal(indexingAllowed({ ...config, demoMode: false, seo: { indexingEnabled: false } }), false);
});

test('sitemap inclui somente catálogo público ativo e omite produtos ou categorias desativadas', t => {
  const { db, config } = fixture(t);
  let xml = sitemapXml({ db, config });
  assert.ok(xml.includes('https://loja.example/produto/vestido-do-teste'));
  assert.ok(xml.includes('https://loja.example/colecao?category=vestidos'));
  for (const privatePath of ['/admin', '/conta', '/pedidos', '/checkout', '/sacola']) assert.equal(xml.includes(privatePath), false);
  db.prepare('UPDATE products SET active=0').run();
  xml = sitemapXml({ db, config });
  assert.equal(xml.includes('/produto/vestido-do-teste'), false);
  db.prepare('UPDATE products SET active=1').run();
  db.prepare('UPDATE categories SET active=0').run();
  xml = sitemapXml({ db, config });
  assert.equal(xml.includes('/produto/vestido-do-teste'), false);
  assert.equal(xml.includes('category=vestidos'), false);
});

test('produto inexistente responde 404 sem dados estruturados e filtros de busca não são indexados', t => {
  const { render, db } = fixture(t);
  const missing = render('/produto/ausente', {}, 'ausente');
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.get('X-Robots-Tag'), 'noindex,nofollow');
  assert.equal(missing.body.includes('application/ld+json'), false);
  const search = render('/colecao', { q: '<script>dados</script>', category: 'vestidos', size: 'M' });
  assert.equal(search.get('X-Robots-Tag'), 'noindex,nofollow');
  assert.match(search.body, /rel="canonical" href="https:\/\/loja\.example\/colecao\?category=vestidos"/u);
  assert.equal(search.body.includes('<script>dados</script>'), false);
  db.prepare('UPDATE variants SET stock=0').run();
  const soldOut = render('/produto/vestido-do-teste', {}, 'vestido-do-teste');
  assert.ok(soldOut.body.includes('https://schema.org/OutOfStock'));
});
