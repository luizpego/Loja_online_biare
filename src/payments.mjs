import { createHmac, timingSafeEqual } from 'node:crypto';
import { transaction } from './commerce-schema.mjs';
import { CommerceError, addEvent, addAudit, notify, releaseStock } from './commerce.mjs';

const API = 'https://api.mercadopago.com';
const time = () => new Date().toISOString();

function configured(config) {
  if (config.demoMode || !config.payment?.accessToken || !config.payment?.webhookSecret) throw new CommerceError('Pagamento indisponível: integração com o provedor ainda não configurada.',503,'PAYMENT_UNAVAILABLE');
  if (config.production && config.payment.sandbox !== false) throw new CommerceError('Pagamentos e estornos em produção exigem configuração do provedor em modo live.',503,'PAYMENT_MODE_INVALID');
  if (!config.origin?.startsWith('https://')) throw new CommerceError('A integração de pagamentos requer um endereço HTTPS e webhook público.',503,'HTTPS_REQUIRED');
}
async function provider(config, pathname, options = {}) {
  let response;
  try {
    response = await fetch(`${API}${pathname}`, { ...options, headers: { Authorization: `Bearer ${config.payment.accessToken}`, 'Content-Type':'application/json', ...options.headers }, redirect:'error', signal:AbortSignal.timeout(15000) });
  } catch { throw new CommerceError('O provedor não respondeu. Aguarde a conciliação antes de tentar novamente.',503,'PROVIDER_UNAVAILABLE'); }
  if (!response.ok) throw new CommerceError('O provedor não concluiu a operação. O atendimento precisa verificar o pagamento.',502,'PROVIDER_ERROR');
  return response.json();
}

export async function createPayment(db, config, orderId) {
  configured(config);
  const order = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  if (!order || order.status !== 'awaiting_payment' || order.expires_at <= time()) throw new CommerceError('Este pedido não está disponível para pagamento.',409,'ORDER_NOT_PAYABLE');
  const existing = db.prepare('SELECT * FROM payments WHERE order_id=?').get(orderId);
  if (existing?.checkout_url) return existing.checkout_url;
  if (existing) throw new CommerceError('A criação do pagamento está em conciliação. Não confirme outra cobrança.',409,'PAYMENT_RECONCILIATION_REQUIRED');
  // A intenção persistida impede criar outra preferência após timeout de resultado desconhecido.
  db.prepare("INSERT INTO payments(order_id,state,updated_at) VALUES (?,'creating',?)").run(orderId,time());
  let result;
  try {
    result = await provider(config,'/checkout/preferences',{method:'POST',headers:{'X-Idempotency-Key':orderId},body:JSON.stringify({
      external_reference:orderId,
      items:[{id:orderId,title:`Biarê · pedido ${orderId.slice(0,8)}`,quantity:1,currency_id:'BRL',unit_price:order.total_cents/100}],
      notification_url:`${config.origin}/api/payments/webhook`,
      back_urls:{success:`${config.origin}/pedidos/${orderId}`,failure:`${config.origin}/pedidos/${orderId}`,pending:`${config.origin}/pedidos/${orderId}`},
      expires:true,expiration_date_from:order.created_at,expiration_date_to:order.expires_at,
      statement_descriptor:'BIARE'
    })});
    const url = new URL(result.init_point);
    if (url.protocol !== 'https:' || url.username || url.password || !['www.mercadopago.com.br','www.mercadopago.com','mercadopago.com.br','mercadopago.com'].includes(url.hostname) || typeof result.id !== 'string') throw new Error('Unexpected checkout response');
    db.prepare("UPDATE payments SET preference_id=?,checkout_url=?,state='pending',updated_at=? WHERE order_id=?").run(result.id,url.href,time(),orderId);
    return url.href;
  } catch (error) {
    db.prepare("UPDATE payments SET state='reconciliation_required',updated_at=? WHERE order_id=?").run(time(),orderId);
    notify(db,orderId,'payment_reconciliation','A criação do checkout exige conciliação com o provedor antes de uma nova tentativa.');
    if (error instanceof CommerceError) throw error;
    throw new CommerceError('Resposta de pagamento inesperada. O atendimento precisa conciliar a operação.',502,'PAYMENT_RECONCILIATION_REQUIRED');
  }
}

