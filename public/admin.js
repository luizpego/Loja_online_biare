import { api, send, state, esc, money, date, field, busy, toast, navigate, confirmAction, empty } from './core.js';

const tabs = [['summary','Visão geral'],['products','Produtos'],['categories','Categorias'],['coupons','Cupons'],['orders','Pedidos'],['notifications','Notificações'],['customers','Clientes'],['audit','Auditoria']];
const labels = { awaiting_payment:'Aguardando pagamento',payment_confirmed:'Pagamento confirmado',preparing:'Em preparação',shipped:'Enviado',in_transit:'Em transporte',delivered:'Entregue',cancelled:'Cancelado',cancellation_requested:'Cancelamento solicitado',return_requested:'Devolução solicitada',return_received:'Devolução recebida',refunded:'Estornado',charged_back:'Pagamento contestado',payment_review:'Conciliação necessária',payment_refused:'Pagamento recusado',expired:'Pagamento expirado' };
const stageOptions = { payment_confirmed:['preparing'],preparing:['shipped'],shipped:['in_transit'],in_transit:['delivered'],delivered:['return_requested'],cancellation_requested:['preparing'],return_requested:['return_received'],refunded:['return_received'],charged_back:['return_received'] };
let productCache = [];
let categoryCache = [];
let orderCache = [];
let variantSequence = 0;
const heading = (title, action = '') => `<div class="admin-title"><h2>${esc(title)}</h2>${action}</div>`;
const button = (text, action, id = '', extra = '') => `<button type="button" class="button secondary small" data-admin-action="${esc(action)}" data-id="${esc(id)}" ${extra}>${esc(text)}</button>`;
const table = (caption, columns, rows) => `<div class="table-scroll"><table><caption class="sr-only">${esc(caption)}</caption><thead><tr>${columns.map(column => `<th scope="col">${esc(column)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const checked = value => value ? ' checked' : '';
const formError = '<div data-error></div>';
const priceInput = cents => cents == null ? '' : `${Math.floor(cents / 100)},${String(cents % 100).padStart(2,'0')}`;
const tabPath = tab => `/admin?${new URLSearchParams({tab})}`;
const refresh = tab => navigate(tabPath(tab));

function parseCents(value, optional = false) {
  const text = String(value || '').trim();
  if (optional && !text) return null;
  if (!/^\d{1,7}(?:[,.]\d{1,2})?$/.test(text)) throw new Error('Informe o preço em reais, sem separador de milhar, por exemplo 129,90.');
  const [whole,fraction = ''] = text.replace(',','.').split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2,'0'));
  if (!Number.isSafeInteger(cents) || cents > 100000000) throw new Error('O preço ultrapassa o limite permitido.');
  return cents;
}

function numberInput(label, name, value, min, max) {
  return `<div class="field"><label for="${esc(name)}">${esc(label)}</label><input id="${esc(name)}" name="${esc(name)}" type="number" inputmode="numeric" min="${min}" max="${max}" step="1" required value="${esc(value)}"></div>`;
}

function variantRow(variant = {}) {
  const index = ++variantSequence;
  return `<div class="address-card" data-variant-row data-variant-id="${esc(variant.id || '')}"><div class="field-grid"><div class="field"><label for="variant-size-${index}">Tamanho</label><input id="variant-size-${index}" data-variant="size" required maxlength="30" value="${esc(variant.size || '')}" placeholder="P, M, G ou único"></div><div class="field"><label for="variant-color-${index}">Cor</label><input id="variant-color-${index}" data-variant="color" required maxlength="60" value="${esc(variant.color || '')}"></div><div class="field"><label for="variant-stock-${index}">Estoque disponível</label><input id="variant-stock-${index}" data-variant="stock" type="number" inputmode="numeric" min="0" max="1000000" step="1" required value="${esc(variant.stock ?? 0)}"></div><label class="check-label"><input type="checkbox" data-variant="active"${checked(variant.active !== false)}>Variação ativa</label></div><button class="text-button" type="button" data-admin-action="remove-variant">Remover variação</button></div>`;
}

