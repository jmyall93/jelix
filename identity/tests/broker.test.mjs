import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash,randomBytes } from 'node:crypto';
import { createBroker,redeemIdentity,identityOrigin } from '../src/broker.js';
function setup(){
 const d=new DatabaseSync(':memory:');d.exec(readFileSync(new URL('../migrations/0001_identity.sql',import.meta.url),'utf8'));
 function prep(q,args=[]){return {bind:(...a)=>prep(q,a),run:async()=>d.prepare(q).run(...args),first:async()=>d.prepare(q).get(...args)??null};}
 const issuer='https://test-issuer.fixture.invalid';
 let allow=true, badNonce=false, flow;
 const env={IDENTITY_PILOT:'true',OIDC_ISSUER:issuer,OIDC_CLIENT_ID:'fixture',OIDC_CLIENT_SECRET:'fixture',ID_DB:{prepare:prep},HQ_ACCESS:{fetch:async req=>{
  assert.equal(new URL(req.url).origin,'https://reylex.hq.internal');
  const data=await req.json();assert.equal(data.issuer,issuer);assert.equal(data.subject,'owner-fixture-subject');
  return Response.json({grants:allow?[{organization_id:'org-1',native_company_id:'company-'+data.product,native_user_id:'user-'+data.product}]:[]});
 }}};
 const oidc={async start(_e,f){flow=f;const u=new URL('/auth',issuer);u.searchParams.set('state',f.state);return u.href;},async verify(_e,_u,f){
  assert.equal(f.state,flow.state);assert.equal(f.nonce,flow.nonce);assert.equal(f.verifier,flow.verifier);
  if(badNonce)throw Error('test OIDC rejection');
  return {iss:issuer,sub:'owner-fixture-subject'};
 }};
 return {app:createBroker(oidc),env,d,setAccess:v=>allow=v,rejectOidc:()=>badNonce=true};
}
const digest=s=>createHash('sha256').update(s).digest('base64url');
const token=()=>randomBytes(32).toString('base64url');
function request(app,env,path,{cookie='',method='GET',origin}={}){
 return app.fetch(new Request(identityOrigin+path,{method,headers:{Cookie:cookie,...(origin?{Origin:origin}:{})}}),env);
}
const cook=(r,n)=>r.headers.getSetCookie().find(c=>c.startsWith(n+'='))?.split(';')[0];
async function accept(x,product='pulse'){
 const verifier=token(),start=await request(x.app,x.env,'/identity/launch?product='+product+'&challenge='+digest(verifier));
 assert.equal(start.status,303);
 const state=new URL(start.headers.get('Location')).searchParams.get('state');
 const callback='/identity/callback?state='+state+'&code=fake-provider-code';
 assert.equal((await request(x.app,x.env,callback)).status,403);
 const flowCookie=cook(start,'__Host-reylex_flow');
 const sign=await request(x.app,x.env,callback,{cookie:flowCookie});
 assert.equal(sign.status,303);assert.equal((await request(x.app,x.env,callback,{cookie:flowCookie})).status,403);
 const auth=cook(sign,'__Host-reylex_id');assert(auth);assert(sign.headers.getSetCookie().some(x=>x.includes('Secure; HttpOnly; SameSite=Lax')));
 return {auth,next:new URL(sign.headers.get('Location')),verifier};
}
function exchange(env,who,v,c,origin='https://identity.'+who+'.internal'){
 return redeemIdentity(new Request(origin+'/redeem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:c,verifier:v})}),env,who);
}

test('one provider sign-in launches distinct products, with private proof-bound exchange and no replay',async()=>{
 const x=setup();
 const {auth,next,verifier}=await accept(x);
 const r=await request(x.app,x.env,next.pathname+next.search,{cookie:auth});
 assert.equal(r.status,303);const pulse=new URL(r.headers.get('Location'));
 assert.equal(pulse.href.startsWith('https://pulse.jeffmyall6.workers.dev/api/reylex/callback?'),true);
 const c=pulse.searchParams.get('code');
 assert.equal((await exchange(x.env,'trace',verifier,c)).status,403);
 assert.equal((await exchange(x.env,'pulse',token(),c)).status,403);
 assert.equal((await exchange(x.env,'pulse',verifier,c,'https://foreign.fixture.invalid')).status,404);
 assert.deepEqual(await (await exchange(x.env,'pulse',verifier,c)).json(),{company_id:'company-pulse',user_id:'user-pulse'});
 assert.equal((await exchange(x.env,'pulse',verifier,c)).status,403);
 const v=token(),other=await request(x.app,x.env,'/identity/launch?product=jworks&challenge='+digest(v),{cookie:auth});
 assert.match(other.headers.get('Location'),/^https:\/\/jworks\.jeffmyall6\.workers\.dev\//);
 assert.equal(x.d.prepare('SELECT count(*) as n FROM identity_sessions').get().n,1);
 assert.equal((await request(x.app,x.env,'/redeem')).status,404);
});

test('revoking HQ access before redeem or logging out blocks outstanding launch tickets',async()=>{
 const x=setup(),{auth,next,verifier}=await accept(x,'trace');
 const launch=()=>request(x.app,x.env,next.pathname+next.search,{cookie:auth});
 const r=await launch(),c=new URL(r.headers.get('Location')).searchParams.get('code');
 x.setAccess(false);assert.equal((await exchange(x.env,'trace',verifier,c)).status,403);assert.equal((await launch()).status,403);
 x.setAccess(true);
 const issued=new URL((await launch()).headers.get('Location')).searchParams.get('code');
 const noOrigin=await request(x.app,x.env,'/identity/logout',{method:'POST',cookie:auth});assert.equal(noOrigin.status,403);
 const yes=await request(x.app,x.env,'/identity/logout',{method:'POST',origin:identityOrigin,cookie:auth});assert.equal(yes.status,303);
 assert.equal((await exchange(x.env,'trace',verifier,issued)).status,403);
});

test('disabled or unconfigured pilot does not allow identity flow',async()=>{
 const x=setup(),route='/identity/launch?product=pulse&challenge='+digest(token());
 const env={...x.env,IDENTITY_PILOT:'false'};
 assert.equal((await request(x.app,env,route)).status,503);
 assert.equal((await (await request(x.app,env,'/api/health')).json()).pilot_enabled,false);
 assert.equal(x.d.prepare('SELECT count(*) as n FROM oidc_flows').get().n,0);
 assert.equal((await request(x.app,x.env,'/identity/launch?product=pulse-admin&challenge='+digest(token()))).status,403);
});
