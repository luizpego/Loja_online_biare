import { state, esc, money, api, send, cart, saveCart, addToCart, toast, navigate, breadcrumbs, empty, errorBox, busy, imageUrl, confirmAction, statusLabel, date, icon } from './core.js';
import { recoveryPage, rememberAttempt, pendingAttempt, submitAttempt } from './checkout-attempt.js';

const categoryNames = { vestidos:'Vestidos', conjuntos:'Conjuntos', blusas:'Blusas', 'partes-de-baixo':'Partes de baixo' };
const colorClass = value => ({ preto:'black', branco:'white', 'off-white':'white', natural:'sand', areia:'sand', violeta:'lavender', lavanda:'lavender', verde:'green', rosa:'pink', marrom:'brown', azul:'blue' }[String(value).toLowerCase()] || 'neutral');
export function productCard(product) {
  const colors = [...new Set(product.variants?.filter(v => v.active !== false).map(v => v.color) || [])];
  const sale = product.compareAtCents > product.priceCents;
  return `<article class="product-card"><a class="product-visual" href="/produto/${encodeURIComponent(product.slug)}" data-link><img src="${esc(imageUrl(product.images?.[0]))}" alt="${esc(product.name)}${state.demoMode ? ' — ilustração de demonstração' : ''}" width="600" height="800" loading="lazy">${sale ? `<span class="product-label">${Math.round((1 - product.priceCents / product.compareAtCents) * 100)}% OFF</span>` : ''}</a><div class="product-info"><p class="product-category">${esc(product.categoryName || categoryNames[product.category] || product.category)}</p><h3><a href="/produto/${encodeURIComponent(product.slug)}" data-link>${esc(product.name)}</a></h3><p class="price">${sale ? `<del>${money(product.compareAtCents)}</del>` : ''}<span>${money(product.priceCents)}</span></p><div class="swatches" aria-label="Cores disponíveis: ${esc(colors.join(', '))}">${colors.map(color => `<span class="swatch color-${colorClass(color)}" title="${esc(color)}"></span>`).join('')}</div></div></article>`;
}
export async function homePage() {
  const { products = [] } = await api('/products?sort=newest');
  return `<section class="hero"><div class="hero-copy"><span class="eyebrow">Biarê · Moda feminina</span><h1>A coleção<br><em>Biarê.</em></h1><p class="hero-description">Vestidos, conjuntos, blusas e partes de baixo. Encontre suas peças por tamanho e cor.</p><a href="/colecao" class="button" data-link>Conheça a coleção</a></div><div class="hero-image"><img src="/assets/editorial.png" alt="Editorial ilustrativo: mulher com vestido preto em ambiente iluminado" width="1024" height="1536" fetchpriority="high"><span class="hero-tag">B I A R Ê</span><span class="image-caption">Imagem editorial gerada por IA</span></div></section><div class="benefits"><div class="benefit">${icon('package')}<div><strong>Escolha cada detalhe</strong><span>Confira cores, tamanhos e disponibilidade</span></div></div><div class="benefit">${icon('lock')}<div><strong>Compra com clareza</strong><span>Revise os valores antes de confirmar</span></div></div><div class="benefit">${icon('delivery')}<div><strong>Seu pedido, por perto</strong><span>Acompanhe cada etapa na sua conta</span></div></div></div><section class="section"><div class="section-heading"><div><span class="eyebrow">Escolhas Biarê</span><h2>Encontre a sua próxima peça</h2></div><a href="/colecao" class="text-link" data-link>Ver toda a coleção</a></div><nav class="category-tabs" aria-label="Categorias"><a href="/colecao" class="active" data-link>Todos</a>${Object.entries(categoryNames).map(([slug, label]) => `<a href="/colecao?category=${slug}" data-link>${label}</a>`).join('')}</nav><div class="product-grid">${products.length ? products.slice(0, 4).map(productCard).join('') : empty('A coleção está sendo preparada', 'As peças serão exibidas aqui após o cadastro pela Biarê.', '<a href="/ajuda" class="button secondary" data-link>Falar com a Biarê</a>')}</div></section>${state.demoMode ? `<section class="editorial"><div><span class="eyebrow">Campanha de demonstração</span><h2>Uma nova chance<br>para os seus favoritos.</h2><p>A identidade da liquida Biarê, agora na loja. Veja as peças com preços de exemplo.</p><a href="/colecao?promo=true" class="button" data-link>Explorar a liquida</a></div><div class="sale-ribbon" aria-label="Campanha ilustrativa Liquida, 50% off">LIQUIDA<span>50% OFF</span></div></section>` : ''}`;
}
export async function catalogPage() {
  const params = new URLSearchParams(location.search);
  const result = await api(`/products?${params}`);
  let products = result.products || [];
  if (params.get('promo') === 'true') products = products.filter(p => p.compareAtCents > p.priceCents);
  const title = params.get('q') ? `Busca por “${params.get('q')}”` : params.get('promo') ? 'Liquida Biarê' : categoryNames[params.get('category')] || 'A coleção';
  return `<div class="page-wrap">${breadcrumbs('Coleção')}<div class="catalog-heading"><div><span class="eyebrow">Moda feminina</span><h1 class="page-title">${esc(title)}</h1></div><a href="/colecao" class="text-link" data-link>Limpar filtros</a></div><form id="catalog-filters" class="catalog-toolbar"><label>Categoria<select name="category" aria-label="Categoria"><option value="">Todas as categorias</option>${result.categories.map(({slug:v,name:l}) => `<option value="${esc(v)}"${params.get('category') === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label><label>Tamanho<select name="size" aria-label="Tamanho"><option value="">Todos</option>${(result.facets?.sizes || ['PP','P','M','G','GG']).map(v => `<option${params.get('size') === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label><label>Cor<select name="color" aria-label="Cor"><option value="">Todas</option>${(result.facets?.colors || []).map(v => `<option${params.get('color') === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label><label>Ordenar<select name="sort" aria-label="Ordenar produtos">${[['newest','Mais recentes'],['price-asc','Menor preço'],['price-desc','Maior preço']].map(([v,l])=>`<option value="${v}"${params.get('sort') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label><span class="catalog-count">${params.get('promo') ? products.length : result.total} produtos</span><noscript><button type="submit">Aplicar filtros</button></noscript></form><div class="product-grid">${products.length ? products.map(productCard).join('') : empty('Nenhuma peça por aqui', 'Tente outra busca ou remova alguns filtros.', '<a href="/colecao" class="button" data-link>Ver todos os produtos</a>')}</div>${result.pages > 1 ? `<nav class="pagination" aria-label="Páginas">${Array.from({length: result.pages}, (_,i)=>`<a href="/colecao?${new URLSearchParams({...Object.fromEntries(params),page:i+1})}" data-link${result.page === i+1 ? ' aria-current="page"':''}>${i+1}</a>`).join('')}</nav>`:''}</div>`;
}
export async function productPage(slug) {
  const { product: p } = await api(`/products/${encodeURIComponent(slug)}`);
  const variants = p.variants.filter(v => v.active !== false);
  const colors = [...new Set(variants.map(v => v.color))];
  const sizes = [...new Set(variants.map(v => v.size))];
  productPage.product = p;
  productPage.color = colors[0];
  productPage.size = '';
  return `<div class="page-wrap">${breadcrumbs(p.name)}<div class="product-layout"><div><img id="product-main-image" class="product-main-image" src="${esc(imageUrl(p.images[0]))}" alt="${esc(p.name)}" width="600" height="800"><div class="thumbnails">${p.images.map((url,i)=>`<button data-image="${esc(imageUrl(url))}" aria-label="Ver imagem ${i+1}" aria-pressed="${i === 0}"><img src="${esc(imageUrl(url))}" alt="" width="70" height="90"></button>`).join('')}</div>${state.demoMode ? '<p class="small-text muted">Ilustração de demonstração. Peça e preços fictícios.</p>' : ''}</div><section class="product-detail"><span class="eyebrow">${esc(p.categoryName || categoryNames[p.category] || p.category)}</span><h1>${esc(p.name)}</h1><div class="price">${p.compareAtCents > p.priceCents ? `<del>${money(p.compareAtCents)}</del>`:''}<span>${money(p.priceCents)}</span></div><p class="product-description">${esc(p.description)}</p><div class="variant-group"><fieldset><legend>Cor: <span id="selected-color">${esc(colors[0])}</span></legend><div class="variant-options">${colors.map((c,i)=>`<button class="variant-option" data-color="${esc(c)}" aria-pressed="${i === 0}">${esc(c)}</button>`).join('')}</div></fieldset></div><div class="variant-group"><fieldset><legend>Escolha seu tamanho</legend><div class="variant-options">${sizes.map(s=>`<button class="variant-option" data-size="${esc(s)}" aria-pressed="false">${esc(s)}</button>`).join('')}</div></fieldset></div><p class="stock-text" id="variant-stock" aria-live="polite">Selecione um tamanho para consultar a disponibilidade.</p><button id="add-to-bag" class="button full">Adicionar à sacola</button><div class="detail-notes"><details><summary>Sobre a peça</summary><p>${esc(p.description)}</p></details><details><summary>Entrega e acompanhamento</summary><p>${state.shop?.shippingConfigured ? 'O custo de entrega será apresentado antes da confirmação. Acompanhe o andamento em Meus pedidos.' : 'A configuração de entrega ainda não foi concluída pela loja. Nenhum prazo será estimado sem dados da transportadora.'}</p></details><details><summary>Trocas e devoluções</summary><p>Consulte as informações e solicitações na <a class="text-link" href="/trocas" data-link>página de trocas e devoluções</a>.</p></details></div></section></div></div>`;
}
export function updateVariant() {
  const p = productPage.product;
  if (!p) return;
  const variant = p.variants.find(v => v.color === productPage.color && v.size === productPage.size && v.active !== false);
  document.querySelectorAll('[data-color]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.color === productPage.color)));
  document.querySelectorAll('[data-size]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.size === productPage.size)));
  document.querySelector('#selected-color').textContent = productPage.color;
  const stock = document.querySelector('#variant-stock');
  stock.textContent = !productPage.size ? 'Selecione um tamanho para consultar a disponibilidade.' : !variant || variant.stock < 1 ? 'Esta combinação está esgotada. Escolha outra cor ou tamanho.' : `${variant.stock} ${variant.stock === 1 ? 'unidade disponível' : 'unidades disponíveis'}`;
  document.querySelector('#add-to-bag').disabled = !!productPage.size && (!variant || variant.stock < 1);
}

let activeCoupon = '';
async function quoteCart() { return send('/cart/quote', { items: cart(), ...(activeCoupon ? { coupon: activeCoupon } : {}) }); }
const quoteSummary = (quote, checkout = false) => `<div class="summary-line"><span>Subtotal</span><span>${money(quote.subtotalCents)}</span></div>${quote.discountCents ? `<div class="summary-line"><span>Desconto</span><span>− ${money(quote.discountCents)}</span></div>`:''}${quote.shippingCents !== undefined ? `<div class="summary-line"><span>Entrega</span><span>${money(quote.shippingCents)}</span></div>`:'<p class="small-text muted">A entrega será informada antes de confirmar.</p>'}<div class="summary-line total"><span>Total${checkout ? '' : ' dos produtos'}</span><strong>${money(quote.totalCents)}</strong></div>`;
export async function cartPage() {
  if (!cart().length) return `<div class="page-wrap">${breadcrumbs('Sacola')}<h1 class="page-title">Sua sacola</h1>${empty('Vamos encontrar a sua próxima peça?', 'A sua sacola ainda está vazia.')}</div>`;
  let quote;
  try { quote = await quoteCart(); } catch (error) {
    if (error.code === 'INVALID_COUPON') { activeCoupon = ''; toast('O cupom não está mais disponível e foi removido.'); return cartPage(); }
    return `<div class="page-wrap"><h1 class="page-title">Sua sacola</h1>${errorBox(error)}<p class="page-lead">Uma peça pode ter mudado de preço ou disponibilidade. Remova os itens indisponíveis e escolha novamente.</p>${cart().map(row=>`<div class="admin-list-row"><span>${esc(row.variantId)} · ${row.quantity} unidade(s)</span><button class="text-button" data-remove="${esc(row.variantId)}">Remover</button></div>`).join('')}<a class="button" href="/colecao" data-link>Ver coleção</a></div>`;
  }
  return `<div class="page-wrap">${breadcrumbs('Sacola')}<h1 class="page-title">Sua sacola</h1><p class="page-lead">Confira suas escolhas antes de continuar.</p><div class="two-column"><div>${quote.items.map(item=>`<article class="cart-item"><a href="/produto/${encodeURIComponent(item.slug)}" data-link><img src="${esc(imageUrl(item.image))}" alt="${esc(item.name)}" width="90" height="120"></a><div><h2><a href="/produto/${encodeURIComponent(item.slug)}" data-link>${esc(item.name)}</a></h2><p>${esc(item.color)} · ${esc(item.size)}</p><div class="quantity-control"><button data-quantity="${esc(item.variantId)}" data-delta="-1" aria-label="Diminuir quantidade de ${esc(item.name)}">−</button><output aria-label="Quantidade">${item.quantity}</output><button data-quantity="${esc(item.variantId)}" data-delta="1" aria-label="Aumentar quantidade de ${esc(item.name)}">+</button></div></div><div class="cart-item-end"><p>${money(item.lineTotalCents)}</p><button class="text-button" data-remove="${esc(item.variantId)}">Remover</button></div></article>`).join('')}</div><aside class="summary-panel"><h2>Resumo da sacola</h2>${quoteSummary(quote)}<form id="coupon-form" class="coupon-form"><label class="sr-only" for="coupon">Cupom de desconto</label><input id="coupon" name="coupon" placeholder="Cupom de desconto" value="${esc(activeCoupon)}" maxlength="40"><button type="submit" class="button secondary small">Aplicar</button></form>${activeCoupon ? `<button class="text-button" id="remove-coupon">Remover cupom ${esc(activeCoupon)}</button>`:''}<a href="/checkout" class="button full" data-link>Continuar para a compra</a><a href="/colecao" class="text-button" data-link>Continuar explorando</a></aside></div></div>`;
}
export async function checkoutPage() {
  if (!state.user) return `<div class="page-wrap"><h1 class="page-title">Vamos continuar?</h1>${empty('Entre para finalizar sua compra', 'Sua sacola está salva neste navegador. Entre ou crie uma conta para informar a entrega.', '<a href="/conta?next=%2Fcheckout" class="button" data-link>Entrar ou criar conta</a>')}</div>`;
  const recovery = await recoveryPage();
  if (recovery) return recovery;
  if (!cart().length) return cartPage();
  const [quote, { addresses }] = await Promise.all([quoteCart(), api('/addresses')]);
  const shippingCents = state.shop?.shippingCents ?? 0;
  quote.shippingCents = shippingCents;
  quote.totalCents += shippingCents;
  checkoutPage.quoteTotal = quote.totalCents;
  return `<div class="page-wrap">${breadcrumbs('Finalizar compra')}<h1 class="page-title">Quase sua.</h1><p class="page-lead">Revise os produtos, o endereço e o valor antes de registrar o pedido.</p>${state.demoMode ? '<div class="notice">Ambiente de demonstração. O pedido será registrado como teste, sem cobrança e sem entrega real.</div>':''}<div class="two-column"><form id="checkout-form"><h2>1. Endereço de entrega</h2>${addresses.length ? addresses.map((a,i)=>`<label class="address-card check-label"><input type="radio" name="addressId" value="${esc(a.id)}"${i === 0 ? ' checked' : ''} required><span><strong>${esc(a.label)}</strong><br>${esc(a.recipient)}<br>${esc(a.street)}, ${esc(a.number)} · ${esc(a.neighborhood)}<br>${esc(a.city)} / ${esc(a.state)} · ${esc(a.postalCode)}</span></label>`).join('') : '<div class="notice">Cadastre um endereço para continuar.</div>'}<a class="text-link" href="/conta?tab=enderecos&next=%2Fcheckout" data-link>Adicionar ou editar endereço</a><h2 class="checkout-subheading">2. Confira suas peças</h2>${quote.items.map(item=>`<div class="admin-list-row"><p>${esc(item.name)}<br><span class="muted small-text">${esc(item.color)} · ${esc(item.size)} · ${item.quantity} unidade(s)</span></p><span>${money(item.lineTotalCents)}</span></div>`).join('')}<div class="notice">${state.demoMode ? 'O botão abaixo cria um pedido de teste aguardando pagamento. Nenhum pagamento será simulado como aprovado.' : 'Ao registrar, o estoque será reservado temporariamente. Você será direcionada ao provedor de pagamento na próxima etapa.'}</div><label class="check-label"><input type="checkbox" name="reviewed" required><span>Conferi o endereço, os produtos e os valores do pedido.</span></label><div data-error></div><button class="button" type="submit"${!addresses.length || (!state.demoMode && !state.shop?.checkoutEnabled) ? ' disabled':''}>${state.demoMode ? 'Registrar pedido de teste' : 'Registrar pedido e continuar'}</button>${!state.demoMode && !state.shop?.checkoutEnabled ? '<div class="error-message">A loja está concluindo as configurações comerciais. O registro de compras está temporariamente indisponível.</div>' : ''}</form><aside class="summary-panel"><h2>Resumo do pedido</h2>${quoteSummary(quote,true)}<p class="small-text muted">Valores calculados pelo servidor. O estoque será confirmado ao registrar.</p></aside></div></div>`;
}

export async function ordersPage() {
  if (!state.user) return `<div class="page-wrap"><h1 class="page-title">Meus pedidos</h1>${empty('Seus pedidos ficam aqui', 'Entre na sua conta para consultar seu histórico.', '<a href="/conta?next=%2Fpedidos" class="button" data-link>Entrar na minha conta</a>')}</div>`;
  const { orders } = await api('/orders');
  return `<div class="page-wrap">${breadcrumbs('Meus pedidos')}<h1 class="page-title">Meus pedidos</h1><p class="page-lead">Cada etapa, em um só lugar.</p><div class="order-list">${orders.length ? orders.map(o=>`<article class="order-row"><div><h2>Pedido ${esc(o.id.slice(0,8).toUpperCase())}</h2><p class="small-text muted">${date(o.createdAt)} · ${money(o.totalCents)}</p></div><span class="status-badge">${esc(statusLabel(o.status))}</span><a class="text-link" href="/pedidos/${encodeURIComponent(o.id)}" data-link>Ver pedido</a></article>`).join('') : empty('A sua história com a Biarê começa aqui', 'Você ainda não fez um pedido.')}</div></div>`;
}
export async function orderPage(id) {
  if (!state.user) return ordersPage();
  const { order: o } = await api(`/orders/${encodeURIComponent(id)}`);
  orderPage.order = o;
  const steps = ['created','awaiting_payment','payment_confirmed','preparing','shipped','in_transit','delivered'];
  const events = o.events || [];
  const currentIndex = steps.indexOf(o.status);
  return `<div class="page-wrap">${breadcrumbs('Acompanhar pedido')}<div class="order-top"><div><h1 class="page-title">Seu pedido</h1><p class="small-text muted">${esc(o.id)} · ${date(o.createdAt)}</p></div><span class="status-badge">${esc(statusLabel(o.status))}</span></div>${state.demoMode ? '<div class="notice">Pedido de demonstração. Nenhuma cobrança ou entrega real.</div>':''}<div class="two-column"><div><section class="order-status"><span class="eyebrow">${o.status === 'delivered' ? 'Entrega concluída' : 'Acompanhe sua compra'}</span><h2>${esc(statusLabel(o.status))}</h2><p class="small-text muted">${o.estimatedDelivery ? `Previsão informada: ${esc(o.estimatedDelivery)}` : 'A previsão de entrega será exibida quando estiver disponível.'}</p>${o.trackingCode ? `<p class="small-text">Código de rastreamento: <strong>${esc(o.trackingCode)}</strong></p>` : ''}</section><ol class="timeline">${steps.map((step,index)=>{const event = events.find(e=> e.status === step || e.toStatus === step);return `<li class="${event || index <= currentIndex ? 'done':''}">${esc(statusLabel(step))}${event ? `<time datetime="${esc(new Date(event.createdAt).toISOString())}">${date(event.createdAt)}</time>`:''}</li>`;}).join('')}</ol>${events.some(e=>!steps.includes(e.status || e.toStatus)) ? `<h2>Atualizações</h2>${events.filter(e=>!steps.includes(e.status || e.toStatus)).map(e=>`<p>${esc(statusLabel(e.status || e.toStatus))} · ${date(e.createdAt)}</p>`).join('')}` : ''}<div class="button-row">${['awaiting_payment','pending','placed'].includes(o.status) && !state.demoMode && state.shop?.paymentConfigured ? `<button class="button" id="pay-order">Ir para pagamento seguro</button>`:''}${['created','awaiting_payment','payment_confirmed','preparing'].includes(o.status) ? '<button class="button secondary" id="cancel-order">Solicitar cancelamento</button>':''}${o.status === 'delivered' ? '<button class="button secondary" id="return-order">Solicitar devolução</button>':''}<a href="/ajuda" class="text-link" data-link>Preciso de ajuda</a></div></div><aside class="summary-panel"><h2>Suas peças</h2>${(o.items || []).map(item=>`<div class="admin-list-row"><p>${esc(item.name)}<br><span class="muted small-text">${esc(item.size)} · ${esc(item.color)} · ${item.quantity} un.</span></p><span>${money(item.lineTotalCents ?? item.unitPriceCents * item.quantity)}</span></div>`).join('')}<div class="summary-line total"><span>Total do pedido</span><strong>${money(o.totalCents)}</strong></div>${o.deliveryAddress ? `<h3>Entrega</h3><p class="small-text muted">${esc(typeof o.deliveryAddress === 'string' ? o.deliveryAddress : `${o.deliveryAddress.street}, ${o.deliveryAddress.number} · ${o.deliveryAddress.city}/${o.deliveryAddress.state}`)}</p>`:''}</aside></div></div>`;
}

export async function handleStoreClick(event) {
  const image = event.target.closest('[data-image]');
  if (image) { document.querySelector('#product-main-image').src = image.dataset.image; document.querySelectorAll('[data-image]').forEach(node=>node.setAttribute('aria-pressed',String(node===image))); }
  const color = event.target.closest('[data-color]');
  if (color) { productPage.color = color.dataset.color; updateVariant(); }
  const size = event.target.closest('[data-size]');
  if (size) { productPage.size = size.dataset.size; updateVariant(); }
  if (event.target.closest('#add-to-bag')) {
    const variant = productPage.product.variants.find(v=>v.color === productPage.color && v.size === productPage.size);
    if (!variant || !variant.stock) { toast('Escolha uma cor e um tamanho disponíveis.'); document.querySelector('[data-size]')?.focus(); return; }
    const items = cart();
    if ((items.find(i=>i.variantId === variant.id)?.quantity || 0) >= variant.stock) return toast('Você já adicionou a quantidade disponível desta peça.');
    addToCart(variant.id); toast('Peça adicionada à sua sacola.');
    document.querySelector('#add-to-bag').textContent = 'Adicionada à sacola';
  }
  const remove = event.target.closest('[data-remove]');
  if (remove) { saveCart(cart().filter(item=>item.variantId!==remove.dataset.remove)); navigate('/sacola'); }
  const quantity = event.target.closest('[data-quantity]');
  if (quantity) {
    const items = cart(); const row = items.find(i=>i.variantId === quantity.dataset.quantity);
    if (row) row.quantity = Math.min(20, row.quantity + Number(quantity.dataset.delta));
    saveCart(items.filter(i=>i.quantity>0)); navigate('/sacola');
  }
  if (event.target.closest('#remove-coupon')) { activeCoupon='';navigate('/sacola'); }
  for (const [selector,action,title,text] of [['#cancel-order','cancel','Cancelar este pedido?','O servidor verificará a situação do pedido e do pagamento antes de processar a solicitação.'],['#return-order','return','Solicitar devolução?','A solicitação será registrada para análise da Biarê.']]) {
    if (event.target.closest(selector) && await confirmAction(title,text)) { await send(`/orders/${encodeURIComponent(orderPage.order.id)}/${action}`,{reason:'Solicitação do cliente pela loja.'}); toast('Solicitação registrada.'); navigate(location.pathname); }
  }
  if (event.target.closest('#pay-order')) {
    const button=event.target.closest('#pay-order'); button.disabled=true;
    try { const {url}=await send(`/orders/${encodeURIComponent(orderPage.order.id)}/payment`);const parsed=new URL(url);if(parsed.protocol!=='https:'||!['www.mercadopago.com.br','www.mercadopago.com','mercadopago.com.br','mercadopago.com'].includes(parsed.hostname))throw new Error('Endereço de pagamento inválido.');location.assign(url); } finally {button.disabled=false;}
  }
}
export function handleStoreSubmit(event) {
  const form=event.target;
  if(form.id==='coupon-form'){event.preventDefault();busy(form,async()=>{const candidate=new FormData(form).get('coupon').trim();await send('/cart/quote',{items:cart(),...(candidate?{coupon:candidate}:{})});activeCoupon=candidate;toast(candidate?'Cupom aplicado.':'Cupom removido.');navigate('/sacola');});}
  if(form.id==='checkout-form') {
    event.preventDefault();
    busy(form, async () => {
      const attempt = rememberAttempt({
        items: cart(),
        ...(activeCoupon ? { coupon: activeCoupon } : {}),
        addressId: new FormData(form).get('addressId'),
        expectedTotalCents: checkoutPage.quoteTotal,
        idempotencyKey: crypto.randomUUID(),
      });
      await submitAttempt(attempt);
      activeCoupon = '';
    });
  }
  if(form.id==='recover-attempt-form') {
    event.preventDefault();
    busy(form, async () => {
      const attempt = pendingAttempt();
      if (!attempt) return navigate('/checkout');
      await submitAttempt(attempt);
      activeCoupon = '';
    });
  }
}
export function handleStoreChange(event) {
  if(event.target.closest('#catalog-filters')){const params=new URLSearchParams(location.search);params.delete('page');for(const [key,value]of new FormData(document.querySelector('#catalog-filters'))){if(value)params.set(key,value);else params.delete(key);}navigate(`/colecao?${params}`);}
}