function productForm(product) {
  const editing = Boolean(product?.id);
  const value = product || { active:true,featured:false,images:[],variants:[{size:'',color:'',stock:0,active:true}] };
  return `${heading(editing ? 'Editar produto' : 'Cadastrar produto',button('Voltar aos produtos','tab','products'))}<form class="admin-form" id="admin-product-form" data-id="${esc(value.id || '')}">${formError}<div class="field-grid">${field('Nome do produto','name',{value:value.name || '',max:180})}${field('Endereço do produto (slug)','slug',{value:value.slug || '',max:180,help:'Use letras minúsculas, números e hífens.'})}<div class="field"><label for="category">Categoria</label><select name="category" id="category" required><option value="">Selecione</option>${categoryCache.filter(item => item.active).map(item => `<option value="${esc(item.slug)}"${item.slug === value.category ? ' selected' : ''}>${esc(item.name)}</option>`).join('')}</select></div>${field('Preço em reais','price',{value:priceInput(value.priceCents),placeholder:'129,90',max:12})}${field('Preço anterior em reais','compareAt',{value:priceInput(value.compareAtCents),required:false,placeholder:'199,90',max:12})}<div class="field wide"><label for="description">Descrição e características</label><textarea name="description" id="description" required maxlength="8000">${esc(value.description || '')}</textarea></div></div><div class="field"><label for="images">Imagens — um caminho por linha</label><textarea name="images" id="images" maxlength="4000" placeholder="/media/arquivo.webp">${esc(value.images.join('\n'))}</textarea><small>Envie as fotos abaixo. É possível reordenar ou remover os caminhos. Até dez imagens por produto.</small></div><div class="field"><label for="admin-image-upload">Enviar foto do produto</label><input type="file" id="admin-image-upload" data-admin-upload accept="image/jpeg,image/png,image/webp"><small>JPEG, PNG ou WebP. Limite de 8 MB; a imagem será validada e convertida no servidor.</small><p id="admin-upload-status" role="status"></p></div><div class="button-row"><label class="check-label"><input name="active" type="checkbox"${checked(value.active)}>Produto ativo</label><label class="check-label"><input name="featured" type="checkbox"${checked(value.featured)}>Destaque na vitrine</label></div><h3>Variações e estoque</h3><p class="small-text muted">Informe o estoque disponível para novas compras. A remoção de variações preserva o histórico de pedidos.</p><div id="admin-variants">${value.variants.map(variantRow).join('')}</div>${button('Adicionar variação','add-variant')}<div class="button-row"><button type="submit" class="button">${editing ? 'Salvar alterações' : 'Cadastrar produto'}</button>${button('Cancelar','tab','products')}</div></form>`;
}

