import { api, send, state, esc, money, cart, saveCart, toast, navigate, empty } from './core.js';

const storageKey = 'biare.checkout.attempt';
export function pendingAttempt() {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    return value?.userId === state.user?.id && typeof value.payload?.idempotencyKey === 'string' ? value : null;
  } catch { return null; }
}
export function clearAttempt() { sessionStorage.removeItem(storageKey); }
export function rememberAttempt(payload) {
  const attempt = { userId: state.user.id, payload };
  sessionStorage.setItem(storageKey, JSON.stringify(attempt));
  return attempt;
}
function finishAttempt(order, attempt) {
  if (JSON.stringify(cart()) === JSON.stringify(attempt.payload.items)) saveCart([]);
  clearAttempt();
  toast('Pedido localizado. Confira o andamento e os valores.');
  navigate(`/pedidos/${encodeURIComponent(order.id)}`);
}
export async function submitAttempt(attempt) {
  try {
    const { order } = await send('/orders', attempt.payload);
    finishAttempt(order, attempt);
  } catch (error) {
    // Uma falha de rede pode ocorrer após o commit. A chave e o conteúdo ficam preservados.
    if (error.status && error.status < 500 && error.code !== 'IDEMPOTENCY_CONFLICT') clearAttempt();
    if (error.code === 'QUOTE_CHANGED') { toast(error.message); navigate('/checkout'); }
    throw error;
  }
}
export async function recoveryPage() {
  const attempt = pendingAttempt();
  if (!attempt) return null;
  try {
    const { order } = await api(`/orders/attempt/${encodeURIComponent(attempt.payload.idempotencyKey)}`);
    if (JSON.stringify(cart()) === JSON.stringify(attempt.payload.items)) saveCart([]);
    clearAttempt();
    return `<div class="page-wrap"><h1 class="page-title">Seu pedido foi localizado.</h1>${empty('A confirmação anterior foi registrada', 'Confira o pedido antes de iniciar uma nova compra.', `<a class="button" href="/pedidos/${encodeURIComponent(order.id)}" data-link>Ver pedido ${esc(order.id.slice(0,8))}</a>`)}</div>`;
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  return `<div class="page-wrap"><h1 class="page-title">Vamos retomar sua confirmação.</h1><p class="page-lead">A resposta de uma tentativa anterior não foi recebida. Para evitar pedidos duplicados, a próxima confirmação usará exatamente os produtos, endereço e chave daquela tentativa.</p><div class="notice">Total revisado na tentativa anterior: ${money(attempt.payload.expectedTotalCents)}. O servidor verificará novamente os valores e o estoque.</div><form id="recover-attempt-form"><div data-error></div><button class="button" type="submit">Localizar ou retomar o pedido anterior</button></form><a href="/pedidos" class="text-button" data-link>Consultar meus pedidos</a></div>`;
}
