import test from 'node:test';
import assert from 'node:assert/strict';
import {pbkdf2Sync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../src/worker.js';

const origin='https://reylex.fixture.invalid', api='/api/product-admin';
const realPassword='fixture-only-never-used-on-a-live-website';
const fixtures=new Map(), calls=[];
const sample={id:'qa-tenant',name:'QA Tenant',plan:'Pilot',seat_limit:2,administrator:{name:'Fixture Owner',email:'fixture@example.invalid',username:'qa-owner',password:'fixture-user-pw-not-real'}};
const binding={async fetch(req){
  const {hostname,pathname}=new URL(req.url),method=req.method,actor=req.headers.get('X-Reylex-Actor');
  const output={json:(value,status=200)=>Response.json(value,{status})};
  assert.equal(hostname,'pulse.hq.internal');
  assert.equal(actor,'hq-admin@example.invalid');
  assert.equal(req.headers.get('Cookie'),null);
  const b=method==='GET'?null:await req.json();
  calls.push({pathname,method,b});
  if(pathname==='/companies'&&method==='POST'){
    const {administrator,...c}=b;fixtures.set(c.id,{company:{...c,active_users:1},users:[{id:'root-1',...administrator,disabled_at:null}]});
    return output.json({id:c.id,user_id:'root-1',password_hash:'must-not-leave-product'},201);
  }
  if(pathname==='/companies')return output.json({companies:[...fixtures.values()].map(({company})=>({...company,password_hash:'must-not-leave-product'}))});
  const [, ,id,sub,user]=pathname.split('/'),record=fixtures.get(id);
  if(!record)return output.json({error:'internal detail'},404);
  if(!sub){Object.assign(record.company,b);return output.json({ok:true});}
  if(method==='GET')return output.json({users:record.users});
  if(method==='POST'){
   if(record.users.filter(u=>!u.disabled_at).length>=record.company.seat_limit)return output.json({error:'internal seat message'},409);
   record.users.push({id:'user-'+record.users.length,...b,disabled_at:null});
   return output.json({id:record.users.at(-1).id},201);
  }
  Object.assign(record.users.find(u=>u.id===user),{role:b.role,disabled_at:b.active?null:'fixture-timestamp',password:b.password});
  return output.json({ok:true});
}};
const sqlite=new DatabaseSync(':memory:');
for(const file of ['0001_init.sql','0002_login_attempts.sql','0003_owner_account.sql'])sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
function prepare(statement,args=[]){return {bind:(...next)=>prepare(statement,next),run:async()=>sqlite.prepare(statement).run(...args),first:async()=>sqlite.prepare(statement).get(...args)};}
const env={PULSE_ADMIN:binding,DB:{prepare},OWNER_EMAIL:'hq-admin@example.invalid',OWNER_PASSWORD_HASH:pbkdf2Sync(realPassword,'fixture-salt',310000,32,'sha256').toString('base64url'),OWNER_PASSWORD_SALT:'fixture-salt',SESSION_SECRET:'fixture-not-production',ASSETS:{fetch:async()=>new Response('fixture asset')}};
const call=(path,{method='GET',body,cookie='',headers={}}={})=>worker.fetch(new Request(origin+path,{
 method,headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie,...headers},
 ...(body===undefined?{}:{body:JSON.stringify(body)})
}),env);

test('product records are modified through the bound service only, with owner access and no secret responses',async()=>{
 assert.equal((await call('/product-accounts.html')).status,302);
 assert.equal((await call(api+'/pulse/companies',{headers:{'X-Reylex-Actor':'hq-admin@example.invalid'}})).status,401);
 assert.equal(calls.length,0);
 const signIn=await call('/api/auth/login',{method:'POST',body:{email:env.OWNER_EMAIL,password:realPassword}});
 const cookie=signIn.headers.get('Set-Cookie').split(';')[0];
 assert.equal((await call('/product-accounts.html',{cookie})).status,200);
 assert.equal((await call('/product-accounts.js',{cookie})).headers.get('Cache-Control'),'no-store');
 const directory=await (await call(api,{cookie})).json();
 assert.deepEqual(directory.products.map(x=>[x.id,x.connected]),[['pulse',true],['jworks',false],['trace',false]]);
 assert.equal((await call(api+'/trace/companies',{cookie})).status,503);
 assert.equal((await call(api+'/pulse/companies',{method:'POST',body:sample,cookie,headers:{Origin:'https://outside.fixture.invalid'}})).status,403);
 assert.equal((await call(api+'/pulse/companies',{method:'POST',body:sample,cookie,headers:{'Content-Type':'text/plain'}})).status,400);
 assert.equal(calls.length,0);
 let created=await call(api+'/pulse/companies',{method:'POST',body:{...sample,session_key:'spoofed',administrator:{...sample.administrator,role:'viewer',hash:'fake'}},cookie,headers:{'X-Reylex-Actor':'forged@example.invalid'}});
 assert.equal(created.status,201);
 assert.deepEqual(await created.json(),{ok:true,id:'qa-tenant',user_id:'root-1'});
 assert.equal(calls[0].b.administrator.role,'admin');
 assert.equal(calls[0].b.administrator.hash,undefined);
 assert.equal(calls[0].b.session_key,undefined);
 assert.equal((await (await call(api+'/pulse/companies',{cookie})).json()).companies[0].password_hash,undefined);
 const u={name:'Test User',email:'qa2@example.invalid',username:'tech',role:'technician',password:sample.administrator.password};
 const userPath=api+'/pulse/companies/qa-tenant/users';
 assert.equal((await call(userPath,{method:'POST',body:u,cookie})).status,201);
 assert.equal((await call(userPath,{method:'POST',body:u,cookie})).status,409);
 assert.equal((await call(api+'/pulse/companies/qa-tenant',{method:'PATCH',body:{name:'QA Renamed',seat_limit:3,plan:'Pilot'},cookie})).status,200);
 assert.equal((await call(userPath+'/user-1',{method:'PATCH',body:{role:'viewer',active:false,password:u.password},cookie})).status,200);
 const result=await (await call(userPath,{cookie})).json();
 assert.equal(result.users[1].active,false);
 assert(!JSON.stringify(result).includes(u.password));
 assert.equal((await call(userPath+'/user-1',{method:'DELETE',cookie})).status,405);
 assert.equal((await call(api+'/pulse/companies/qa-tenant/audit',{cookie})).status,404);
});

test('loopback development mode never grants product-account access',async()=>{
 const response=await worker.fetch(new Request('http://localhost'+api+'/pulse/companies'),{...env,DEVELOPMENT_MODE:'true'});
 assert.equal(response.status,401);
});
