import { pathToFileURL } from 'node:url';
import { openDb } from '../src/db.mjs';
import { getConfig } from '../src/config.mjs';
import { installCommerceSchema, transaction } from '../src/commerce-schema.mjs';

export function seedDemo(db, config) {
  if (!config.demoMode || config.production) throw new Error('O catálogo ilustrativo só pode ser criado com DEMO_MODE=true fora de produção.');
  installCommerceSchema(db);
  return transaction(db, () => {
    if (db.prepare('SELECT COUNT(*) AS count FROM orders').get().count) throw new Error('Não execute a carga de demonstração em uma base com pedidos.');
    if (db.prepare('SELECT COUNT(*) AS count FROM products').get().count) throw new Error('Use uma base vazia para o catálogo de demonstração.');
    db.prepare("INSERT INTO commerce_meta VALUES ('demo_seed','true')").run();
    const categoryRows=[['vestidos','Vestidos'],['conjuntos','Conjuntos'],['blusas','Blusas'],['partes-de-baixo','Partes de baixo']];
    for(const [slug,name] of categoryRows)db.prepare('INSERT INTO categories VALUES (?,?,?,NULL,1)').run(`demo-${slug}`,name,slug);
    const products=[
      ['vestido-aurora','Vestido Aurora','vestidos',19990,'Preto','vestido',true],
      ['conjunto-essencia','Conjunto Essência','conjuntos',24990,'Natural','conjunto',true],
      ['camisa-brisa','Camisa Brisa','blusas',12990,'Off-white','blusa',true],
      ['calca-pantalona','Calça Pantalona','partes-de-baixo',15990,'Areia','calca',true],
      ['vestido-luna','Vestido Luna','vestidos',17990,'Violeta','vestido',false],
      ['conjunto-serena','Conjunto Serena','conjuntos',22990,'Preto','conjunto',false],
      ['blusa-alma','Blusa Alma','blusas',8990,'Preto','blusa',false],
      ['saia-midi','Saia Midi','partes-de-baixo',11990,'Natural','saia',false]
    ];
    const createdAt=new Date().toISOString();
    for(const [slug,name,category,price,color,image,featured] of products){
      const id=`demo-${slug}`;
      db.prepare('INSERT INTO products VALUES (?,?,?,?,?,?,?,?,1,?,?,?)').run(id,slug,name,`Peça ilustrativa para avaliação da loja. Composição, medidas, fotografias, preço e estoque devem ser substituídos pelo catálogo real da Biarê antes de vender.`, `demo-${category}`,price,price*2,JSON.stringify([`/assets/product-${image}.svg`]),Number(featured),createdAt,createdAt);
      for(const size of ['PP','P','M','G','GG'])db.prepare('INSERT INTO variants VALUES (?,?,?,?,?,1)').run(`${id}-${size}`,id,size,color,5);
    }
    return products.length;
  });
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const config=getConfig(); const db=openDb(config.databasePath);
  try { console.log(`${seedDemo(db,config)} produtos ilustrativos criados. Esta base nunca deve ser usada em produção.`); }
  finally { db.close(); }
}
