import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,createHmac } from 'node:crypto';
import { mkdtemp,rm,stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import express from 'express';
import sharp from 'sharp';
import { openDb } from '../src/db.mjs';
import { installCommerceSchema } from '../src/commerce-schema.mjs';
import { quoteCart,placeOrder,readOrder,transitionOrder,expireReservations,createCommerceRouter,addAudit } from '../src/commerce.mjs';
import { applyProviderPayment,validateWebhookSignature,createPayment,refundPayment,receiveWebhook } from '../src/payments.mjs';
import { seedDemo } from '../scripts/seed-demo.mjs';
import { backupDatabase } from '../scripts/backup.mjs';
import { restoreBackup } from '../scripts/restore-backup.mjs';

function fixture(filename=':memory:'){
  const db=openDb(filename);installCommerceSchema(db);seedDemo(db,{demoMode:true,production:false});
  for(const user of ['u1','u2']){
    db.prepare("INSERT INTO users(id,name,email,password_hash,role,created_at) VALUES (?,?,?,'test-only','customer',?)").run(user,user,`${user}@example.test`,new Date().toISOString());
    db.prepare('INSERT INTO addresses VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(`a-${user}`,user,'Casa',user,'01001000','Praça da Sé','1','','Sé','São Paulo','SP',new Date().toISOString());
  }
  return db;
}
const config={demoMode:true,production:false,origin:'http://127.0.0.1:3000',company:{name:'Biarê'},payment:{},shipping:{enabled:false,flatCents:0}};
const providerConfig={...config,demoMode:false,origin:'https://biare.example.test',payment:{accessToken:'test-only-access-token',webhookSecret:'test-only-webhook-secret',sandbox:true}};
const draft=(overrides={})=>({items:[{variantId:'demo-vestido-aurora-M',quantity:1}],addressId:'a-u1',idempotencyKey:randomUUID(),expectedTotalCents:19990,...overrides});

test('preços monetários são calculados no servidor e valores adicionais são rejeitados',()=>{
  const db=fixture();try{assert.equal(quoteCart(db,{items:draft().items}).totalCents,19990);assert.throws(()=>quoteCart(db,{items:[{...draft().items[0],priceCents:1}]}),/Confira/);assert.throws(()=>placeOrder(db,config,'u1',draft({totalCents:1})),/Confira/);}finally{db.close();}
});
test('alteração de preço após revisão exige nova confirmação sem reservar estoque',()=>{
  const db=fixture();try{const input=draft();const reviewed=quoteCart(db,{items:input.items});assert.equal(input.expectedTotalCents,reviewed.totalCents);db.prepare("UPDATE products SET price_cents=21990 WHERE id='demo-vestido-aurora'").run();assert.throws(()=>placeOrder(db,config,'u1',input),error=>error.status===409&&error.code==='QUOTE_CHANGED');assert.equal(db.prepare('SELECT COUNT(*) AS count FROM orders').get().count,0);assert.equal(db.prepare('SELECT COUNT(*) AS count FROM notifications').get().count,0);assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get(input.items[0].variantId).stock,5);const updated=placeOrder(db,config,'u1',{...input,expectedTotalCents:21990});assert.equal(updated.totalCents,21990);db.prepare("UPDATE products SET price_cents=22990 WHERE id='demo-vestido-aurora'").run();assert.equal(placeOrder(db,config,'u1',{...input,expectedTotalCents:21990}).id,updated.id);}finally{db.close();}
});
test('precondição do total inclui o frete recalculado e rejeita ausência do valor revisado',()=>{
  const db=fixture();try{const input=draft();delete input.expectedTotalCents;assert.throws(()=>placeOrder(db,config,'u1',input),/Confira/);const shippingConfig={...config,shipping:{enabled:true,flatCents:1500}};assert.throws(()=>placeOrder(db,shippingConfig,'u1',draft()),error=>error.code==='QUOTE_CHANGED');assert.equal(db.prepare('SELECT COUNT(*) AS count FROM orders').get().count,0);const order=placeOrder(db,shippingConfig,'u1',draft({expectedTotalCents:21490}));assert.equal(order.shippingCents,1500);assert.equal(order.totalCents,21490);}finally{db.close();}
});
test('estoque é reservado e não permite vender mais que o disponível',()=>{
  const db=fixture();try{placeOrder(db,config,'u1',draft({items:[{variantId:'demo-vestido-aurora-M',quantity:5}],expectedTotalCents:99950}));assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get('demo-vestido-aurora-M').stock,0);assert.throws(()=>placeOrder(db,config,'u2',draft({addressId:'a-u2'})),/Estoque insuficiente/);assert.equal(db.prepare('SELECT COUNT(*) AS count FROM orders').get().count,1);}finally{db.close();}
});
test('idempotência retorna o mesmo pedido e rejeita chave com conteúdo divergente',()=>{
  const db=fixture();try{const input=draft();const a=placeOrder(db,config,'u1',input);const b=placeOrder(db,config,'u1',input);assert.equal(a.id,b.id);assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get(input.items[0].variantId).stock,4);assert.throws(()=>placeOrder(db,config,'u1',{...input,items:[{...input.items[0],quantity:2}]}),/chave/);}finally{db.close();}
});
test('snapshot preserva preço e endereço após alteração do catálogo/perfil',()=>{
  const db=fixture();try{const order=placeOrder(db,config,'u1',draft());db.prepare("UPDATE products SET price_cents=100 WHERE id='demo-vestido-aurora'").run();db.prepare("UPDATE addresses SET street='Outra rua' WHERE id='a-u1'").run();const after=readOrder(db,order.id,'u1');assert.equal(after.totalCents,19990);assert.equal(after.items[0].unitPriceCents,19990);assert.equal(after.deliveryAddress.street,'Praça da Sé');}finally{db.close();}
});
test('consulta de pedido e seleção de endereço exigem propriedade',()=>{
  const db=fixture();try{const order=placeOrder(db,config,'u1',draft());assert.throws(()=>readOrder(db,order.id,'u2'),/não encontrado/);assert.throws(()=>placeOrder(db,config,'u2',draft()),/endereço válido/);}finally{db.close();}
});
test('expiração libera estoque e cupom uma única vez',()=>{
  const db=fixture();try{db.prepare('INSERT INTO coupons VALUES (?,?,?,?,?,?,1)').run('c1','BIARE10',10,0,1,new Date(Date.now()+86400000).toISOString());const order=placeOrder(db,config,'u1',draft({coupon:'BIARE10',expectedTotalCents:17991}));assert.equal(order.totalCents,17991);db.prepare("UPDATE orders SET expires_at='2020-01-01T00:00:00.000Z' WHERE id=?").run(order.id);assert.equal(expireReservations(db),1);assert.equal(expireReservations(db),0);assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get('demo-vestido-aurora-M').stock,5);assert.equal(db.prepare('SELECT COUNT(*) AS count FROM coupon_uses').get().count,0);}finally{db.close();}
});
test('cupom com limite de uso não pode ser reutilizado em pedidos simultâneos',()=>{
  const db=fixture();try{db.prepare('INSERT INTO coupons VALUES (?,?,?,?,?,?,1)').run('c1','UNICO',50,0,1,new Date(Date.now()+86400000).toISOString());placeOrder(db,config,'u1',draft({coupon:'UNICO',expectedTotalCents:9995}));assert.throws(()=>placeOrder(db,config,'u2',draft({addressId:'a-u2',coupon:'UNICO'})),/Cupom inválido/);}finally{db.close();}
});
test('produção comercial permanece fechada sem configuração real e demo não inicia cobrança',async()=>{
  const db=fixture();try{assert.throws(()=>placeOrder(db,{...config,demoMode:false},'u1',draft()),/configurações comerciais/);const order=placeOrder(db,config,'u1',draft());await assert.rejects(createPayment(db,config,order.id),/não configurada/);}finally{db.close();}
});
test('checkout comercial exige documentos jurídicos aprovados além das configurações comerciais',()=>{
  const db=fixture();try{const commercial={...config,demoMode:false,company:{name:'Loja de teste',legalName:'Empresa de teste',taxId:'test-only',email:'contact@example.test',phone:'test-only',address:'Endereço exclusivo de teste'},payment:{accessToken:'test-only',webhookSecret:'test-only',sandbox:true},shipping:{enabled:true,flatCents:0}};assert.throws(()=>placeOrder(db,commercial,'u1',draft()),error=>error.status===503&&error.code==='CHECKOUT_UNAVAILABLE');assert.throws(()=>placeOrder(db,{...commercial,legal:{ready:false}},'u1',draft()),error=>error.code==='CHECKOUT_UNAVAILABLE');assert.equal(db.prepare('SELECT COUNT(*) AS count FROM orders').get().count,0);const order=placeOrder(db,{...commercial,legal:{ready:true,documents:{privacy:'Test fixture only',terms:'Test fixture only',returns:'Test fixture only'}}},'u1',draft());assert.equal(order.totalCents,19990);}finally{db.close();}
});
function paid(db){const order=placeOrder(db,config,'u1',draft());db.prepare("INSERT INTO payments(order_id,state,updated_at) VALUES (?,'pending',?)").run(order.id,new Date().toISOString());return order;}
const providerPayment=(order,overrides={})=>({id:123456789,external_reference:order.id,transaction_amount:199.90,currency_id:'BRL',live_mode:false,status:'approved',...overrides});
test('pagamento só é confirmado com valor, moeda, modo e referência coincidentes',()=>{
  const db=fixture();try{const order=paid(db);for(const override of [{transaction_amount:1},{currency_id:'USD'},{live_mode:true}])assert.throws(()=>applyProviderPayment(db,{payment:{sandbox:true}},providerPayment(order,override)),/divergente/);assert.equal(readOrder(db,order.id).status,'awaiting_payment');applyProviderPayment(db,{payment:{sandbox:true}},providerPayment(order));assert.equal(readOrder(db,order.id).status,'payment_confirmed');}finally{db.close();}
});
test('repetição de notificação financeira não duplica eventos nem altera estoque',()=>{
  const db=fixture();try{const order=paid(db);const p=providerPayment(order);applyProviderPayment(db,{payment:{sandbox:true}},p);const count=readOrder(db,order.id).events.length;assert.deepEqual(applyProviderPayment(db,{payment:{sandbox:true}},p),{duplicate:true});assert.equal(readOrder(db,order.id).events.length,count);assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get('demo-vestido-aurora-M').stock,4);}finally{db.close();}
});
test('notificação atrasada não regride pagamento aprovado para pendente',()=>{
  const db=fixture();try{const order=paid(db);applyProviderPayment(db,{payment:{sandbox:true}},providerPayment(order));applyProviderPayment(db,{payment:{sandbox:true}},providerPayment(order,{status:'pending'}));assert.equal(readOrder(db,order.id).status,'payment_confirmed');assert.equal(db.prepare('SELECT state FROM payments WHERE order_id=?').get(order.id).state,'approved');}finally{db.close();}
});
test('pagamento tardio exige conciliação e não despacha sem estoque',()=>{
  const db=fixture();try{const order=paid(db);db.prepare("UPDATE orders SET expires_at='2020-01-01T00:00:00.000Z' WHERE id=?").run(order.id);expireReservations(db);applyProviderPayment(db,{payment:{sandbox:true}},providerPayment(order));assert.equal(readOrder(db,order.id).status,'payment_review');assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get('demo-vestido-aurora-M').stock,5);assert.throws(()=>transitionOrder(db,order.id,'preparing','u1'),/não é permitida/);}finally{db.close();}
});
test('transições controladas impedem aprovação administrativa e exigem rastreio real',()=>{
  const db=fixture();try{const order=paid(db);assert.throws(()=>transitionOrder(db,order.id,'payment_confirmed','u1'),/não é permitida/);applyProviderPayment(db,{payment:{sandbox:true}},providerPayment(order));transitionOrder(db,order.id,'preparing','u1');assert.throws(()=>transitionOrder(db,order.id,'shipped','u1'),/código real/);const result=transitionOrder(db,order.id,'shipped','u1',{trackingCode:'RASTREIO-FORNECIDO-NO-TESTE'});assert.equal(result.estimatedDelivery,null);}finally{db.close();}
});
test('estorno pendente impede expedição e devolução recebida repõe estoque uma única vez',()=>{
  const db=fixture();try{const order=paid(db);applyProviderPayment(db,{payment:{sandbox:true}},providerPayment(order));transitionOrder(db,order.id,'preparing','u1');db.prepare("UPDATE payments SET state='refund_requested' WHERE order_id=?").run(order.id);assert.throws(()=>transitionOrder(db,order.id,'shipped','u1',{trackingCode:'TESTE'}),/estorno pendente/);db.prepare("UPDATE payments SET state='approved' WHERE order_id=?").run(order.id);transitionOrder(db,order.id,'shipped','u1',{trackingCode:'TESTE'});transitionOrder(db,order.id,'in_transit','u1');transitionOrder(db,order.id,'delivered','u1');applyProviderPayment(db,{payment:{sandbox:true}},providerPayment(order,{status:'refunded'}));assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get('demo-vestido-aurora-M').stock,4);transitionOrder(db,order.id,'return_received','u1');assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get('demo-vestido-aurora-M').stock,5);assert.throws(()=>transitionOrder(db,order.id,'return_received','u1'),/não é permitida/);assert.equal(readOrder(db,order.id).paymentStatus,'refunded');}finally{db.close();}
});
test('assinatura de webhook valida contrato oficial e rejeita mensagem alterada/expirada',()=>{
  const secret='test-only-not-production';const ts=String(Date.now());const requestId='request-123';const dataId='123456789';const v1=createHmac('sha256',secret).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest('hex');const args={secret,signature:`ts=${ts},v1=${v1}`,requestId,dataId};assert.equal(validateWebhookSignature(args),true);assert.equal(validateWebhookSignature({...args,dataId:'987'}),false);assert.equal(validateWebhookSignature({...args,now:Number(ts)+360000}),false);assert.equal(validateWebhookSignature({...args,signature:'invalid'}),false);
});
test('adaptador do checkout envia total do servidor e reutiliza preferência sem acesso à rede',async t=>{
  const db=fixture();const calls=[];t.mock.method(globalThis,'fetch',async(url,options)=>{calls.push({url,options});return{ok:true,json:async()=>({id:'pref_test',init_point:'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref_test'})};});
  try{const order=placeOrder(db,config,'u1',draft());const checkout=await createPayment(db,providerConfig,order.id);assert.equal(await createPayment(db,providerConfig,order.id),checkout);assert.equal(calls.length,1);assert.equal(calls[0].url,'https://api.mercadopago.com/checkout/preferences');assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.headers['X-Idempotency-Key'],order.id);const body=JSON.parse(calls[0].options.body);assert.equal(body.items[0].unit_price,199.90);assert.equal(body.external_reference,order.id);assert.equal(readOrder(db,order.id).status,'awaiting_payment');}finally{db.close();}
});
test('resultado de checkout desconhecido ou URL inválida bloqueia repetição sem chamadas externas',async t=>{
  let mode='timeout';let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;if(mode==='timeout')throw new Error('Simulated timeout, no network');return{ok:true,json:async()=>({id:'pref_test',init_point:'https://outside.example.test/checkout'})};});
  for(const scenario of ['timeout','redirect']){mode=scenario;const db=fixture();try{const order=placeOrder(db,config,'u1',draft());await assert.rejects(createPayment(db,providerConfig,order.id),error=>['PROVIDER_UNAVAILABLE','PAYMENT_RECONCILIATION_REQUIRED'].includes(error.code));const before=calls;await assert.rejects(createPayment(db,providerConfig,order.id),error=>error.code==='PAYMENT_RECONCILIATION_REQUIRED');assert.equal(calls,before);assert.equal(db.prepare('SELECT state FROM payments WHERE order_id=?').get(order.id).state,'reconciliation_required');assert.equal(readOrder(db,order.id).status,'awaiting_payment');}finally{db.close();}}
});
test('webhook consulta provedor por URL fixa e aplica resposta autenticada sem rede',async t=>{
  const db=fixture();try{const order=paid(db);const calls=[];t.mock.method(globalThis,'fetch',async(url,options)=>{calls.push({url,options});return{ok:true,json:async()=>providerPayment(order)};});const dataId='123456789';const ts=String(Date.now());const requestId='request-test';const signature=`ts=${ts},v1=${createHmac('sha256',providerConfig.payment.webhookSecret).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest('hex')}`;const req={query:{'data.id':dataId},body:{type:'payment',data:{id:dataId}},get:name=>name==='x-signature'?signature:requestId};await receiveWebhook(db,providerConfig,req);assert.equal(calls.length,1);assert.equal(calls[0].url,'https://api.mercadopago.com/v1/payments/123456789');assert.equal(readOrder(db,order.id).status,'payment_confirmed');}finally{db.close();}
});
test('estorno usa chave idempotente e aguarda confirmação financeira sem acesso à rede',async t=>{
  const db=fixture();const calls=[];t.mock.method(globalThis,'fetch',async(url,options)=>{calls.push({url,options});return{ok:true,json:async()=>({id:'refund_test'})};});
  try{const order=paid(db);applyProviderPayment(db,providerConfig,providerPayment(order));transitionOrder(db,order.id,'cancellation_requested','u1');await refundPayment(db,providerConfig,order.id,'u1');await refundPayment(db,providerConfig,order.id,'u1');assert.equal(calls.length,1);assert.equal(calls[0].url,'https://api.mercadopago.com/v1/payments/123456789/refunds');assert.equal(calls[0].options.headers['X-Idempotency-Key'],`refund-${order.id}`);assert.equal(readOrder(db,order.id).status,'cancellation_requested');assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get('demo-vestido-aurora-M').stock,4);applyProviderPayment(db,providerConfig,providerPayment(order,{status:'refunded'}));assert.equal(readOrder(db,order.id).status,'refunded');assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get('demo-vestido-aurora-M').stock,5);}finally{db.close();}
});
test('auditoria é append-only e registra antes e depois',()=>{
  const db=fixture();try{addAudit(db,'u1','test','target',{value:1},{value:2});assert.throws(()=>db.prepare('UPDATE audit_log SET operation=?').run('changed'),/append only/);assert.throws(()=>db.prepare('DELETE FROM audit_log').run(),/append only/);assert.equal(JSON.parse(db.prepare('SELECT after_json FROM audit_log').get().after_json).value,2);}finally{db.close();}
});
test('última unidade sob duas conexões concorrentes gera um único pedido',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'biare-race-'));const filename=path.join(dir,'db.sqlite');const db=fixture(filename);db.prepare("UPDATE variants SET stock=1 WHERE id='demo-vestido-aurora-M'").run();db.close();
  const workers=['u1','u2'].map(userId=>new Worker(new URL('./stock-worker.mjs',import.meta.url),{workerData:{databasePath:filename,userId,input:draft({addressId:`a-${userId}`})}}));
  try{await Promise.all(workers.map(w=>once(w,'message')));const promises=workers.map(w=>once(w,'message'));workers.forEach(w=>w.postMessage('go'));const result=(await Promise.all(promises)).map(([message])=>message);assert.equal(result.filter(r=>r.success).length,1);const check=openDb(filename);try{assert.equal(check.prepare('SELECT COUNT(*) AS count FROM orders').get().count,1);assert.equal(check.prepare('SELECT stock FROM variants WHERE id=?').get('demo-vestido-aurora-M').stock,0);}finally{check.close();}}finally{await Promise.all(workers.map(w=>w.terminate()));await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:50});}
});
test('backup consistente restaura dados e recusa sobrescrever destino',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'biare-backup-'));const db=fixture(path.join(dir,'source.sqlite'));
  try{const order=placeOrder(db,config,'u1',draft());const backup=await backupDatabase(db,path.join(dir,'backup.sqlite'));const restored=await restoreBackup(backup,path.join(dir,'restored.sqlite'));const check=openDb(restored);assert.equal(readOrder(check,order.id).totalCents,19990);assert.equal(check.prepare('PRAGMA integrity_check').get().integrity_check,'ok');check.close();await assert.rejects(restoreBackup(backup,restored),/exist/i);}finally{db.close();await rm(dir,{recursive:true,force:true});}
});
test('carga ilustrativa é recusada em produção e em base já preenchida',()=>{
  const db=fixture();try{assert.throws(()=>seedDemo(db,{demoMode:true,production:true}),/fora de produção/);assert.throws(()=>seedDemo(db,config),/base vazia/);assert.equal(db.prepare("SELECT version FROM schema_migrations WHERE version='002_commerce'").get().version,'002_commerce');}finally{db.close();}
});

