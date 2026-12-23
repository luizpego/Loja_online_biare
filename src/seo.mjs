import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const escape = value => String(value ?? '').replace(/[&<>"']/g, character => {
  switch (character) {
    case '&': return '&amp;';
    case '<': return '&lt;';
    case '>': return '&gt;';
    case '"': return '&quot;';
    default: return '&#39;';
  }
});
const brief = value => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 160);
const publicPages = new Map([
  ['/', ['Biarê | Moda feminina', 'Explore vestidos, conjuntos, blusas e partes de baixo da Biarê. Consulte cores, tamanhos e disponibilidade.']],
  ['/colecao', ['A coleção | Biarê', 'Explore a coleção Biarê. Busque suas peças por categoria, tamanho e cor e confira os preços e a disponibilidade.']],
  ['/ajuda', ['Atendimento e entrega | Biarê', 'Consulte os canais de atendimento e as informações de entrega da Biarê.']],
  ['/privacidade', ['Privacidade | Biarê', 'Consulte as informações sobre tratamento de dados pessoais na Biarê.']],
  ['/termos', ['Termos de compra | Biarê', 'Consulte os termos e as condições de compra da Biarê.']],
  ['/trocas', ['Trocas e devoluções | Biarê', 'Consulte as condições e os canais para solicitar trocas, cancelamentos e devoluções.']],
]);

export const indexingAllowed = config => Boolean(config.production && !config.demoMode && config.legal?.ready && config.seo?.indexingEnabled);

function addStructuredPolicy(res, serialized) {
  const hash = createHash('sha256').update(serialized).digest('base64');
  const allowedScript = `'sha256-${hash}'`;
  const existing = res.get('Content-Security-Policy');
  const policy = typeof existing === 'string' && existing ? existing : "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
  const directives = policy.split(';').map(directive => directive.trim()).filter(Boolean);
  const scriptIndex = directives.findIndex(directive => directive.split(/\s+/u)[0] === 'script-src');
  if (scriptIndex >= 0) directives[scriptIndex] += ` ${allowedScript}`;
  else directives.push(`script-src 'self' ${allowedScript}`);
  res.set('Content-Security-Policy', directives.join(';'));
}

function productMetadata(db, config, slug) {
  const product = db.prepare(`SELECT p.*,c.name AS category_name,
    EXISTS(SELECT 1 FROM variants v WHERE v.product_id=p.id AND v.active=1 AND v.stock>0) AS in_stock
    FROM products p JOIN categories c ON c.id=p.category_id
    WHERE p.slug=? AND p.active=1 AND c.active=1`).get(slug);
  if (!product) return null;
  const canonical = `${config.origin}/produto/${encodeURIComponent(product.slug)}`;
  const structured = {
    '@context': 'https://schema.org', '@type': 'Product', name: product.name,
    description: product.description, category: product.category_name,
    url: canonical, brand: { '@type': 'Brand', name: config.company?.name || 'Biarê' },
  };
  const images = JSON.parse(product.images).filter(image => typeof image === 'string' && /^\/(?:assets|media)\/[a-zA-Z0-9_.-]+$/u.test(image) && !image.includes('..')).map(image => `${config.origin}${image}`);
  if (images.length) structured.image = images;
  if (Number.isSafeInteger(product.price_cents) && product.price_cents > 0) {
    structured.offers = {
      '@type': 'Offer', priceCurrency: 'BRL', price: `${Math.floor(product.price_cents / 100)}.${String(product.price_cents % 100).padStart(2, '0')}`,
      availability: product.in_stock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', url: canonical,
    };
  }
  return { title: `${product.name} | Biarê`, description: brief(product.description), canonical, image: images[0], structured };
}

export function serveStorefront({ db, config, publicPath }) {
  const template = readFileSync(path.join(publicPath, 'index.html'), 'utf8');
  return (req, res) => {
    const page = publicPages.get(req.path);
    let metadata = page ? { title: page[0], description: page[1], canonical: `${config.origin}${req.path}` } : { title: 'Minha conta | Biarê', description: 'Acesse sua conta Biarê e acompanhe seus pedidos.' };
    let isPublic = Boolean(page);
    let missing = false;
    if (req.path.startsWith('/produto/')) {
      const product = productMetadata(db, config, req.params.slug);
      if (product) { metadata = product; isPublic = true; }
      else { metadata = { title: 'Produto não encontrado | Biarê', description: 'Este produto não está disponível. Explore a coleção Biarê.' }; missing = true; }
    } else if (req.path === '/colecao' && typeof req.query.category === 'string') {
      const category = db.prepare('SELECT name,slug FROM categories WHERE slug=? AND active=1').get(req.query.category);
      if (category) metadata = { title: `${category.name} | Biarê`, description: `Confira ${category.name.toLowerCase()} na coleção Biarê e consulte tamanhos, cores e disponibilidade.`, canonical: `${config.origin}/colecao?category=${encodeURIComponent(category.slug)}` };
    }
    const hasSearchFilters = req.path === '/colecao' && Object.keys(req.query).some(key => key !== 'category');
    const index = isPublic && !missing && !hasSearchFilters && indexingAllowed(config);
    const robots = index ? 'index,follow' : 'noindex,nofollow';
    let html = template
      .replace(/<title>[\s\S]*?<\/title>/u, () => `<title>${escape(metadata.title)}</title>`)
      .replace(/<meta name="description" content="[^"]*">/u, () => `<meta name="description" content="${escape(metadata.description)}">`)
      .replace(/<meta name="robots" content="[^"]*">/u, () => `<meta name="robots" content="${robots}">`)
      .replace(/<meta property="og:title" content="[^"]*">/u, () => `<meta property="og:title" content="${escape(metadata.title)}">`)
      .replace(/<meta property="og:description" content="[^"]*">/u, () => `<meta property="og:description" content="${escape(metadata.description)}">`);
    const extra = [];
    if (metadata.canonical) extra.push(`<link rel="canonical" href="${escape(metadata.canonical)}">`, `<meta property="og:url" content="${escape(metadata.canonical)}">`);
    extra.push(`<meta property="og:type" content="${metadata.structured ? 'product' : 'website'}">`);
    if (metadata.image) extra.push(`<meta property="og:image" content="${escape(metadata.image)}">`);
    if (metadata.structured && !config.demoMode) {
      // O hash autoriza somente estes bytes JSON; textos do cadastro não podem encerrar a tag.
      const serialized = JSON.stringify(metadata.structured).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
      addStructuredPolicy(res, serialized);
      extra.push(`<script type="application/ld+json">${serialized}</script>`);
    }
    html = html.replace('</head>', () => `${extra.join('\n')}\n</head>`);
    res.set('Cache-Control', 'no-cache');
    res.set('X-Robots-Tag', robots);
    if (missing) res.status(404);
    return res.type('html').send(html);
  };
}

export function sitemapXml({ db, config }) {
  const paths = new Set();
  if (indexingAllowed(config)) {
    for (const pathname of publicPages.keys()) paths.add(pathname);
    for (const category of db.prepare('SELECT slug FROM categories WHERE active=1 ORDER BY slug LIMIT 1000').all()) paths.add(`/colecao?category=${encodeURIComponent(category.slug)}`);
    for (const product of db.prepare('SELECT p.slug FROM products p JOIN categories c ON c.id=p.category_id WHERE p.active=1 AND c.active=1 ORDER BY p.slug LIMIT 50000').all()) paths.add(`/produto/${encodeURIComponent(product.slug)}`);
  }
  const entries = [...paths].slice(0, 50000).map(pathname => `<url><loc>${escape(`${config.origin}${pathname}`)}</loc></url>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>`;
}
