import { Router } from 'express';
import { randomUUID, createHash } from 'node:crypto';
import { z } from 'zod';
import { transaction } from './commerce-schema.mjs';
import { createImageUpload } from './media.mjs';
import { createPayment, receiveWebhook, refundPayment } from './payments.mjs';

export class CommerceError extends Error {
  constructor(message, status = 400, code = 'INVALID_REQUEST') { super(message); this.status = status; this.code = code; }
}
const now = () => new Date().toISOString();
const text = (max) => z.string().trim().min(1).max(max);
const itemInput = z.object({ variantId: text(80), quantity: z.number().int().min(1).max(20) }).strict();
const cartInput = z.object({ items: z.array(itemInput).min(1).max(50), coupon: z.string().trim().max(40).optional() }).strict();
const orderInput = cartInput.extend({ addressId: text(80), idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{16,100}$/), expectedTotalCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) });
const imagePath = z.string().regex(/^\/(?:media\/[a-f0-9-]+\.webp|assets\/[a-zA-Z0-9_.-]+\.(?:svg|webp|jpg|png))$/);
const variantInput = z.object({ id: text(80).optional(), size: text(30), color: text(60), stock: z.number().int().min(0).max(1000000), active: z.boolean().default(true) });
const productSlug = z.string().max(180).regex(/^[a-z0-9-]{1,180}$/).refine(value => !value.startsWith('-') && !value.endsWith('-') && !value.includes('--'));
const productInput = z.object({ name: text(180), slug: productSlug, description: text(8000), category: text(100), priceCents: z.number().int().min(1).max(100000000), compareAtCents: z.number().int().max(100000000).nullable().optional(), images: z.array(imagePath).max(10).default([]), featured: z.boolean().default(false), active: z.boolean().default(true), variants: z.array(variantInput).min(1).max(100) }).strict().refine(p => p.compareAtCents == null || p.compareAtCents >= p.priceCents, { message: 'Preço anterior deve ser maior ou igual ao preço atual.' });

