import { state, session, api, icon, navigate, toast, errorBox, updateBagCount, empty } from './core.js';
import { homePage,catalogPage,productPage,cartPage,checkoutPage,ordersPage,orderPage,handleStoreClick,handleStoreSubmit,handleStoreChange } from './store.js';
import { accountPage,handleAccountClick,handleAccountSubmit } from './account.js';
import { adminPage,handleAdminClick,handleAdminSubmit,handleAdminChange } from './admin.js';
import { infoPage } from './info.js';

document.querySelector('#search-toggle').innerHTML=icon('search');
document.querySelector('#account-link').innerHTML=icon('user');
document.querySelector('#bag-link').insertAdjacentHTML('afterbegin',icon('bag'));
document.querySelector('#menu-toggle').innerHTML=icon('menu');
document.querySelector('#year').textContent=String(new Date().getFullYear());
let renderId=0;
const initiallyIndexable = document.querySelector('meta[name=robots]').content === 'index,follow';
const initialPath = location.pathname;
function updateMetadata(title, path) {
  const publicPage = ['/', '/colecao', '/ajuda', '/privacidade', '/termos', '/trocas'].includes(path) || path.startsWith('/produto/');
  const filtered = path === '/colecao' && [...new URLSearchParams(location.search).keys()].some(key => key !== 'category');
  document.querySelector('meta[name=robots]').content = initiallyIndexable && publicPage && !filtered ? 'index,follow' : 'noindex,nofollow';
  document.querySelector('meta[property="og:title"]').content = title;
  let canonical = document.querySelector('link[rel=canonical]');
  if (publicPage) {
    if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.append(canonical); }
    const url = new URL(path, location.origin);
    const category = new URLSearchParams(location.search).get('category');
    if (path === '/colecao' && category) url.searchParams.set('category', category);
    canonical.href = url.href;
  } else canonical?.remove();
  if (path !== initialPath) document.querySelectorAll('script[type="application/ld+json"]').forEach(node => node.remove());
}
async function render() {
  const id=++renderId;
  const main=document.querySelector('main');
  main.setAttribute('aria-busy','true');
  const loadingTimer=setTimeout(()=>{if(id===renderId)main.innerHTML='<div class="loading" role="status">Carregando…</div>';},150);
  document.querySelector('#main-nav').classList.remove('open');
  document.querySelector('#menu-toggle').setAttribute('aria-expanded','false');
  document.querySelector('#search-form').hidden=true;
  try {
    const path=location.pathname;
    let html;
    if(path==='/')html=await homePage();
    else if(path==='/colecao')html=await catalogPage();
    else if(path.startsWith('/produto/'))html=await productPage(decodeURIComponent(path.split('/')[2]));
    else if(path==='/sacola')html=await cartPage();
    else if(path==='/checkout')html=await checkoutPage();
    else if(path==='/conta'||path==='/recuperar-senha')html=await accountPage();
    else if(path==='/pedidos')html=await ordersPage();
    else if(path.startsWith('/pedidos/'))html=await orderPage(decodeURIComponent(path.split('/')[2]));
    else if(path==='/admin')html=await adminPage();
    else if(['/ajuda','/privacidade','/termos','/trocas'].includes(path))html=infoPage(path);
    else html=`<div class="page-wrap">${empty('Esta página não foi encontrada','Você pode continuar explorando a coleção.','<a class="button" href="/colecao" data-link>Ver a coleção</a>')}</div>`;
    if(id!==renderId)return;
    clearTimeout(loadingTimer);
    main.innerHTML=html;
    const title=main.querySelector('h1')?.textContent || 'Moda feminina';
    document.title=path==='/'?'Biarê | Moda feminina':`${title} | Biarê`;
    updateMetadata(document.title, path);
    document.querySelectorAll('#main-nav a').forEach(a=>{a.removeAttribute('aria-current');if(path==='/colecao'&&a.getAttribute('href')===path+location.search)a.setAttribute('aria-current','page');});
  } catch(error) {
    clearTimeout(loadingTimer);
    if(id!==renderId)return;
    main.innerHTML=`<div class="page-wrap"><h1 class="page-title">${error.status===404?'Não encontramos esta página':'Não foi possível carregar'}</h1>${errorBox(error)}<button class="button" id="retry-page">Tentar novamente</button><a class="text-button" href="/" data-link>Voltar ao início</a></div>`;
  } finally {if(id===renderId)main.removeAttribute('aria-busy');}
}
function afterNavigation(){render();window.scrollTo({top:0,behavior:'instant'});document.querySelector('main').focus({preventScroll:true});}
window.addEventListener('biare:navigate',afterNavigation);
window.addEventListener('popstate',afterNavigation);
window.addEventListener('storage',updateBagCount);
document.addEventListener('click',async event=>{
  const link=event.target.closest('a[data-link]');
  if(link&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();navigate(link.getAttribute('href'));return;}
  if(event.target.closest('#search-toggle')){const panel=document.querySelector('#search-form');panel.hidden=!panel.hidden;if(!panel.hidden)document.querySelector('#global-search').focus();return;}
  if(event.target.closest('#menu-toggle')){const nav=document.querySelector('#main-nav');const open=nav.classList.toggle('open');document.querySelector('#menu-toggle').setAttribute('aria-expanded',String(open));return;}
  if(event.target.closest('#retry-page'))return render();
  try{await handleStoreClick(event);await handleAccountClick(event);await handleAdminClick(event);}catch(error){toast(error.message);}
});
document.addEventListener('submit',event=>{
  if(event.target.id==='search-form'){event.preventDefault();const q=new FormData(event.target).get('q').trim();navigate(`/colecao?${new URLSearchParams({q})}`);return;}
  handleStoreSubmit(event);handleAccountSubmit(event);handleAdminSubmit(event);
});
document.addEventListener('change',event=>{handleStoreChange(event);handleAdminChange(event);});
document.addEventListener('keydown',event=>{if(event.key==='Escape'){document.querySelector('#search-form').hidden=true;document.querySelector('#main-nav').classList.remove('open');document.querySelector('#menu-toggle').setAttribute('aria-expanded','false');}});
try{
  await session();
  state.shop=await api('/shop');
  const banner=document.querySelector('#environment');
  if(state.demoMode){banner.hidden=false;banner.textContent='DEMONSTRAÇÃO · Produtos e valores de exemplo. Sem cobrança ou entrega real.';}
  else if(!state.shop.checkoutEnabled){banner.hidden=false;banner.textContent='Loja em preparação · Compras temporariamente indisponíveis.';}
  const company=state.shop.company;
  document.querySelector('#company-details').textContent=[company.legalName,company.taxId,company.address].filter(Boolean).join(' · ')||'Dados comerciais aguardando configuração.';
  await render();
}catch(error){document.querySelector('main').innerHTML=`<div class="page-wrap"><h1 class="page-title">A loja está temporariamente indisponível</h1>${errorBox(error)}<button class="button" id="reload-page">Recarregar página</button></div>`;document.querySelector('#reload-page')?.addEventListener('click',()=>location.reload());}
