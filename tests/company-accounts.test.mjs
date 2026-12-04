import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {companyAccounts} from '../src/company-accounts.js';
import worker from '../src/worker.js';
const origin='https://reylex.fixture.invalid',root='/api/company-accounts',actor='owner@example.invalid';
function setup(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(readFileSync(new URL('../migrations/0005_company_workspace.sql',import.meta.url),'utf8'));
 function prep(sql,args=[]){return{bind:(...a)=>prep(sql,a),first:async()=>sqlite.prepare(sql).get(...args)??null,all:async()=>({results:sqlite.prepare(sql).all(...args)}),run:async()=>({meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}})}}
 const log=[],native={pulse:[{id:'fixture-co',name:'Fixture company',plan:'legacy',seat_limit:4,active_users:2}],jworks:[{id:'native-jworks-uuid',login_code:'FIXTURE-CO',name:'Fixture company',plan:'Standard',seat_limit:9,active_users:1}],trace:[]};
 const interrupted=new Set();
 const bind=product=>({fetch:async req=>{
  const {hostname,pathname}=new URL(req.url);
  assert.equal(hostname,product+'.hq.internal');assert.equal(req.headers.get('X-Reylex-Actor'),actor);
  const method=req.method,v=method==='GET'?null:await req.json();log.push({product,pathname,method});
  if(method==='GET')return Response.json({companies:native[product]});
  if(method==='POST'){
   const item={id:product==='trace'?v.id.toUpperCase():'generated-id',name:v.name,plan:v.plan,seat_limit:v.seat_limit,active_users:1};
   native[product].push(item);if(interrupted.has(product))return Response.json({error:'network interrupted'},{status:503});
   return Response.json({company:item},{status:201});
  }
  const item=native[product].find(c=>pathname==='/companies/'+c.id);
  if(!item)return Response.json({error:'not found'},{status:404});
  if(v.seat_limit<item.active_users)return Response.json({error:'seat limit'},{status:409});
  Object.assign(item,v);return Response.json({ok:true});
 }});
 const env={DB:{prepare:prep,async batch(ops){sqlite.exec('BEGIN');try{for(const s of ops)await s.run();sqlite.exec('COMMIT');}catch(e){sqlite.exec('ROLLBACK');throw e;}}},PULSE_ADMIN:bind('pulse'),JWORKS_ADMIN:bind('jworks'),TRACE_ADMIN:bind('trace')};
 const req=(path=root,method='GET',body,requestOrigin=origin)=>companyAccounts(new Request(origin+path,{method,headers:{Origin:requestOrigin,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env,actor,path);
 return {env,req,sqlite,native,log,interrupted};
}
const admin={name:'Fixture owner',email:'fixture@valid.invalid',username:'fixture-user',password:'local-only-long-password'};
test('one company links exact existing tenants and provisions another product; seats and plans write to the correct provider',async()=>{
 const {req,native,log,env}=setup();
 let before=await (await req()).json();assert.equal(before.organizations.length,0);assert.equal(before.unlinked.pulse.length,1);assert.equal(before.unlinked.jworks.length,1);
 const unauth=await worker.fetch(new Request(origin+root),env);assert.equal(unauth.status,401);
 assert.equal((await req(root,'POST',{name:'Company',company_code:'hq-company'},'https://other.invalid')).status,403);
 let created=await req(root,'POST',{name:'Fixture HQ company',company_code:'hq-company',source:{product:'pulse',native_company_id:'fixture-co'}});
 assert.equal(created.status,201);const org=(await created.json()).id,path=product=>root+'/'+org+'/products/'+product;
 let d=await (await req()).json();assert.equal(d.organizations[0].products[0].native_company_id,'fixture-co');assert.equal(d.unlinked.jworks.length,1);assert.equal(d.organizations[0].products.length,1);
 assert.equal((await req(path('jworks'),'POST',{mode:'link',native_company_id:'FIXTURE-CO'})).status,404);
 assert.equal((await req(path('jworks'),'POST',{mode:'link',native_company_id:'native-jworks-uuid'})).status,201);
 const rr=await req(path('trace'),'POST',{mode:'create',company_code:'hq-company',plan:'Enterprise',seat_limit:7,administrator:admin}); assert.equal(rr.status,201,await rr.text());
 assert.equal((await req(path('trace'),'PATCH',{plan:'Professional',seat_limit:13})).status,200);
 assert.equal((await req(path('pulse'),'PATCH',{plan:'legacy',seat_limit:1})).status,409);
 assert.equal((await req(path('pulse'),'PATCH',{plan:'legacy',seat_limit:6})).status,200);
 assert.equal(native.pulse[0].name,'Fixture company');assert.equal(native.pulse[0].seat_limit,6);assert.equal(native.trace[0].seat_limit,13);assert.equal(native.jworks[0].seat_limit,9);
 const after=await (await req()).json();assert.deepEqual(after.organizations[0].products.map(x=>x.product).sort(),['jworks','pulse','trace']);assert.equal(after.unlinked.jworks.length,0);
 assert.equal(log.filter(x=>x.method==='POST').length,1);
 assert(!JSON.stringify(after).includes(admin.password));
 assert.equal((await req(root,'POST',{name:'Duplicate',company_code:'other-org',source:{product:'pulse',native_company_id:'fixture-co'}})).status,409);
 assert.equal((await (await req()).json()).organizations.length,1);
});

test('unknown provisioning outcome is reserved and can reconcile only the matching native product',async()=>{
 const {req,interrupted,log,native}=setup();
 interrupted.add('trace');
 const org=(await (await req(root,'POST',{name:'Fixture HQ company',company_code:'hq-company'})).json()).id,p=root+'/'+org+'/products/trace';
 const make={mode:'create',company_code:'hq-company',plan:'Standard',seat_limit:3,administrator:admin};
 assert.equal((await req(p,'POST',make)).status,502);
 assert.equal((await req(p,'POST',make)).status,409);
 assert.equal(log.filter(x=>x.product==='trace'&&x.method==='POST').length,1);
 assert.equal((await req(p,'POST',{mode:'cancel_pending'})).status,409);
 native.trace.push({id:'OTHER',name:'Other',plan:'Pilot',seat_limit:10});
 assert.equal((await req(p,'POST',{mode:'link',native_company_id:'OTHER'})).status,409);
 assert.equal((await req(p,'POST',{mode:'link',native_company_id:'HQ-COMPANY'})).status,201);
 const result=await (await req()).json();assert.equal(result.organizations[0].products[0].native_company_id,'HQ-COMPANY');
});