function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw new CommerceError('Confira os campos enviados.', 400, 'VALIDATION_ERROR');
  return result.data;
}
export function addAudit(db, actor, operation, target, before, after) {
  db.prepare('INSERT INTO audit_log VALUES (?,?,?,?,?,?,?)').run(randomUUID(), actor || null, operation, target, before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after), now());
}
export function addEvent(db, orderId, status, message) {
  db.prepare('INSERT INTO order_events VALUES (?,?,?,?,?)').run(randomUUID(), orderId, status, message, now());
}
export function notify(db, orderId, kind, message) {
  db.prepare('INSERT INTO notifications VALUES (?,?,?,?,?)').run(randomUUID(), orderId, kind, message, now());
}
function categories(db, admin = false) {
  return db.prepare(`SELECT id,name,slug,parent_id AS parentId,active FROM categories ${admin ? '' : 'WHERE active=1'} ORDER BY name`).all().map(c => ({ ...c, active: Boolean(c.active) }));
}
function productObject(db, row, admin = false) {
  if (!row) return null;
  return { id: row.id, slug: row.slug, name: row.name, description: row.description, category: row.category, categoryName: row.category_name,
    priceCents: row.price_cents, compareAtCents: row.compare_at_cents, images: JSON.parse(row.images), active: Boolean(row.active), featured: Boolean(row.featured), createdAt: row.created_at,
    variants: db.prepare(`SELECT id,size,color,stock,active FROM variants WHERE product_id=? ${admin ? '' : 'AND active=1'} ORDER BY rowid`).all(row.id).map(v => ({ ...v, active: Boolean(v.active) })) };
}
const productSelect = 'SELECT p.*,c.slug AS category,c.name AS category_name FROM products p JOIN categories c ON c.id=p.category_id';
export function quoteCart(db, input) {
  const data = parse(cartInput, input);
  const merged = new Map();
  for (const item of data.items) merged.set(item.variantId, (merged.get(item.variantId) || 0) + item.quantity);
  const items = [...merged].map(([variantId, quantity]) => {
    if (quantity > 20) throw new CommerceError('Limite de 20 unidades por variação.');
    const row = db.prepare(`SELECT v.*,p.name,p.slug,p.price_cents,p.images FROM variants v JOIN products p ON p.id=v.product_id JOIN categories c ON c.id=p.category_id WHERE v.id=? AND v.active=1 AND p.active=1 AND c.active=1`).get(variantId);
    if (!row) throw new CommerceError('Um item da sacola não está mais disponível.', 409, 'UNAVAILABLE');
    if (row.stock < quantity) throw new CommerceError(`Estoque insuficiente para ${row.name}, tamanho ${row.size}.`, 409, 'OUT_OF_STOCK');
    return { variantId, productId: row.product_id, name: row.name, slug: row.slug, size: row.size, color: row.color, quantity, unitPriceCents: row.price_cents, lineTotalCents: row.price_cents * quantity, image: JSON.parse(row.images)[0] || null };
  });
  const subtotalCents = items.reduce((total, item) => total + item.lineTotalCents, 0);
  let coupon = null;
  let discountCents = 0;
  if (data.coupon) {
    coupon = db.prepare('SELECT * FROM coupons WHERE code=? AND active=1').get(data.coupon.toUpperCase());
    if (!coupon || coupon.expires_at <= now() || subtotalCents < coupon.min_cents || db.prepare('SELECT COUNT(*) AS count FROM coupon_uses WHERE coupon_id=?').get(coupon.id).count >= coupon.max_uses) throw new CommerceError('Cupom inválido, expirado ou sem disponibilidade.', 400, 'INVALID_COUPON');
    discountCents = Math.floor(subtotalCents * coupon.percent / 100);
  }
  return { items, subtotalCents, discountCents, shippingCents: 0, totalCents: subtotalCents - discountCents, coupon: coupon?.code || null, couponId: coupon?.id || null };
}
export function releaseStock(db, order) {
  if (order.stock_released) return;
  const changed = db.prepare('UPDATE orders SET stock_released=1 WHERE id=? AND stock_released=0').run(order.id);
  if (!changed.changes) return;
  for (const item of db.prepare('SELECT variant_id,quantity FROM order_items WHERE order_id=?').all(order.id)) db.prepare('UPDATE variants SET stock=stock+? WHERE id=?').run(item.quantity, item.variant_id);
  db.prepare('DELETE FROM coupon_uses WHERE order_id=?').run(order.id);
}
export function expireReservations(db) {
  return transaction(db, () => {
    const expired = db.prepare("SELECT * FROM orders WHERE status='awaiting_payment' AND expires_at<=?").all(now());
    for (const order of expired) {
      releaseStock(db, order);
      db.prepare("UPDATE orders SET status='expired',updated_at=? WHERE id=?").run(now(), order.id);
      addEvent(db, order.id, 'expired', 'Prazo para pagamento encerrado. O estoque foi liberado.');
    }
    return expired.length;
  });
}
export function readOrder(db, id, userId = null) {
  const row = db.prepare(`SELECT * FROM orders WHERE id=?${userId ? ' AND user_id=?' : ''}`).get(...(userId ? [id, userId] : [id]));
  if (!row) throw new CommerceError('Pedido não encontrado.', 404, 'NOT_FOUND');
  return { id: row.id, status: row.status, subtotalCents: row.subtotal_cents, discountCents: row.discount_cents, shippingCents: row.shipping_cents, totalCents: row.total_cents, createdAt: row.created_at, updatedAt: row.updated_at, expiresAt: row.expires_at, trackingCode: row.tracking_code, estimatedDelivery: row.estimated_delivery,
    deliveryAddress: JSON.parse(row.address_snapshot), paymentStatus: db.prepare('SELECT state FROM payments WHERE order_id=?').get(id)?.state || null,
    items: db.prepare('SELECT variant_id AS variantId,product_id AS productId,name,slug,size,color,image,quantity,unit_price_cents AS unitPriceCents,quantity*unit_price_cents AS lineTotalCents FROM order_items WHERE order_id=?').all(id),
    events: db.prepare('SELECT status,message,created_at AS createdAt FROM order_events WHERE order_id=? ORDER BY created_at,rowid').all(id) };
}
function checkoutReady(config) {
  return Boolean(config.legal?.ready && config.company?.legalName && config.company?.taxId && config.company?.email && config.company?.phone && config.company?.address && config.payment?.accessToken && config.payment?.webhookSecret && config.shipping?.enabled && Number.isSafeInteger(config.shipping.flatCents) && config.shipping.flatCents >= 0);
}
export function placeOrder(db, config, userId, input) {
  const data = parse(orderInput, input);
  if (!config.demoMode && !checkoutReady(config)) throw new CommerceError('As compras ainda não estão disponíveis. A loja está concluindo as configurações comerciais.', 503, 'CHECKOUT_UNAVAILABLE');
  const fingerprint = createHash('sha256').update(JSON.stringify({ items: [...data.items].sort((a,b) => a.variantId.localeCompare(b.variantId)), coupon: data.coupon || '', addressId: data.addressId, expectedTotalCents: data.expectedTotalCents })).digest('hex');
  return transaction(db, () => {
    const previous = db.prepare('SELECT * FROM orders WHERE user_id=? AND idempotency_key=?').get(userId, data.idempotencyKey);
    if (previous) {
      if (previous.request_fingerprint !== fingerprint) throw new CommerceError('A chave de confirmação já foi utilizada para outro conteúdo.', 409, 'IDEMPOTENCY_CONFLICT');
      return readOrder(db, previous.id, userId);
    }
    const address = db.prepare('SELECT * FROM addresses WHERE id=? AND user_id=?').get(data.addressId, userId);
    if (!address) throw new CommerceError('Selecione um endereço válido da sua conta.');
    const quote = quoteCart(db, { items: data.items, coupon: data.coupon });
    const shippingCents = config.shipping?.enabled ? config.shipping.flatCents : 0;
    // O valor revisado é uma precondição de confirmação; todos os preços continuam calculados no servidor.
    if (data.expectedTotalCents !== quote.totalCents + shippingCents) throw new CommerceError('O total da compra mudou. Revise os valores atualizados antes de confirmar novamente.',409,'QUOTE_CHANGED');
    const id = randomUUID();
    const createdAt = now();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const snapshot = { recipient: address.recipient, postalCode: address.postal_code, street: address.street, number: address.number, complement: address.complement, neighborhood: address.neighborhood, city: address.city, state: address.state };
    db.prepare(`INSERT INTO orders(id,user_id,status,subtotal_cents,discount_cents,shipping_cents,total_cents,coupon_id,address_snapshot,idempotency_key,request_fingerprint,created_at,updated_at,expires_at) VALUES (?,?,'awaiting_payment',?,?,?,?,?,?,?,?,?,?,?)`).run(id, userId, quote.subtotalCents, quote.discountCents, shippingCents, quote.totalCents + shippingCents, quote.couponId, JSON.stringify(snapshot), data.idempotencyKey, fingerprint, createdAt, createdAt, expiresAt);
    for (const item of quote.items) {
      const updated = db.prepare('UPDATE variants SET stock=stock-? WHERE id=? AND active=1 AND stock>=?').run(item.quantity, item.variantId, item.quantity);
      if (updated.changes !== 1) throw new CommerceError('O estoque mudou. Revise a sacola.', 409, 'OUT_OF_STOCK');
      db.prepare('INSERT INTO order_items VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(randomUUID(), id, item.variantId, item.productId, item.name, item.slug, item.size, item.color, item.image, item.quantity, item.unitPriceCents);
    }
    if (quote.couponId) db.prepare('INSERT INTO coupon_uses VALUES (?,?,?)').run(id, quote.couponId, userId);
    addEvent(db, id, 'created', config.demoMode ? 'Pedido de demonstração registrado. Nenhuma cobrança foi realizada.' : 'Pedido realizado.');
    addEvent(db, id, 'awaiting_payment', 'Aguardando confirmação do pagamento pelo provedor.');
    notify(db, id, 'new_order', `Novo pedido ${id.slice(0,8)} registrado.`);
    return readOrder(db, id, userId);
  });
}
const transitions = {
  payment_confirmed: ['preparing','cancellation_requested'], preparing: ['shipped','cancellation_requested'],
  shipped: ['in_transit'], in_transit: ['delivered'], delivered: ['return_requested'],
  cancellation_requested: ['preparing'], return_requested: ['return_received'], return_received: [], payment_review: [], refunded: ['return_received'], charged_back: ['return_received']
};
export function transitionOrder(db, id, status, actorId, details = {}) {
  return transaction(db, () => {
    const order = db.prepare('SELECT * FROM orders WHERE id=?').get(id);
    if (!order) throw new CommerceError('Pedido não encontrado.', 404);
    if (!(transitions[order.status] || []).includes(status)) throw new CommerceError('Esta alteração de etapa não é permitida.', 409, 'INVALID_TRANSITION');
    const paymentState = db.prepare('SELECT state FROM payments WHERE order_id=?').get(id)?.state;
    if (['preparing','shipped','in_transit','delivered'].includes(status) && paymentState !== 'approved') throw new CommerceError('O pagamento precisa estar confirmado e sem estorno pendente para continuar a entrega.',409,'PAYMENT_NOT_SETTLED');
    if (status === 'return_received' && order.stock_released) throw new CommerceError('O estoque deste pedido já foi devolvido.',409,'STOCK_ALREADY_RELEASED');
    const trackingCode = status === 'shipped' ? String(details.trackingCode || '').trim() : order.tracking_code;
    if (status === 'shipped' && !trackingCode) throw new CommerceError('Informe o código real de rastreamento.');
    const estimate = details.estimatedDelivery || order.estimated_delivery || null;
    if (estimate) {
      const date = new Date(`${estimate}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(estimate) || Number.isNaN(date.getTime()) || date.toISOString().slice(0,10)!==estimate) throw new CommerceError('Previsão de entrega inválida.');
    }
    db.prepare('UPDATE orders SET status=?,tracking_code=?,estimated_delivery=?,updated_at=? WHERE id=?').run(status, trackingCode || null, estimate, now(), id);
    if (status === 'return_received') releaseStock(db, order);
    const messages=new Map([['preparing','A Biarê está preparando sua compra.'],['shipped','Pedido entregue à transportadora.'],['in_transit','Pedido em transporte.'],['delivered','Entrega registrada.'],['return_received',paymentState==='refunded'?'Devolução recebida. Estorno já confirmado pelo provedor.':'Devolução recebida. Aguardando confirmação do estorno pelo provedor.']]);
    addEvent(db, id, status, details.message || messages.get(status) || 'Solicitação atualizada.');
    addAudit(db, actorId, 'order.status', id, { status: order.status, trackingCode: order.tracking_code, estimatedDelivery: order.estimated_delivery }, { status, trackingCode, estimatedDelivery: estimate });
    return readOrder(db, id);
  });
}

export function createCommerceRouter({ db, config, requireUser, requireAdmin }) {
  const router = Router();
  router.use((req, res, next) => {
    const demoSeed = db.prepare("SELECT value FROM commerce_meta WHERE key='demo_seed'").get();
    if (demoSeed && !config.demoMode) return res.status(503).json({ error: 'Base de demonstração não pode ser utilizada fora do modo de demonstração.' });
    next();
  });
  router.get('/shop', (req, res) => res.json({ demoMode: config.demoMode, company: config.company, checkoutEnabled: Boolean(config.demoMode || checkoutReady(config)), paymentConfigured: !config.demoMode && Boolean(config.payment?.accessToken && config.payment?.webhookSecret), shippingConfigured: Boolean(config.shipping?.enabled), shippingCents: config.shipping?.enabled ? config.shipping.flatCents : null, legalReady: Boolean(config.legal?.ready), legalDocuments: config.legal?.ready ? config.legal.documents : null }));
  router.get('/categories', (req,res) => res.json({ categories: categories(db) }));
  router.get('/products', (req,res) => {
    const clauses = ['p.active=1','c.active=1']; const params = [];
    if (typeof req.query.q === 'string' && req.query.q.trim()) { clauses.push('(p.name LIKE ? ESCAPE \'!\' OR p.description LIKE ? ESCAPE \'!\')'); const q = `%${req.query.q.slice(0,100).replace(/[!%_]/g, c => `!${c}`)}%`; params.push(q,q); }
    if (typeof req.query.category === 'string' && req.query.category) { clauses.push('(c.slug=? OR c.parent_id=(SELECT id FROM categories WHERE slug=?))'); params.push(req.query.category, req.query.category); }
    for (const [filter,value] of [['size',req.query.size],['color',req.query.color]]) if (typeof value === 'string' && value) { clauses.push(`EXISTS (SELECT 1 FROM variants v WHERE v.product_id=p.id AND v.active=1 AND v.${filter}=?)`); params.push(value); }
    const sort = new Map([['price-asc','p.price_cents ASC'],['price-desc','p.price_cents DESC'],['newest','p.created_at DESC'],['featured','p.featured DESC,p.created_at DESC']]).get(req.query.sort) || 'p.featured DESC,p.created_at DESC';
    const total = db.prepare(`SELECT COUNT(*) AS count FROM products p JOIN categories c ON c.id=p.category_id WHERE ${clauses.join(' AND ')}`).get(...params).count;
    const page = Math.min(10000, Math.max(1, Number.parseInt(req.query.page,10) || 1)); const pageSize = 24;
    const products = db.prepare(`${productSelect} WHERE ${clauses.join(' AND ')} ORDER BY ${sort},p.id LIMIT ? OFFSET ?`).all(...params,pageSize,(page-1)*pageSize).map(row => productObject(db,row));
    const facetRows=db.prepare('SELECT DISTINCT v.size,v.color FROM variants v JOIN products p ON p.id=v.product_id JOIN categories c ON c.id=p.category_id WHERE v.active=1 AND v.stock>0 AND p.active=1 AND c.active=1 ORDER BY v.rowid').all();
    const facets={sizes:[...new Set(facetRows.map(v=>v.size))],colors:[...new Set(facetRows.map(v=>v.color))].sort((a,b)=>a.localeCompare(b,'pt-BR'))};
    res.json({ products, total, page, pages: Math.ceil(total / pageSize), categories: categories(db), facets });
  });
  router.get('/products/:slug', (req,res) => {
    const product = productObject(db, db.prepare(`${productSelect} WHERE p.slug=? AND p.active=1 AND c.active=1`).get(req.params.slug));
    if (!product) throw new CommerceError('Produto não encontrado.',404,'NOT_FOUND');
    res.json({ product });
  });
  router.post('/cart/quote', (req,res) => { expireReservations(db); const quote = quoteCart(db,req.body); delete quote.couponId; res.json(quote); });
  router.post('/orders', requireUser, (req,res) => { expireReservations(db); res.status(201).json({ order: placeOrder(db,config,req.user.id,req.body) }); });
  router.get('/orders', requireUser, (req,res) => { expireReservations(db); res.json({ orders: db.prepare('SELECT id FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(req.user.id).map(o => readOrder(db,o.id,req.user.id)) }); });
  router.get('/orders/attempt/:key', requireUser, (req,res) => {
    const key=parse(z.string().regex(/^[a-zA-Z0-9_-]{16,100}$/),req.params.key);
    const record=db.prepare('SELECT id FROM orders WHERE user_id=? AND idempotency_key=?').get(req.user.id,key);
    if(!record)throw new CommerceError('Pedido não encontrado para esta tentativa.',404,'NOT_FOUND');
    res.json({order:readOrder(db,record.id,req.user.id)});
  });
  router.get('/orders/:id', requireUser, (req,res) => { expireReservations(db); res.json({ order: readOrder(db,req.params.id,req.user.id) }); });
  router.post('/orders/:id/cancel', requireUser, (req,res) => {
    transaction(db, () => {
      const order = db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(req.params.id,req.user.id);
      if (!order) throw new CommerceError('Pedido não encontrado.',404);
      if (order.status === 'awaiting_payment') { releaseStock(db,order); db.prepare("UPDATE orders SET status='cancelled',updated_at=? WHERE id=?").run(now(),order.id); addEvent(db,order.id,'cancelled','Pedido cancelado a pedido da cliente.'); }
      else if (['payment_confirmed','preparing'].includes(order.status)) { db.prepare("UPDATE orders SET status='cancellation_requested',updated_at=? WHERE id=?").run(now(),order.id); addEvent(db,order.id,'cancellation_requested','Solicitação de cancelamento recebida. O estorno depende de confirmação do provedor.'); }
      else throw new CommerceError('O cancelamento precisa ser tratado pelo atendimento nesta etapa.',409);
      notify(db,order.id,'cancellation','Cliente solicitou cancelamento.');
    }); res.json({ order: readOrder(db,req.params.id,req.user.id) });
  });
  router.post('/orders/:id/return', requireUser, (req,res) => {
    const order = readOrder(db,req.params.id,req.user.id);
    if (order.status !== 'delivered') throw new CommerceError('Entre em contato com o atendimento para tratar esta solicitação.',409);
    const result = transitionOrder(db,order.id,'return_requested',req.user.id,{message:'Solicitação de devolução recebida. Aguarde as orientações do atendimento.'});
    notify(db,order.id,'return','Cliente solicitou devolução.'); res.json({ order:result });
  });
  router.post('/orders/:id/payment', requireUser, async (req,res) => { readOrder(db,req.params.id,req.user.id); const url = await createPayment(db,config,req.params.id); res.json({ url }); });
  router.post('/payments/webhook', async (req,res) => { await receiveWebhook(db,config,req); res.status(200).json({ received:true }); });

  router.use('/admin', requireAdmin);
  router.get('/admin/summary', (req,res) => {
    expireReservations(db);
    const sales = db.prepare("SELECT COUNT(*) AS paidOrders,COALESCE(SUM(total_cents),0) AS revenueCents FROM orders WHERE status IN ('payment_confirmed','preparing','shipped','in_transit','delivered')").get();
    res.json({ ...sales, orders:db.prepare('SELECT COUNT(*) AS count FROM orders').get().count, products:db.prepare('SELECT COUNT(*) AS count FROM products WHERE active=1').get().count, lowStock:db.prepare('SELECT COUNT(*) AS count FROM variants WHERE active=1 AND stock<=3').get().count, unread:db.prepare('SELECT COUNT(*) AS count FROM notifications n LEFT JOIN notification_reads r ON r.notification_id=n.id AND r.user_id=? WHERE r.notification_id IS NULL').get(req.user.id).count });
  });
  router.get('/admin/products', (req,res) => res.json({ products: db.prepare(`${productSelect} ORDER BY p.created_at DESC LIMIT 500`).all().map(p => productObject(db,p,true)) }));
  router.get('/admin/products/:id',(req,res)=>{const product=productObject(db,db.prepare(`${productSelect} WHERE p.id=?`).get(req.params.id),true);if(!product)throw new CommerceError('Produto não encontrado.',404);res.json({product});});
  const saveProduct = (req,res) => {
    const data = parse(productInput,req.body); const isNew = !req.params.id; const id = req.params.id || randomUUID();
    const product = transaction(db, () => {
      const category = db.prepare('SELECT id FROM categories WHERE slug=? AND active=1').get(data.category);
      if (!category) throw new CommerceError('Categoria inválida.');
      const before = productObject(db,db.prepare(`${productSelect} WHERE p.id=?`).get(id),true);
      if (!isNew && !before) throw new CommerceError('Produto não encontrado.',404);
      const combinations = new Set();
      for (const variant of data.variants) { const key = `${variant.size}\0${variant.color}`; if (combinations.has(key)) throw new CommerceError('Há variações duplicadas.'); combinations.add(key); }
      if (isNew) db.prepare('INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(id,data.slug,data.name,data.description,category.id,data.priceCents,data.compareAtCents || null,JSON.stringify(data.images),Number(data.active),Number(data.featured),now(),now());
      else db.prepare('UPDATE products SET slug=?,name=?,description=?,category_id=?,price_cents=?,compare_at_cents=?,images=?,active=?,featured=?,updated_at=? WHERE id=?').run(data.slug,data.name,data.description,category.id,data.priceCents,data.compareAtCents || null,JSON.stringify(data.images),Number(data.active),Number(data.featured),now(),id);
      db.prepare('UPDATE variants SET active=0 WHERE product_id=?').run(id);
      for (const variant of data.variants) {
        if (variant.id) { const existing=db.prepare('SELECT id FROM variants WHERE id=? AND product_id=?').get(variant.id,id); if (!existing) throw new CommerceError('Variação inválida.'); db.prepare('UPDATE variants SET size=?,color=?,stock=?,active=? WHERE id=?').run(variant.size,variant.color,variant.stock,Number(variant.active),variant.id); }
        else { const existing=db.prepare('SELECT id FROM variants WHERE product_id=? AND size=? AND color=?').get(id,variant.size,variant.color); if (existing) db.prepare('UPDATE variants SET stock=?,active=? WHERE id=?').run(variant.stock,Number(variant.active),existing.id); else db.prepare('INSERT INTO variants VALUES (?,?,?,?,?,?)').run(randomUUID(),id,variant.size,variant.color,variant.stock,Number(variant.active)); }
      }
      const after=productObject(db,db.prepare(`${productSelect} WHERE p.id=?`).get(id),true); addAudit(db,req.user.id,isNew?'product.create':'product.update',id,before,after); return after;
    }); res.status(isNew?201:200).json({ product });
  };
  router.post('/admin/products',saveProduct); router.put('/admin/products/:id',saveProduct);
  router.delete('/admin/products/:id',(req,res) => { if (req.body?.confirm!==true) throw new CommerceError('Confirme a desativação.'); transaction(db,()=>{const p=db.prepare('SELECT id,active FROM products WHERE id=?').get(req.params.id); if(!p) throw new CommerceError('Produto não encontrado.',404); db.prepare('UPDATE products SET active=0,updated_at=? WHERE id=?').run(now(),p.id); addAudit(db,req.user.id,'product.deactivate',p.id,{active:Boolean(p.active)},{active:false});}); res.json({ success:true }); });
  router.post('/admin/images',...createImageUpload(config));
  router.get('/admin/categories',(req,res) => res.json({ categories:categories(db,true) }));
  router.post('/admin/categories',(req,res) => {const data=parse(z.object({name:text(100),slug:z.string().regex(/^[a-z0-9-]+$/).max(100),parentId:text(80).nullable().optional()}).strict(),req.body); const id=randomUUID(); transaction(db,()=>{db.prepare('INSERT INTO categories VALUES (?,?,?,?,1)').run(id,data.name,data.slug,data.parentId||null);addAudit(db,req.user.id,'category.create',id,null,data);});res.status(201).json({category:{id,...data}});});
  router.patch('/admin/categories/:id',(req,res) => {const data=parse(z.object({name:text(100),active:z.boolean()}).strict(),req.body);transaction(db,()=>{const before=db.prepare('SELECT * FROM categories WHERE id=?').get(req.params.id);if(!before)throw new CommerceError('Categoria não encontrada.',404);db.prepare('UPDATE categories SET name=?,active=? WHERE id=?').run(data.name,Number(data.active),req.params.id);addAudit(db,req.user.id,'category.update',req.params.id,before,data);});res.json({success:true});});
  router.get('/admin/coupons',(req,res) => res.json({coupons:db.prepare('SELECT c.*, (SELECT COUNT(*) FROM coupon_uses u WHERE u.coupon_id=c.id) AS uses FROM coupons c ORDER BY rowid DESC LIMIT 200').all().map(c=>({id:c.id,code:c.code,percent:c.percent,minCents:c.min_cents,maxUses:c.max_uses,expiresAt:c.expires_at,active:Boolean(c.active),uses:c.uses}))}));
  router.post('/admin/coupons',(req,res) => {const data=parse(z.object({code:z.string().regex(/^[A-Z0-9_-]{3,40}$/),percent:z.number().int().min(1).max(100),minCents:z.number().int().min(0).max(100000000).default(0),maxUses:z.number().int().min(1).max(1000000),expiresAt:z.string().datetime()}).strict(),req.body);data.expiresAt=new Date(data.expiresAt).toISOString();if(data.expiresAt<=now())throw new CommerceError('A expiração precisa estar no futuro.');const id=randomUUID();transaction(db,()=>{db.prepare('INSERT INTO coupons VALUES (?,?,?,?,?,?,1)').run(id,data.code,data.percent,data.minCents,data.maxUses,data.expiresAt);addAudit(db,req.user.id,'coupon.create',id,null,data);});res.status(201).json({coupon:{id,...data}});});
  router.delete('/admin/coupons/:id',(req,res)=>{if(req.body?.confirm!==true)throw new CommerceError('Confirme a desativação.');transaction(db,()=>{const before=db.prepare('SELECT * FROM coupons WHERE id=?').get(req.params.id);if(!before)throw new CommerceError('Cupom não encontrado.',404);db.prepare('UPDATE coupons SET active=0 WHERE id=?').run(req.params.id);addAudit(db,req.user.id,'coupon.deactivate',req.params.id,{active:Boolean(before.active)},{active:false});});res.json({success:true});});
  router.get('/admin/orders',(req,res)=>res.json({orders:db.prepare('SELECT id FROM orders ORDER BY created_at DESC LIMIT 200').all().map(o=>readOrder(db,o.id))}));
  router.get('/admin/orders/:id',(req,res)=>res.json({order:readOrder(db,req.params.id)}));
  router.post('/admin/orders/:id/status',(req,res)=>{const data=parse(z.object({status:text(40),trackingCode:z.string().trim().max(100).optional(),estimatedDelivery:z.string().max(10).optional(),message:z.string().trim().max(500).optional(),confirm:z.literal(true)}).strict(),req.body);res.json({order:transitionOrder(db,req.params.id,data.status,req.user.id,data)});});
  router.post('/admin/orders/:id/refund',async (req,res)=>{if(req.body?.confirm!==true)throw new CommerceError('Confirme a solicitação de estorno.');res.json(await refundPayment(db,config,req.params.id,req.user.id));});
  router.get('/admin/notifications',(req,res)=>res.json({notifications:db.prepare('SELECT n.*,r.read_at AS readAt FROM notifications n LEFT JOIN notification_reads r ON r.notification_id=n.id AND r.user_id=? ORDER BY n.created_at DESC LIMIT 200').all(req.user.id).map(n=>({id:n.id,orderId:n.order_id,kind:n.kind,message:n.message,createdAt:n.created_at,readAt:n.readAt}))}));
  router.post('/admin/notifications/:id/read',(req,res)=>{if(!db.prepare('SELECT id FROM notifications WHERE id=?').get(req.params.id))throw new CommerceError('Notificação não encontrada.',404);db.prepare('INSERT OR IGNORE INTO notification_reads VALUES (?,?,?)').run(req.params.id,req.user.id,now());res.json({success:true});});
  router.get('/admin/audit',(req,res)=>res.json({events:db.prepare("SELECT id,actor_id AS actorId,operation,target,before_json AS beforeJson,after_json AS afterJson,created_at AS createdAt FROM audit_log UNION ALL SELECT id,user_id AS actorId,action AS operation,'account' AS target,NULL AS beforeJson,NULL AS afterJson,created_at AS createdAt FROM auth_audit ORDER BY createdAt DESC LIMIT 200").all()}));
  router.get('/admin/customers',(req,res)=>res.json({customers:db.prepare("SELECT id,name,email,created_at AS createdAt,(SELECT COUNT(*) FROM orders WHERE user_id=users.id) AS orders FROM users WHERE role='customer' ORDER BY created_at DESC LIMIT 200").all()}));
  // A elevação de privilégios é feita pelo utilitário local, com verificação de identidade operacional.
  router.patch('/admin/users/:id/role',()=>{throw new CommerceError('Altere permissões pelo procedimento administrativo documentado. A elevação via navegador está desativada.',403,'LOCAL_ROLE_MANAGEMENT');});
  router.use((error,req,res,next)=>{
    if (error.code==='ERR_SQLITE_ERROR' && [1555,2067].includes(error.errcode)) return res.status(409).json({error:'Já existe um registro com esse identificador, código ou variação.',code:'DUPLICATE_RECORD'});
    if (error.code==='ERR_SQLITE_ERROR' && [275,787,1299].includes(error.errcode)) return res.status(400).json({error:'Os dados não atendem às regras de integridade. Confira os campos.',code:'INTEGRITY_ERROR'});
    next(error);
  });
  return router;
}
