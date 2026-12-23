export const state = { user: null, csrfToken: '', demoMode: false, shop: null, mfaVerified: false };
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
export const money = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number.isSafeInteger(cents) ? cents : 0) / 100);
export const date = value => value ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '';
export const statuses = { created:'Pedido realizado', placed:'Pedido realizado', pending:'Aguardando pagamento', awaiting_payment:'Aguardando pagamento', paid:'Pagamento confirmado', payment_confirmed:'Pagamento confirmado', preparing:'Em preparação', shipped:'Pedido enviado', in_transit:'Em transporte', delivered:'Entregue', payment_failed:'Pagamento recusado', refused:'Pagamento recusado', cancelled:'Cancelado', cancellation_requested:'Cancelamento solicitado', return_requested:'Devolução solicitada', return_received:'Devolução recebida', returned:'Devolvido', refunded:'Estornado', refund_pending:'Estorno em processamento', payment_review:'Pagamento em análise', expired:'Reserva expirada' };
export const statusLabel = status => ({ payment_refused:'Pagamento recusado', charged_back:'Pagamento contestado' }[status] || statuses[status] || status);
export const imageUrl = value => /^\/(assets|media)\/[a-zA-Z0-9._/-]+$/.test(value || '') && !value.includes('..') ? value : '/assets/no-image.svg';

export async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (options.method && options.method !== 'GET') headers.set('X-CSRF-Token', state.csrfToken);
  let response;
  try { response = await fetch(`/api${path}`, { ...options, headers, credentials: 'same-origin' }); }
  catch { throw new Error('A conexão foi interrompida. Confira seu pedido antes de confirmar novamente.'); }
  if (response.status === 204) return {};
  let data;
  try { data = await response.json(); } catch { throw new Error('O servidor enviou uma resposta inesperada. Tente novamente.'); }
  if (data.csrfToken) state.csrfToken = data.csrfToken;
  if (!response.ok) {
    if (data.code === 'CSRF_INVALID') {
      const refreshed = await fetch('/api/session', { credentials: 'same-origin' });
      if (refreshed.ok) Object.assign(state, await refreshed.json());
      data.error = 'Sua sessão foi atualizada. Confira os dados e tente novamente.';
    }
    const error = new Error(data.error || 'Não foi possível concluir esta ação.');
    error.code = data.code;
    error.status = response.status;
    error.fields = data.fields;
    throw error;
  }
  return data;
}
export async function session() {
  Object.assign(state, await api('/session'));
  updateBagCount();
  return state;
}
export const send = (path, body = {}, method = 'POST') => api(path, { method, body: JSON.stringify(body) });
export function toast(message) {
  const node = document.querySelector('#toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { node.hidden = true; }, 4500);
}
export function errorBox(error) { return `<div class="error-message" role="alert">${esc(error.message || error)}${error.fields ? `<ul>${Object.values(error.fields).flat().map(value=>`<li>${esc(value)}</li>`).join('')}</ul>`:''}</div>`; }
export function showFormError(form, error) {
  const node = form.querySelector('[data-error]');
  if (node) { node.innerHTML = errorBox(error); node.scrollIntoView({ block: 'nearest' }); }
  else toast(error.message || error);
}
export async function busy(form, task) {
  if (form.dataset.busy) return;
  form.dataset.busy = 'true';
  const buttons = [...form.querySelectorAll('button[type=submit]')];
  buttons.forEach(button => { button.disabled = true; });
  form.setAttribute('aria-busy', 'true');
  const error = form.querySelector('[data-error]');
  if (error) error.innerHTML = '';
  try { await task(); } catch (err) { showFormError(form, err); }
  finally { buttons.forEach(button => { button.disabled = false; }); delete form.dataset.busy; form.removeAttribute('aria-busy'); }
}
export function cart() {
  try {
    const value = JSON.parse(localStorage.getItem('biare.cart') || '[]');
    if (!Array.isArray(value)) return [];
    return value.filter(item => typeof item.variantId === 'string' && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 20).slice(0, 50);
  } catch { return []; }
}
export function saveCart(items) {
  try { localStorage.setItem('biare.cart', JSON.stringify(items)); } catch { toast('Seu navegador não permitiu salvar a sacola.'); }
  updateBagCount();
}
export function updateBagCount() {
  const count = cart().reduce((sum, item) => sum + item.quantity, 0);
  document.querySelector('#bag-count').textContent = String(count);
  document.querySelector('#bag-link').setAttribute('aria-label', `Sacola de compras, ${count} ${count === 1 ? 'item' : 'itens'}`);
}
export function addToCart(variantId) {
  const items = cart();
  const item = items.find(row => row.variantId === variantId);
  if (item && item.quantity >= 20) throw new Error('O limite é de 20 unidades por variação.');
  if (item) item.quantity += 1; else items.push({ variantId, quantity: 1 });
  saveCart(items);
}
export function navigate(path) {
  history.pushState(null, '', path);
  window.dispatchEvent(new CustomEvent('biare:navigate'));
}
export const breadcrumbs = label => `<nav class="breadcrumbs" aria-label="Localização"><a href="/" data-link>Início</a><span aria-hidden="true">/</span><span>${esc(label)}</span></nav>`;
export const empty = (title, text, action = '<a class="button" href="/colecao" data-link>Explorar a coleção</a>') => `<div class="empty"><h2>${esc(title)}</h2><p>${esc(text)}</p>${action}</div>`;
export function field(label, name, options = {}) {
  const { type = 'text', required = true, value = '', autocomplete = '', max = 200, placeholder = '', help = '', wide = false } = options;
  return `<div class="field${wide ? ' wide' : ''}"><label for="${esc(name)}">${esc(label)}${required ? '' : ' (opcional)'}</label><input id="${esc(name)}" name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" ${required ? 'required' : ''} ${autocomplete ? `autocomplete="${esc(autocomplete)}"` : ''} maxlength="${max}" placeholder="${esc(placeholder)}"${type === 'password' ? ' minlength="12"' : ''}>${help ? `<small>${esc(help)}</small>` : ''}</div>`;
}
export async function confirmAction(title, text) {
  const dialog = document.querySelector('#confirm-dialog');
  document.querySelector('#confirm-title').textContent = title;
  document.querySelector('#confirm-text').textContent = text;
  dialog.returnValue = 'cancel';
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true }));
}
export const icons = {
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  user:'<circle cx="12" cy="8" r="3.5"/><path d="M4 22v-2a8 8 0 0 1 16 0v2"/>',
  bag:'<path d="M5 7h14l1 15H4L5 7Z"/><path d="M8 8V5a4 4 0 0 1 8 0v3"/>',
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  delivery:'<path d="M1 5h13v13H1zM14 10h5l4 5v3h-9"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="19" r="2"/>',
  lock:'<rect x="4" y="10" width="16" height="12" rx="1"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 14v4"/>',
  package:'<path d="m3 7 9-5 9 5v12l-9 4-9-4V7Z M3 7l9 5 9-5M12 12v11M7 4l10 6"/>',
};
export const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${icons[name] || ''}</svg>`;
