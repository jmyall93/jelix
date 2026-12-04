import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {pbkdf2Sync,randomBytes,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import worker from '../src/worker.js';
import '../public/product-directory.js';

const path=relative=>new URL('../'+relative,import.meta.url);
const read=relative=>readFileSync(path(relative),'utf8');
const home='https://reylex.fixture.invalid';
const files={
 async fetch(request){
  const p=new URL(request.url).pathname;
  return existsSync(path('public'+p)) ? new Response(request.method==='HEAD'?null:read('public'+p)) : new Response(null,{status:404});
 }
};
const originHeaders={Origin:home,'Content-Type':'application/json'};

test('shared directory renders exactly once per site and does not advertise private areas',()=>{
 execFileSync(process.execPath,[path('scripts/sync-product-links.mjs').pathname,'--check']);
 const catalog=globalThis.REYLEX_PRODUCT_DIRECTORY;
 assert.deepEqual(catalog.map(p=>p.id),['jworks','pulse','trace']);
 for(const page of ['index','products','portal']){
  const html=read('public/'+page+'.html');
  for(const product of catalog)assert.equal(html.split(product.url).length-1,1);
  assert.doesNotMatch(html,/href="[^"]*(?:owner-hq|\/admin)/i);
 }
 assert.match(read('public/owner-hq.html'),/product-directory\.js[\s\S]*owner-hq\.js/);
 assert.match(read('public/portal.html'),/Shared sign-in through REYLEX ID is not available yet/);
 assert.doesNotMatch(read('public/contact.html'),/<(?:form|input)\b|mailto:/i);
});

test('every local anchor and asset on all public pages resolves, including navigation and homepage jump',async()=>{
 for(const name of ['index','products','platform','about','portal','contact']){
  const pathname=name==='index'?'/':'/'+name;
  const result=await worker.fetch(new Request(home+pathname),{ASSETS:files});
  assert.equal(result.status,200);
  const html=await result.text();
  assert.match(html,/aria-controls="site-nav"/);
  const links=html.matchAll(/(?:href|src)="([^"]+)"/g);
  for(const [,href] of links){
   const u=new URL(href,home+pathname);
   if(u.origin!==home)continue;
   const r=await worker.fetch(new Request(u),{ASSETS:files});
   assert.equal(r.status,200,name+': '+href);
   if(u.hash)assert.ok((await r.text()).includes('id="'+u.hash.slice(1)+'"'),name+': '+href);
  }
 }
 assert.equal((await worker.fetch(new Request(home+'/missing-page'),{ASSETS:files})).status,404);
});

test('mobile menu toggles, closes via keyboard or selection and resets on resize',()=>{
 const callbacks={}, handlers={}, mediaHandlers={}, attributes={'aria-expanded':'false'};
 const button={addEventListener:(name,fn)=>callbacks[name]=fn,setAttribute:(key,value)=>attributes[key]=value,getAttribute:key=>attributes[key],focus:()=>callbacks.focused=true};
 let menuOpen=false;
 const nav={classList:{toggle:(_,value)=>menuOpen=value},addEventListener:(name,fn)=>handlers[name]=fn};
 runInNewContext(read('public/app.js'),{document:{querySelector:()=>button,getElementById:()=>nav,addEventListener:(name,fn)=>callbacks[name]=fn},window:{matchMedia:()=>({addEventListener:(name,fn)=>mediaHandlers[name]=fn})}});
 callbacks.click();assert(menuOpen);assert.equal(attributes['aria-expanded'],'true');
 callbacks.keydown({key:'Escape'});assert(!menuOpen);assert(callbacks.focused);
 callbacks.click();mediaHandlers.change();assert(!menuOpen);
 callbacks.click();handlers.click({target:{closest:()=>true}});assert(!menuOpen);
});

test('HQ launches all product destinations and ignores unusable stored links',()=>{
 const created=tag=>({tag,children:[],setAttribute(){},replaceChildren(...nodes){this.children=nodes;},append(...nodes){this.children.push(...nodes);},addEventListener(name,handler){this[name]=handler;}});
 const code=read('public/owner-hq.js').split('// One shared product directory')[1].split('\n').slice(1).join('\n');
 for(const saved of ['broken-json',JSON.stringify({JWORKS_URL:'https://private.fixture.invalid',PULSE_URL:'javascript:invalid',TRACE_URL:'https://user:pass@trace.fixture.invalid'})]){
  const nodes={hqLaunchLinks:created('div'),productConnections:created('div')};
  let persisted=saved;
  runInNewContext(code,{URL,REYLEX_PRODUCT_DIRECTORY:globalThis.REYLEX_PRODUCT_DIRECTORY,document:{getElementById:id=>nodes[id],createElement:created},localStorage:{getItem:()=>persisted,setItem:(_,value)=>persisted=value}});
  const [corporate,jworks,pulse,trace]=nodes.hqLaunchLinks.children;
  assert.equal(corporate.href,'/');
  assert.equal(jworks.href,saved==='broken-json'?'https://jworks.jeffmyall6.workers.dev/':'https://private.fixture.invalid/');
  assert.equal(pulse.href,'https://pulse.jeffmyall6.workers.dev/');
  assert.equal(trace.href,'https://trace.jeffmyall6.workers.dev/');
  assert.equal(pulse.rel,'noopener noreferrer');
  const tile=nodes.productConnections.children[0],input=tile.children[4].children[1];
  input.value='';input.change();
  assert.equal(nodes.hqLaunchLinks.children[1].href,'https://jworks.jeffmyall6.workers.dev/');
  assert.equal(JSON.parse(persisted).JWORKS_URL,undefined);
 }
});