export function validateWebhookSignature({ secret, signature, requestId, dataId, now = Date.now() }) {
  if (!secret || typeof signature !== 'string' || typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(requestId) || typeof dataId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(dataId)) return false;
  const fields = Object.fromEntries(signature.split(',').map(part => part.trim().split('=')));
  if (!/^\d{10,13}$/.test(fields.ts || '') || !/^[0-9a-f]{64}$/.test(fields.v1 || '')) return false;
  const milliseconds = fields.ts.length <= 10 ? Number(fields.ts) * 1000 : Number(fields.ts);
  if (Math.abs(now - milliseconds) > 5 * 60 * 1000) return false;
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${fields.ts};`;
  const digest = createHmac('sha256',secret).update(manifest).digest();
  return timingSafeEqual(digest,Buffer.from(fields.v1,'hex'));
}

export function applyProviderPayment(db, config, payment) {
  if (!payment || !/^\d+$/.test(String(payment.id)) || typeof payment.external_reference !== 'string') throw new CommerceError('Resposta de pagamento inválida.',400);
  return transaction(db, () => {
    const order = db.prepare('SELECT * FROM orders WHERE id=?').get(payment.external_reference);
    if (!order) throw new CommerceError('Referência de pedido não encontrada.',404);
    const amount = String(payment.transaction_amount);
    const parts=amount.split('.');
    const [whole,fraction='']=parts;
    if (parts.length>2 || !/^\d{1,12}$/.test(whole) || (parts.length===2 && !/^\d{1,2}$/.test(fraction))) throw new CommerceError('Valor de pagamento inválido.',409,'PAYMENT_MISMATCH');
    const cents = Number(whole)*100 + Number(fraction.padEnd(2,'0'));
    if (!Number.isSafeInteger(cents) || cents !== order.total_cents || payment.currency_id !== 'BRL' || typeof payment.live_mode !== 'boolean' || payment.live_mode !== (config.payment.sandbox === false)) throw new CommerceError('Pagamento divergente do pedido. Exige conciliação.',409,'PAYMENT_MISMATCH');
    const paymentId = String(payment.id);
    const current = db.prepare('SELECT * FROM payments WHERE order_id=?').get(order.id);
    if (!current) throw new CommerceError('Intenção de pagamento não encontrada.',409,'PAYMENT_MISMATCH');
    const status = String(payment.status);
    if (!['approved','rejected','cancelled','pending','in_process','refunded','charged_back'].includes(status)) return {ignored:true};
    const inserted = db.prepare('INSERT OR IGNORE INTO payment_events VALUES (?,?,?,?)').run(paymentId,status,order.id,time());
    if (!inserted.changes) return {duplicate:true};
    if (current.provider_payment_id && current.provider_payment_id !== paymentId) {
      notify(db,order.id,'duplicate_payment','Outro pagamento foi encontrado para o pedido. A conciliação e eventual estorno precisam ser tratados pelo atendimento.');
      return { ignored:true, review:true };
    }
    // Notificações fora de ordem não podem regredir uma confirmação financeira.
    if ((['approved','refund_requested','refunded','charged_back'].includes(current.state) && ['pending','in_process','rejected','cancelled'].includes(status)) || (['refund_requested','refunded','charged_back'].includes(current.state) && status==='approved')) return {ignored:true};
    db.prepare('UPDATE payments SET provider_payment_id=?,state=?,updated_at=? WHERE order_id=?').run(paymentId,status,time(),order.id);
    if (status === 'approved') {
      if (order.status === 'awaiting_payment' && !order.stock_released && order.expires_at > time()) {
        db.prepare("UPDATE orders SET status='payment_confirmed',updated_at=? WHERE id=?").run(time(),order.id);
        addEvent(db,order.id,'payment_confirmed','Pagamento confirmado pelo provedor.');
        notify(db,order.id,'payment_confirmed','Pagamento confirmado. Pedido disponível para preparação.');
      } else if (!['payment_confirmed','preparing','shipped','in_transit','delivered','cancellation_requested','return_requested','return_received','refunded'].includes(order.status)) {
        db.prepare("UPDATE orders SET status='payment_review',updated_at=? WHERE id=?").run(time(),order.id);
        addEvent(db,order.id,'payment_review','Pagamento recebido após alteração do pedido. O atendimento está verificando a operação.');
        notify(db,order.id,'payment_review','Pagamento aprovado após liberação ou expiração de estoque. Não despachar; conciliar e estornar pelo provedor.');
      }
    } else if (['rejected','cancelled'].includes(status) && order.status === 'awaiting_payment') {
      releaseStock(db,order);
      db.prepare("UPDATE orders SET status='payment_refused',updated_at=? WHERE id=?").run(time(),order.id);
      addEvent(db,order.id,'payment_refused','Pagamento não aprovado pelo provedor. Nenhuma entrega será iniciada.');
    } else if (['refunded','charged_back'].includes(status)) {
      // Estoque físico expedido só retorna após recebimento da devolução.
      if (['awaiting_payment','payment_confirmed','preparing','cancelled','expired','cancellation_requested','payment_review'].includes(order.status)) releaseStock(db,order);
      db.prepare('UPDATE orders SET status=?,updated_at=? WHERE id=?').run(status,time(),order.id);
      addEvent(db,order.id,status,status==='refunded'?'Estorno confirmado pelo provedor.':'Contestação de pagamento registrada pelo provedor.');
      notify(db,order.id,status,'Atualização financeira confirmada pelo provedor.');
    }
    addAudit(db,null,'payment.provider_update',order.id,{status:order.status},{paymentId,status});
    return {processed:true};
  });
}

export async function receiveWebhook(db, config, req) {
  configured(config);
  const dataId = req.query?.['data.id'];
  if (!validateWebhookSignature({secret:config.payment.webhookSecret,signature:req.get('x-signature'),requestId:req.get('x-request-id'),dataId})) throw new CommerceError('Assinatura de notificação inválida.',401,'INVALID_SIGNATURE');
  if (req.body?.type !== 'payment') return {ignored:true};
  if (String(req.body?.data?.id) !== dataId || !/^\d+$/.test(dataId)) throw new CommerceError('Notificação inconsistente.',400,'INVALID_WEBHOOK');
  const payment = await provider(config,`/v1/payments/${encodeURIComponent(dataId)}`);
  return applyProviderPayment(db,config,payment);
}

export async function refundPayment(db,config,orderId,actorId) {
  configured(config);
  const order=db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  const payment=db.prepare('SELECT * FROM payments WHERE order_id=?').get(orderId);
  if (!order || !payment?.provider_payment_id || !['cancellation_requested','return_received','payment_review'].includes(order.status)) throw new CommerceError('Pedido não está disponível para estorno.',409);
  if (['refund_requested','refunded'].includes(payment.state)) return {pending:true};
  db.prepare("UPDATE payments SET state='refund_requested',updated_at=? WHERE order_id=?").run(time(),orderId);
  try {
    await provider(config,`/v1/payments/${encodeURIComponent(payment.provider_payment_id)}/refunds`,{method:'POST',headers:{'X-Idempotency-Key':`refund-${orderId}`},body:'{}'});
    addAudit(db,actorId,'payment.refund_requested',orderId,null,{providerPaymentId:payment.provider_payment_id});
    notify(db,orderId,'refund_requested','Estorno solicitado ao provedor. Aguardando confirmação financeira.');
    return {pending:true};
  } catch (error) {
    notify(db,orderId,'refund_reconciliation','Verificar resultado do estorno no provedor antes de repetir a operação.');
    throw error;
  }
}