async function summaryTab() {
  const report = await api('/admin/summary');
  return `${heading('Visão geral')}<div class="metrics">${[['Vendas confirmadas',money(report.revenueCents)],['Pedidos pagos',report.paidOrders],['Todos os pedidos',report.orders],['Produtos ativos',report.products],['Variações com até 3 unidades',report.lowStock],['Notificações não lidas',report.unread]].map(([label,value]) => `<div class="metric"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('')}</div><p class="notice">Os valores refletem os estados atuais dos pedidos. Não substituem conciliação do provedor nem relatórios contábeis.</p><div class="button-row">${button('Gerenciar pedidos','tab','orders')}${button('Ver notificações','tab','notifications')}</div><details><summary>Permissões administrativas</summary><p>Contas administrativas exigem autenticação multifator. A criação é realizada pelo responsável técnico com <code>npm run admin:create</code> no servidor. Alteração de funções pelo navegador está desativada.</p></details>`;
}

async function productsTab(query) {
  const [products,categories] = await Promise.all([api('/admin/products'),api('/admin/categories')]);
  productCache = products.products; categoryCache = categories.categories;
  if (query.has('edit')) {
    const id = query.get('edit');
    if (id === 'new') return productForm(null);
    const product = productCache.find(item => item.id === id);
    if (!product) throw new Error('Produto não encontrado. Volte à lista e tente novamente.');
    return productForm(product);
  }
  const header = heading('Produtos',button('Cadastrar produto','new-product'));
  if (!productCache.length) return header + empty('Nenhum produto cadastrado','Cadastre uma categoria e depois seu primeiro produto.',button('Cadastrar produto','new-product'));
  return header + table('Produtos cadastrados',['Produto','Categoria','Preço','Estoque disponível','Situação','Ações'],productCache.map(product => `<tr><td class="wrap">${esc(product.name)}</td><td>${esc(product.categoryName || product.category)}</td><td>${money(product.priceCents)}</td><td>${product.variants.filter(variant => variant.active).reduce((sum,variant) => sum + variant.stock,0)}</td><td>${product.active ? 'Ativo' : 'Inativo'}</td><td><div class="button-row">${button('Editar','edit-product',product.id)}${product.active ? button('Desativar','disable-product',product.id) : ''}</div></td></tr>`));
}

async function categoriesTab() {
  const {categories} = await api('/admin/categories'); categoryCache = categories;
  return `${heading('Categorias')}<details><summary>Cadastrar categoria</summary><form id="admin-category-form" class="admin-form">${formError}<div class="field-grid">${field('Nome da categoria','name',{max:100})}${field('Endereço (slug)','slug',{max:100,help:'Letras minúsculas, números e hífens.'})}<div class="field"><label for="parentId">Categoria principal (opcional)</label><select id="parentId" name="parentId"><option value="">Nenhuma — categoria principal</option>${categories.filter(item=>item.active).map(item=>`<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('')}</select></div></div><button class="button" type="submit">Cadastrar categoria</button></form></details>${categories.length ? categories.map(category => `<form id="category-${esc(category.id)}" class="admin-category-edit admin-list-row" data-id="${esc(category.id)}"><div>${field('Nome da categoria','category-name-'+category.id,{value:category.name,max:100})}<p class="small-text muted">${esc(category.slug)}${category.parentId ? ' · Subcategoria' : ''}</p><label class="check-label"><input name="active" type="checkbox"${checked(category.active)}>Categoria ativa</label>${formError}</div><button class="button secondary small" type="submit">Salvar</button></form>`).join('') : '<p class="notice">Nenhuma categoria cadastrada.</p>'}`;
}

async function couponsTab() {
  const {coupons} = await api('/admin/coupons');
  return `${heading('Cupons')}<details><summary>Cadastrar cupom</summary><form id="admin-coupon-form" class="admin-form">${formError}<div class="field-grid">${field('Código do cupom','code',{max:40,help:'Use letras maiúsculas, números, hífen ou sublinhado.'})}${numberInput('Desconto (%)','percent',10,1,100)}${field('Compra mínima em reais','minPrice',{value:'0,00',max:12})}${numberInput('Limite total de usos','maxUses',1,1,1000000)}${field('Expira em (horário local)','expiresAt',{type:'datetime-local',max:30})}</div><button class="button" type="submit">Cadastrar cupom</button></form></details>${coupons.length ? table('Cupons',['Código','Desconto','Compra mínima','Uso','Expiração','Situação','Ação'],coupons.map(coupon => `<tr><td>${esc(coupon.code)}</td><td>${coupon.percent}%</td><td>${money(coupon.minCents)}</td><td>${coupon.uses} / ${coupon.maxUses}</td><td>${esc(date(coupon.expiresAt))}</td><td>${coupon.active ? 'Ativo' : 'Inativo'}</td><td>${coupon.active ? button('Desativar','disable-coupon',coupon.id) : '—'}</td></tr>`)) : '<p class="notice">Nenhum cupom cadastrado.</p>'}`;
}

function orderDetail(order) {
  const address = order.deliveryAddress || {};
  const next = stageOptions[order.status] || [];
  const refundable = ['cancellation_requested','return_received','payment_review'].includes(order.status);
  return `<details><summary>Pedido ${esc(order.id.slice(0,8))} · ${esc(labels[order.status] || order.status)} · ${money(order.totalCents)}</summary><p class="small-text">Registrado em ${esc(date(order.createdAt))}. Referência: ${esc(order.id)}.</p>${order.paymentStatus ? `<p class="small-text">Pagamento no provedor: ${esc(order.paymentStatus)}.</p>` : ''}${table('Itens do pedido',['Produto','Variação','Quantidade','Preço unitário'],order.items.map(item=>`<tr><td class="wrap">${esc(item.name)}</td><td>${esc(item.size)} · ${esc(item.color)}</td><td>${item.quantity}</td><td>${money(item.unitPriceCents)}</td></tr>`))}<p class="notice">Entrega: ${esc(address.recipient || address.name || '')}<br>${esc([address.street,address.number,address.complement,address.neighborhood,address.city,address.state,address.postalCode || address.postal_code].filter(Boolean).join(', '))}</p><p>Subtotal ${money(order.subtotalCents)} · Desconto ${money(order.discountCents)} · Frete ${money(order.shippingCents)}</p>${next.length ? `<form class="admin-order-stage admin-form" data-id="${esc(order.id)}">${formError}<div class="field-grid"><div class="field"><label for="stage-${esc(order.id)}">Próxima etapa</label><select id="stage-${esc(order.id)}" name="status">${next.map(status=>`<option value="${esc(status)}">${esc(labels[status] || status)}</option>`).join('')}</select></div>${field('Código real de rastreamento','tracking-'+order.id,{required:false,value:order.trackingCode || '',max:100,help:'Obrigatório ao marcar como enviado.'})}${field('Previsão real de entrega','estimate-'+order.id,{type:'date',required:false,value:order.estimatedDelivery || '',max:10})}${field('Mensagem para a cliente','message-'+order.id,{required:false,max:500})}</div><button class="button secondary" type="submit">Atualizar etapa</button></form>` : '<p class="small-text muted">Esta etapa não permite avanço manual. Mudanças financeiras dependem do provedor.</p>'}${refundable ? `<div class="button-row">${button('Solicitar estorno integral','refund-order',order.id)}</div><p class="small-text muted">O estorno será solicitado ao provedor. Só será concluído após confirmação financeira.</p>` : ''}<h3>Histórico</h3><ol class="timeline">${order.events.map(event=>`<li class="done">${esc(event.message)}<time>${esc(date(event.createdAt))}</time></li>`).join('')}</ol></details>`;
}

async function ordersTab() {
  const {orders} = await api('/admin/orders'); orderCache = orders;
  return `${heading('Pedidos')}${orders.length ? orders.map(orderDetail).join('') : '<p class="notice">Nenhum pedido registrado.</p>'}`;
}

async function notificationsTab() {
  const {notifications} = await api('/admin/notifications');
  return `${heading('Notificações')}${notifications.length ? notifications.map(notification=>`<div class="admin-list-row"><div><p>${notification.readAt ? '' : '<strong>Nova · </strong>'}${esc(notification.message)}</p><p class="small-text muted">${esc(date(notification.createdAt))}${notification.orderId ? ` · Pedido ${esc(notification.orderId.slice(0,8))}` : ''}</p></div>${notification.readAt ? '<span class="small-text muted">Lida</span>' : button('Marcar como lida','read-notification',notification.id)}</div>`).join('') : '<p class="notice">Nenhuma notificação disponível.</p>'}`;
}

async function customersTab() {
  const {customers} = await api('/admin/customers');
  return `${heading('Clientes')}<p class="page-lead">Somente informações necessárias ao atendimento. Senhas e segredos de autenticação não são disponibilizados.</p>${customers.length ? table('Clientes',['Nome','E-mail','Cadastro','Pedidos'],customers.map(customer=>`<tr><td class="wrap">${esc(customer.name)}</td><td>${esc(customer.email)}</td><td>${esc(date(customer.createdAt))}</td><td>${customer.orders}</td></tr>`)) : '<p class="notice">Nenhuma cliente cadastrada.</p>'}`;
}

async function auditTab() {
  const {events} = await api('/admin/audit');
  return `${heading('Auditoria')}<p class="page-lead">Últimas alterações comerciais. Os registros são somente para consulta.</p>${events.length ? events.map(event=>`<details><summary>${esc(date(event.createdAt))} · ${esc(event.operation)}</summary><p class="small-text">Responsável: ${esc(event.actorId || 'Integração do provedor')}<br>Referência: ${esc(event.target)}</p><h3>Antes</h3><pre class="code-block">${esc(formatAudit(event.beforeJson))}</pre><h3>Depois</h3><pre class="code-block">${esc(formatAudit(event.afterJson))}</pre></details>`).join('') : '<p class="notice">Nenhuma alteração comercial registrada.</p>'}`;
}
function formatAudit(value) { if (!value) return 'Sem dados.'; try { return JSON.stringify(JSON.parse(value),null,2); } catch { return String(value); } }

export async function adminPage() {
  if (!state.user || state.user.role !== 'admin' || !state.mfaVerified) return `<div class="page-wrap"><h1 class="page-title">Administração Biarê</h1>${empty('Acesso restrito','Entre com uma conta administrativa e o código do autenticador.','<a class="button" href="/conta?next=%2Fadmin" data-link>Entrar na conta administrativa</a>')}</div>`;
  const query = new URLSearchParams(location.search);
  const selected = tabs.some(([key]) => key === query.get('tab')) ? query.get('tab') : 'summary';
  const renderers = { summary:summaryTab,products:()=>productsTab(query),categories:categoriesTab,coupons:couponsTab,orders:ordersTab,notifications:notificationsTab,customers:customersTab,audit:auditTab };
  const content = await renderers[selected]();
  return `<div class="page-wrap"><h1 class="page-title">Administração</h1><p class="page-lead">Biarê · ${esc(state.user.name)}${state.demoMode ? ' · Ambiente de demonstração' : ''}</p><div class="admin-layout"><nav class="admin-nav" aria-label="Administração">${tabs.map(([key,label])=>`<button type="button" data-admin-action="tab" data-id="${esc(key)}"${selected === key ? ' class="active" aria-current="page"' : ''}>${esc(label)}</button>`).join('')}</nav><section aria-label="${esc(tabs.find(([key])=>key===selected)[1])}">${content}</section></div></div>`;
}

export async function handleAdminClick(event) {
  const target = event.target.closest('[data-admin-action]');
  if (!target || location.pathname !== '/admin') return;
  const action = target.dataset.adminAction;
  const id = target.dataset.id;
  if (action === 'tab') return refresh(id);
  if (action === 'new-product') return navigate('/admin?tab=products&edit=new');
  if (action === 'edit-product') return navigate(`/admin?${new URLSearchParams({tab:'products',edit:id})}`);
  if (action === 'add-variant') { document.querySelector('#admin-variants').insertAdjacentHTML('beforeend',variantRow()); return; }
  if (action === 'remove-variant') {
    const row = target.closest('[data-variant-row]');
    if (document.querySelectorAll('[data-variant-row]').length <= 1) throw new Error('Mantenha ao menos uma variação no produto.');
    if (row.dataset.variantId && !await confirmAction('Remover variação?','A variação será desativada ao salvar o produto. Pedidos anteriores serão preservados.')) return;
    row.remove(); return;
  }
  if (action === 'disable-product') {
    if (!await confirmAction('Desativar produto?','O produto sairá do catálogo. O histórico de pedidos será preservado.')) return;
    target.disabled = true;
    try { await send(`/admin/products/${encodeURIComponent(id)}`,{confirm:true},'DELETE'); toast('Produto desativado.'); refresh('products'); } finally { target.disabled = false; }
  }
  if (action === 'disable-coupon') {
    if (!await confirmAction('Desativar cupom?','O cupom não poderá ser utilizado em novas compras.')) return;
    target.disabled = true;
    try { await send(`/admin/coupons/${encodeURIComponent(id)}`,{confirm:true},'DELETE'); toast('Cupom desativado.'); refresh('coupons'); } finally { target.disabled = false; }
  }
  if (action === 'read-notification') {
    target.disabled = true;
    try { await send(`/admin/notifications/${encodeURIComponent(id)}/read`); refresh('notifications'); } finally { target.disabled = false; }
  }
  if (action === 'refund-order') {
    const order = orderCache.find(item=>item.id===id);
    if (!await confirmAction('Solicitar estorno integral?',`Será solicitado ao provedor o estorno de ${money(order?.totalCents)}. A conclusão depende da confirmação financeira.`)) return;
    target.disabled = true;
    try { await send(`/admin/orders/${encodeURIComponent(id)}/refund`,{confirm:true}); toast('Estorno solicitado. Aguarde confirmação do provedor.'); refresh('orders'); } finally { target.disabled = false; }
  }
}

export function handleAdminSubmit(event) {
  const form = event.target;
  if (location.pathname !== '/admin' || !form.matches('#admin-product-form,#admin-category-form,.admin-category-edit,#admin-coupon-form,.admin-order-stage')) return;
  event.preventDefault();
  busy(form,async()=>{
    const data = new FormData(form);
    if (form.id === 'admin-product-form') {
      if (form.dataset.uploading) throw new Error('Aguarde a conclusão do envio da imagem.');
      const variants = [...form.querySelectorAll('[data-variant-row]')].map(row=>({ ...(row.dataset.variantId ? {id:row.dataset.variantId} : {}),size:row.querySelector('[data-variant="size"]').value.trim(),color:row.querySelector('[data-variant="color"]').value.trim(),stock:Number(row.querySelector('[data-variant="stock"]').value),active:row.querySelector('[data-variant="active"]').checked }));
      if (variants.some(variant=>!Number.isSafeInteger(variant.stock) || variant.stock<0)) throw new Error('Informe um estoque inteiro válido para todas as variações.');
      const images = String(data.get('images') || '').split(/\r?\n/).map(value=>value.trim()).filter(Boolean);
      if (images.length > 10) throw new Error('Use até dez imagens por produto.');
      const payload = {name:String(data.get('name')).trim(),slug:String(data.get('slug')).trim(),description:String(data.get('description')).trim(),category:data.get('category'),priceCents:parseCents(data.get('price')),compareAtCents:parseCents(data.get('compareAt'),true),images,active:data.has('active'),featured:data.has('featured'),variants};
      const id = form.dataset.id;
      const original = productCache.find(product=>product.id===id);
      const deactivating = original?.active && !payload.active;
      const disablingVariants = original?.variants.some(before=>before.active && !variants.some(after=>after.id===before.id && after.active));
      if ((deactivating || disablingVariants) && !await confirmAction('Confirmar desativação?','O produto ou as variações desativadas deixarão de aceitar novas compras. Pedidos anteriores serão preservados.')) return;
      await send(id ? `/admin/products/${encodeURIComponent(id)}` : '/admin/products',payload,id ? 'PUT':'POST');
      toast(id ? 'Produto atualizado.' : 'Produto cadastrado.'); refresh('products');
    } else if (form.id === 'admin-category-form') {
      await send('/admin/categories',{name:String(data.get('name')).trim(),slug:String(data.get('slug')).trim(),parentId:data.get('parentId') || null});
      toast('Categoria cadastrada.'); refresh('categories');
    } else if (form.matches('.admin-category-edit')) {
      const id = form.dataset.id;
      const active = data.has('active');
      const original = categoryCache.find(item=>item.id===id);
      if (!active && original?.active && !await confirmAction('Desativar categoria?','Os produtos desta categoria sairão do catálogo até sua reativação.')) return;
      await send(`/admin/categories/${encodeURIComponent(id)}`,{name:String(data.get('category-name-'+id)).trim(),active},'PATCH');
      toast('Categoria atualizada.'); refresh('categories');
    } else if (form.id === 'admin-coupon-form') {
      const expires = new Date(String(data.get('expiresAt')));
      if (Number.isNaN(expires.getTime()) || expires <= new Date()) throw new Error('Informe uma data de expiração futura.');
      await send('/admin/coupons',{code:String(data.get('code')).trim().toUpperCase(),percent:Number(data.get('percent')),minCents:parseCents(data.get('minPrice')),maxUses:Number(data.get('maxUses')),expiresAt:expires.toISOString()});
      toast('Cupom cadastrado.'); refresh('coupons');
    } else if (form.matches('.admin-order-stage')) {
      const id = form.dataset.id; const status = String(data.get('status'));
      const trackingCode = String(data.get('tracking-'+id) || '').trim();
      if (status === 'shipped' && !trackingCode) throw new Error('Informe o código real de rastreamento para registrar o envio.');
      if (!await confirmAction('Atualizar andamento do pedido?',`A cliente visualizará a etapa “${labels[status] || status}”. Confirme apenas informações reais.`)) return;
      await send(`/admin/orders/${encodeURIComponent(id)}/status`,{status,trackingCode,estimatedDelivery:String(data.get('estimate-'+id) || ''),message:String(data.get('message-'+id) || '').trim(),confirm:true});
      toast('Andamento do pedido atualizado.'); refresh('orders');
    }
  });
}

export function handleAdminChange(event) {
  const input = event.target;
  if (!input.matches('[data-admin-upload]') || !input.files?.length) return;
  const form = input.closest('form');
  if (form.dataset.busy) { toast('Aguarde a operação em andamento antes de enviar outra imagem.'); input.value=''; return; }
  const status = form.querySelector('#admin-upload-status');
  const images = form.querySelector('[name="images"]');
  const paths = images.value.split(/\r?\n/).filter(value=>value.trim());
  if (paths.length >= 10) { toast('Use até dez imagens por produto.'); input.value=''; return; }
  if (input.files[0].size > 8*1024*1024) { toast('A imagem deve ter até 8 MB.'); input.value=''; return; }
  const payload = new FormData(); payload.append('image',input.files[0]);
  form.dataset.uploading = 'true'; status.textContent='Enviando e validando imagem…';
  busy(form,async()=>{
    try {
      const result = await api('/admin/images',{method:'POST',body:payload});
      images.value=[...images.value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean),result.url].join('\n');
      status.textContent='Imagem enviada. Salve o produto para associar a foto.';
    } catch(error) { status.textContent='O envio não foi concluído.'; throw error; }
    finally { delete form.dataset.uploading; input.value=''; }
  });
}
