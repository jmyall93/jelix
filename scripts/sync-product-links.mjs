// Run from any directory. Pass --check to verify the published static cards match the registry.
import {readFileSync,writeFileSync} from 'node:fs';
import '../public/product-directory.js';
const products=globalThis.REYLEX_PRODUCT_DIRECTORY;
const escape=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const card=p=>`<article><small>${escape(p.status)}</small><h3>${escape(p.name)}</h3><p>${escape(p.description)}</p><a class="product-btn" href="${escape(p.url)}">${escape(p.label)} <span aria-hidden="true">↗</span></a></article>`;
const portal=p=>`<a class="portal-card" href="${escape(p.url)}"><small>${escape(p.status)}</small><h2>${escape(p.name)}</h2><p>${escape(p.description)}</p><b>${escape(p.label)} <span aria-hidden="true">↗</span></b></a>`;
const region=/<!-- product-directory:start -->[\s\S]*?<!-- product-directory:end -->/;
for(const [page,template] of [['index',card],['products',card],['portal',portal]]){
 const file=new URL(`../public/${page}.html`,import.meta.url);
 const before=readFileSync(file,'utf8');
 if(!region.test(before))throw Error('Missing product directory region in '+page);
 const after=before.replace(region,()=>['<!-- product-directory:start -->',...products.map(template),'<!-- product-directory:end -->'].join('\n'));
 if(process.argv.includes('--check')){
  if(before!==after)throw Error('Product links out of sync in '+page);
 }else if(before!==after)writeFileSync(file,after);
}