async function apiFixture(t){
  const db=fixture();const dir=await mkdtemp(path.join(tmpdir(),'biare-upload-'));const app=express();app.use(express.json());app.use((req,res,next)=>{req.user={id:req.get('x-test-user')||'u1',role:req.get('x-test-admin')?'admin':'customer'};next();});const requireUser=(req,res,next)=>next();const requireAdmin=(req,res,next)=>req.user.role==='admin'?next():res.status(403).json({error:'Acesso negado'});app.use('/api',createCommerceRouter({db,config:{...config,uploadsPath:dir},requireUser,requireAdmin}));app.use((err,req,res,next)=>{if(res.headersSent)return next(err);res.status(err.status||400).json({error:err.message});});const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true});});return{db,dir,url:`http://127.0.0.1:${server.address().port}/api`};
}
test('API de catálogo filtra sem injeção e não expõe administração ao cliente',async t=>{
  const {url}=await apiFixture(t);let response=await fetch(`${url}/products?category=vestidos&size=M&sort=price-asc`);let body=await response.json();assert.equal(body.total,2);assert.ok(body.products[0].priceCents<body.products[1].priceCents);assert.deepEqual(body.facets.sizes,['PP','P','M','G','GG']);assert.deepEqual(body.facets.colors,['Areia','Natural','Off-white','Preto','Violeta']);response=await fetch(`${url}/products?q=${encodeURIComponent("%' OR 1=1 --")}`);body=await response.json();assert.equal(body.total,0);assert.equal(body.facets.colors.length,5);for(const sort of ['toString','__proto__','constructor']){response=await fetch(`${url}/products?sort=${sort}`);assert.equal(response.status,200);assert.equal((await response.json()).total,8);}response=await fetch(`${url}/admin/customers`);assert.equal(response.status,403);
});
test('API de cancelamento mantém estoque consistente e notificação persistente',async t=>{
  const {url,db}=await apiFixture(t);const order=placeOrder(db,config,'u1',draft());let response=await fetch(`${url}/orders/${order.id}/cancel`,{method:'POST'});assert.equal(response.status,200);assert.equal((await response.json()).order.status,'cancelled');assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get('demo-vestido-aurora-M').stock,5);response=await fetch(`${url}/orders/${order.id}`,{headers:{'x-test-user':'u2'}});assert.equal(response.status,404);assert.equal(db.prepare("SELECT COUNT(*) AS count FROM notifications WHERE kind='new_order'").get().count,1);
});
test('consulta de tentativa reconcilia pedido apenas da proprietária e nunca cria pedido',async t=>{
  const {url,db}=await apiFixture(t);const input=draft();const order=placeOrder(db,config,'u1',input);let response=await fetch(`${url}/orders/attempt/${input.idempotencyKey}`);assert.equal(response.status,200);assert.equal((await response.json()).order.id,order.id);response=await fetch(`${url}/orders/attempt/${input.idempotencyKey}`,{headers:{'x-test-user':'u2'}});assert.equal(response.status,404);assert.equal((await response.json()).error,'Pedido não encontrado para esta tentativa.');response=await fetch(`${url}/orders/attempt/${randomUUID()}`);assert.equal(response.status,404);response=await fetch(`${url}/orders/attempt/invalid`);assert.equal(response.status,400);assert.equal(db.prepare('SELECT COUNT(*) AS count FROM orders').get().count,1);assert.equal(db.prepare('SELECT stock FROM variants WHERE id=?').get(input.items[0].variantId).stock,4);
});
test('administração salva variações, desativa sem apagar histórico e audita alterações',async t=>{
  const {url,db}=await apiFixture(t);const headers={'x-test-admin':'yes','Content-Type':'application/json'};const input={name:'Peça para teste',slug:'peca-para-teste',description:'Descrição verificada no teste de cadastro.',category:'vestidos',priceCents:10000,images:['/assets/product-vestido.svg'],variants:[{size:'M',color:'Preto',stock:2}]};let response=await fetch(`${url}/admin/products`,{method:'POST',headers,body:JSON.stringify(input)});assert.equal(response.status,201);const product=(await response.json()).product;assert.equal(product.variants[0].stock,2);response=await fetch(`${url}/admin/products`,{method:'POST',headers,body:JSON.stringify(input)});assert.equal(response.status,409);response=await fetch(`${url}/admin/products/${product.id}`,{method:'PUT',headers,body:JSON.stringify({...input,priceCents:9000,variants:[{...input.variants[0],id:product.variants[0].id,stock:3}]})});assert.equal(response.status,200);assert.equal((await response.json()).product.priceCents,9000);response=await fetch(`${url}/admin/products/${product.id}`,{method:'DELETE',headers,body:JSON.stringify({confirm:true})});assert.equal(response.status,200);assert.equal(db.prepare('SELECT active FROM products WHERE id=?').get(product.id).active,0);response=await fetch(`${url}/products/${product.slug}`);assert.equal(response.status,404);response=await fetch(`${url}/admin/audit`,{headers});assert.equal(response.status,200);assert.equal((await response.json()).events.length,3);
});
test('upload rejeita SVG executável e reprocessa imagem real removendo extensão original',async t=>{
  const {url,dir}=await apiFixture(t);let form=new FormData();form.set('image',new Blob(['<svg><script>alert(1)</script></svg>'],{type:'image/svg+xml'}),'photo.png');let response=await fetch(`${url}/admin/images`,{method:'POST',headers:{'x-test-admin':'yes'},body:form});assert.equal(response.status,400);const image=await sharp({create:{width:100,height:100,channels:3,background:'#222'}}).jpeg().toBuffer();form=new FormData();form.set('image',new Blob([image],{type:'text/plain'}),'../../attack.php');response=await fetch(`${url}/admin/images`,{method:'POST',headers:{'x-test-admin':'yes'},body:form});assert.equal(response.status,201);const body=await response.json();assert.match(body.url,/^\/media\/[a-f0-9-]+\.webp$/);assert.ok((await stat(path.join(dir,path.basename(body.url)))).size>0);
});
