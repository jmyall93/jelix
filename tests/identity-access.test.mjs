import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {handleIdentityAccess,lookupIdentityAccess} from '../src/identity-access.js';
const migration=readFileSync(new URL('../migrations/0004_identity_access.sql',import.meta.url),'utf8');

test('owner-only central access uses verified immutable native links and no native writes',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(migration);db.exec(migration);
 function stmt(sql,params=[]){return{bind:(...a)=>stmt(sql,a),first:async()=>db.prepare(sql).get(...params)??null,all:async()=>({results:db.prepare(sql).all(...params)}),run:async()=>({meta:{changes:Number(db.prepare(sql).run(...params).changes)}})};}
 const native={active:'native-user-id',disabled:'old-user-id',other:'other-id'};
 const writeLog=[], issuer='https://id.example.invalid', origin='https://hq.example.invalid';
 const provider=(product)=>({async fetch(req){
  assert.equal(req.headers.get('X-Reylex-Actor'),'owner@example.invalid');
  assert.equal(req.method,'GET');
  assert.equal(req.headers.get('Cookie'),null);
  const u=new URL(req.url);assert.equal(u.origin,'https://'+product+'.hq.internal');writeLog.push(u.pathname);
  if(u.pathname==='/companies')return Response.json({companies:[{id:'north'},{id:'south'}]});
  if(u.pathname==='/companies/north/users')return Response.json({users:[{id:native.active,disabled_at:null},{id:native.disabled,active:false},{id:'missing-state'}]});
  if(u.pathname==='/companies/south/users')return Response.json({users:[{id:native.other,active:true}]});
  return Response.json({}, {status:404});
 }});
 const env={DB:{prepare:stmt,async batch(q){
  db.exec('BEGIN');try{const out=[];for(const s of q)out.push(await s.run());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}
 }},REYLEX_OIDC_ISSUER:issuer,PULSE_ADMIN:provider('pulse'),JWORKS_ADMIN:provider('jworks')};
 const path='/api/identity/access/entitlements';
 async function call(part='',method='GET',body,actor='owner@example.invalid',source=origin){
  const res=await handleIdentityAccess(new Request(origin+path+part,{method,headers:{'Content-Type':'application/json',Origin:source,Cookie:'not-forwarded'},...(body===undefined?{}:{body:JSON.stringify(body)})}),env,actor);
  return {status:res.status,data:await res.json()};
 }
 const grant={organization_id:'north-central',native_company_id:'north',product:'pulse',ends_at:null};
 assert.equal((await call('','GET',undefined,null)).status,401);
 assert.equal((await call('','GET',undefined,'development-owner')).status,401);
 assert.equal((await call('','POST',grant,'owner@example.invalid','https://foreign.example.invalid')).status,403);
 assert.equal((await call('','POST',{...grant,native_company_id:'wrong'})).status,404);
 assert.equal((await call('','POST',{...grant,product:'trace'})).status,503);
 assert.equal((await call('','POST',{...grant,seat_limit:25})).status,400);
 assert.equal((await call('','POST',{...grant,ends_at:Date.now()-1000})).status,400);
 const first=await call('','POST',grant);assert.equal(first.status,201);
 const e=first.data.entitlement.id;
 assert.equal((await call('','POST',{...grant,organization_id:'foreign-org'})).status,409);
 assert.equal((await call('/'+e,'PATCH',{native_company_id:'south'})).status,400);
 const subj='opaque-provider-subject';
 const link={issuer,subject:subj,native_user_id:native.active};
 assert.equal((await call('/'+e+'/links','POST',{...link,issuer:'https://other.example.invalid'})).status,400);
 assert.equal((await call('/'+e+'/links','POST',{...link,native_user_id:native.disabled})).status,404);
 assert.equal((await call('/'+e+'/links','POST',{...link,native_user_id:native.other})).status,404);
 assert.equal((await call('/'+e+'/links','POST',{...link,native_user_id:'missing-state'})).status,404);
 let r=await call('/'+e+'/links','POST',link);assert.equal(r.status,201);
 const l=r.data.link.id;
 assert.equal((await call('/'+e+'/links','POST',{...link,subject:'another-provider-subject'})).status,409);
 assert.equal((await call('/'+e+'/links')).data.links.length,1);
 const claims=(i=issuer,s=subj,p='pulse',now=Date.now())=>lookupIdentityAccess(env.DB,i,s,p,now);
 assert.deepEqual((await claims()).map(x=>({...x})),[{entitlement_id:e,link_id:l,organization_id:'north-central',native_company_id:'north',native_user_id:native.active,ends_at:null}]);
 assert.deepEqual(await claims('https://other.example.invalid'),[]);
 assert.deepEqual(await claims(issuer,'a-different-subject'),[]);
 assert.deepEqual(await claims(issuer,subj,'jworks'),[]);
 assert.equal((await call('/'+e+'/links/'+l,'PATCH',{state:'suspended'})).status,200);
 assert.deepEqual(await claims(),[]);
 assert.equal((await call('/'+e+'/links/'+l,'PATCH',{state:'active'})).status,200);
 assert.equal((await claims()).length,1);
 const expires=Date.now()+300000;
 assert.equal((await call('/'+e,'PATCH',{ends_at:expires})).status,200);
 assert.equal((await claims(issuer,subj,'pulse',expires-1)).length,1);
 assert.deepEqual(await claims(issuer,subj,'pulse',expires),[]);
 assert.equal((await call('/'+e,'PATCH',{state:'suspended'})).status,200);
 assert.deepEqual(await claims(),[]);
 assert.equal((await call('/'+e,'PATCH',{state:'active',ends_at:null})).status,200);
 assert.equal((await claims()).length,1);
 assert.equal((await call('/'+e,'DELETE')).status,405);
 assert.equal(db.prepare('SELECT count(*) AS n FROM identity_access_audit').get().n,7);
 assert(!JSON.stringify(db.prepare('SELECT * FROM identity_access_audit').all()).includes(subj));
 assert(writeLog.every(x=>x==='/companies'||x==='/companies/north/users'));
});