test('hosted HQ requires sign-in even if a stale development variable remains set',async()=>{
 const env={ASSETS:files,DEVELOPMENT_MODE:'true'};
 const config=JSON.parse(read('wrangler.jsonc'));assert.equal(config.vars.DEVELOPMENT_MODE,'false');
 assert.equal(config.assets.run_worker_first,true);assert.equal(config.assets.html_handling,'none');
 for(const p of ['/owner-hq','/owner-hq.html','/owner-hq/','/v3','/quote-intelligence','/quotes.js','/owner-hq.css']){
  const r=await worker.fetch(new Request(home+p),env);
  assert.equal(r.status,302,p);assert.equal(r.headers.get('Location'),home+'/owner-login.html');assert.equal(r.headers.get('Cache-Control'),'no-store');
 }
 assert.equal((await worker.fetch(new Request(home+'/api/me'),env)).status,401);
 assert.equal((await worker.fetch(new Request(home+'/owner-login'),env)).status,200);
});

test('HQ owner signs in on local D1 fixture, private assets remain uncacheable, sign-out clears cookie',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(read('migrations/0001_init.sql'));sqlite.exec(read('migrations/0002_login_attempts.sql'));
 function prepare(text,args=[]){return{bind:(...next)=>prepare(text,next),run:async()=>sqlite.prepare(text).run(...args),first:async()=>sqlite.prepare(text).get(...args)};}
 const email='owner@fixture.invalid',pass='fixture-owner-not-a-production-credential',salt='fixture-only-salt';
 const env={ASSETS:files,DB:{prepare},OWNER_EMAIL:email,OWNER_PASSWORD_SALT:salt,OWNER_PASSWORD_HASH:pbkdf2Sync(pass,salt,310000,32,'sha256').toString('base64url'),SESSION_SECRET:'local-fixture-only-secret'};
 const call=(route,opts={})=>worker.fetch(new Request(home+route,opts),env);
 const login=password=>call('/api/auth/login',{method:'POST',headers:originHeaders,body:JSON.stringify({email,password})});
 assert.equal((await login('incorrect')).status,401);
 const result=await login(pass);assert.equal(result.status,200);
 const set=result.headers.get('Set-Cookie');assert.match(set,/HttpOnly; Secure; SameSite=Strict/);
 const headers={Cookie:set.split(';')[0]};
 const privatePage=await call('/owner-hq',{headers});
 assert.equal(privatePage.status,200);
 assert.equal(privatePage.headers.get('Cache-Control'),'no-store');
 assert.match(await privatePage.text(),/hqLaunchLinks/);
 assert.equal((await (await call('/api/me',{headers})).json()).email,email);
 const logout=await call('/api/auth/logout',{method:'POST',headers:{...headers,...originHeaders}});
 assert.equal(logout.status,200);
 assert.match(logout.headers.get('Set-Cookie'),/Max-Age=0/);
 assert.equal((await call('/api/me')).status,401);
});

test('owner invite is expiring, single-use, private and creates a usable sign-in',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 for(const f of ['0001_init.sql','0002_login_attempts.sql','0003_owner_account.sql'])sqlite.exec(read('migrations/'+f));
 function prepare(text,args=[]){return{bind:(...next)=>prepare(text,next),run:async()=>({meta:{changes:Number(sqlite.prepare(text).run(...args).changes)}}),first:async()=>sqlite.prepare(text).get(...args)};}
 const email='enrolled-owner@fixture.invalid',password='fixture-only-reylex-owner-setup-pass';
 const token=randomBytes(32).toString('base64url');
 const digest=createHash('sha256').update(token).digest('base64url');
 const env={DB:{prepare},ASSETS:files};
 const call=(p,opts={})=>worker.fetch(new Request(home+p,opts),env);
 const enroll=(key,pw=password,origin=home)=>call('/api/auth/enroll',{method:'POST',headers:{...originHeaders,Origin:origin},body:JSON.stringify({token:key,password:pw})});
 assert.equal((await call('/owner-setup.html')).headers.get('Cache-Control'),'no-store');
 assert.equal((await enroll(token)).status,404);
 sqlite.prepare('INSERT INTO owner_account(id,email,setup_hash,setup_expires) VALUES(1,?,?,?)').run(email,digest,Date.now()-1);
 assert.equal((await enroll(token)).status,404);
 sqlite.prepare('UPDATE owner_account SET setup_expires=?').run(Date.now()+1e5);
 assert.equal((await enroll(randomBytes(32).toString('base64url'))).status,404);
 assert.equal((await enroll(token,'too short')).status,400);
 assert.equal((await enroll(token,password,'https://foreign.fixture.invalid')).status,403);
 const probe=await call('/api/auth/enroll',{method:'POST',headers:originHeaders,body:JSON.stringify({token,password,check_only:true})});
 assert.equal(probe.status,200);
 assert.equal(sqlite.prepare('SELECT password_hash FROM owner_account').get().password_hash,null);
 const raced=await Promise.all([enroll(token),enroll(token)]);
 assert.deepEqual(raced.map(r=>r.status).sort(),[201,404]);
 assert.equal((await enroll(token)).status,404);
 const account=sqlite.prepare('SELECT * FROM owner_account').get();
 assert.equal(account.setup_hash,null);
 assert.equal(account.setup_expires,null);
 assert.equal(account.password_hash,pbkdf2Sync(password,account.password_salt,100000,32,'sha256').toString('base64url'));
 const login=await call('/api/auth/login',{method:'POST',headers:originHeaders,body:JSON.stringify({email,password})});
 assert.equal(login.status,200);
 const cookie=login.headers.get('Set-Cookie').split(';')[0];
 assert.equal((await (await call('/api/me',{headers:{Cookie:cookie}})).json()).email,email);
});
