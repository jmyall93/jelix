export const identityOrigin='https://reylex-id.jeffmyall6.workers.dev';
export const hqOrigin='https://reylex.hq.internal';
const products=Object.freeze({
 pulse:{label:'PULSE',origin:'https://pulse.jeffmyall6.workers.dev'},
 trace:{label:'TRACE',origin:'https://trace.jeffmyall6.workers.dev'},
 jworks:{label:'JWorks',origin:'https://jworks.jeffmyall6.workers.dev'},
});
const encoder=new TextEncoder(),flowCookie='__Host-reylex_flow',sessionCookie='__Host-reylex_id';
const cookie=(name,value,maxAge)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+maxAge;
const head={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; form-action 'self' https://pulse.jeffmyall6.workers.dev https://trace.jeffmyall6.workers.dev https://jworks.jeffmyall6.workers.dev; base-uri 'none'; frame-ancestors 'none'"};
const html=(body,status=200)=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>REYLEX ID</title><main><h1>REYLEX ID</h1>'+body+'</main></html>',{status,headers:{...head,'Content-Type':'text/html; charset=utf-8'}});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{...head,'Content-Type':'application/json; charset=utf-8'}});
const enc=v=>btoa(String.fromCharCode(...v)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const random=()=>enc(crypto.getRandomValues(new Uint8Array(32)));
const hash=async v=>enc(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(v))));
const code=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=100&&/^[a-zA-Z0-9_-]+$/.test(v);
const escaped=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const configured=e=>e.IDENTITY_PILOT==='true'&&e.ID_DB&&e.HQ_ACCESS&&e.OIDC_ISSUER&&e.OIDC_CLIENT_ID&&e.OIDC_CLIENT_SECRET;
const hasProduct=v=>Object.hasOwn(products,v);
function requestCookie(req,name){return (req.headers.get('Cookie')||'').split(/;\s*/).find(x=>x.startsWith(name+'='))?.slice(name.length+1);}
function redirect(location,cookies=[]){
 const headers=new Headers({...head,Location:location});
 for(const c of cookies)headers.append('Set-Cookie',c);
 return new Response(null,{status:303,headers});
}
const reject=()=>html('<p>This sign-in could not be completed. Return to the product and start again.</p>',403);
const unavailable=()=>html('<p>Shared sign-in is not available for this workspace. Use the product’s existing sign-in.</p>',503);
async function session(req,env){
 const key=requestCookie(req,sessionCookie);if(!code(key))return null;
 return env.ID_DB.prepare('SELECT * FROM identity_sessions WHERE session_hash=? AND expires_at>?').bind(await hash(key),Date.now()).first();
}
async function grants(env,identity,product){
 const r=await env.HQ_ACCESS.fetch(new Request(hqOrigin+'/identity/lookup',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({issuer:identity.issuer,subject:identity.subject,product})
 }));
 if(!r.ok)throw Error('HQ access lookup failed');
 const v=await r.json();
 if(!Array.isArray(v.grants))throw Error('Invalid HQ response');
 return v.grants.filter(g=>validId(g.organization_id)&&validId(g.native_company_id)&&validId(g.native_user_id));
}
async function finish(env,identity,product,challenge,chosen){
 const ticket=random();
 await env.ID_DB.prepare('INSERT INTO product_launch_codes(code_hash,product,challenge,session_hash,issuer,subject,company_id,user_id,expires_at) VALUES(?,?,?,?,?,?,?,?,?)')
 .bind(await hash(ticket),product,challenge,identity.session_hash,identity.issuer,identity.subject,chosen.native_company_id,chosen.native_user_id,Date.now()+60000).run();
 const target=new URL('/api/reylex/callback',products[product].origin);
 target.searchParams.set('code',ticket);
 return redirect(target.href);
}
async function launch(req,env,identity,product,challenge,choice){
 const allowed=await grants(env,identity,product);
 if(!allowed.length)return html('<p>Your REYLEX ID does not have access to this product. Contact your company administrator.</p>',403);
 if(choice){
  const match=allowed.find(a=>a.organization_id===choice);
  return match?finish(env,identity,product,challenge,match):reject();
 }
 if(allowed.length===1)return finish(env,identity,product,challenge,allowed[0]);
 return html('<p>Choose a workspace for '+products[product].label+'.</p><form method="post" action="/identity/launch"><input type="hidden" name="product" value="'+product+'"><input type="hidden" name="challenge" value="'+challenge+'"><label>Workspace <select name="choice" required>'+allowed.map(x=>'<option value="'+escaped(x.organization_id)+'">'+escaped(x.organization_name||x.organization_id)+'</option>').join('')+'</select></label> <button>Open workspace</button></form>');
}
export function createBroker(oidc){
 return {async fetch(req,env){
  const url=new URL(req.url);
  if(url.pathname==='/api/health'&&req.method==='GET')return json({service:'REYLEX ID',pilot_enabled:!!configured(env)});
  if(url.origin!==identityOrigin)return reject();
  if(url.pathname==='/'&&req.method==='GET')return html('<p>One sign-in for PULSE, JWorks and TRACE.</p><p>'+(configured(env)?'Start from your product to sign in.':'The shared sign-in pilot is not enabled.')+'</p>');
  if(!configured(env))return unavailable();
  try{
   if(url.pathname==='/identity/logout'&&req.method==='POST'){
    if(req.headers.get('Origin')!==identityOrigin)return reject();
    const s=await session(req,env);
    if(s)await env.ID_DB.prepare('DELETE FROM identity_sessions WHERE session_hash=?').bind(s.session_hash).run();
    return redirect(identityOrigin+'/',[cookie(sessionCookie,'',0)]);
   }
   if(url.pathname==='/identity/callback'&&req.method==='GET'){
    const state=url.searchParams.get('state'),client=requestCookie(req,flowCookie);
    if(!code(state)||!code(client))return reject();
    const f=await env.ID_DB.prepare('DELETE FROM oidc_flows WHERE state_hash=? AND browser_hash=? AND expires_at>? RETURNING *')
      .bind(await hash(state),await hash(client),Date.now()).first();
    if(!f)return reject();
    const claims=await oidc.verify(env,url,{state,nonce:f.nonce,verifier:f.pkce_verifier});
    if(claims.iss!==env.OIDC_ISSUER||typeof claims.sub!=='string'||!claims.sub||claims.sub.length>255)return reject();
    const value=random();
    await env.ID_DB.prepare('INSERT INTO identity_sessions(session_hash,issuer,subject,expires_at) VALUES(?,?,?,?)')
      .bind(await hash(value),claims.iss,claims.sub,Date.now()+8*3600000).run();
    const next=new URL('/identity/launch',identityOrigin);
    next.searchParams.set('product',f.product);next.searchParams.set('challenge',f.product_challenge);
    return redirect(next.href,[cookie(sessionCookie,value,28800),cookie(flowCookie,'',0)]);
   }
   if(url.pathname!=='/identity/launch'||!['GET','POST'].includes(req.method))return html('<p>Page not found.</p>',404);
   if(req.method==='POST'&&(req.headers.get('Origin')!==identityOrigin||Number(req.headers.get('Content-Length'))>2048))return reject();
   const input=req.method==='POST'?await req.formData():url.searchParams;
   const product=input.get('product'),challenge=input.get('challenge'),choice=input.get('choice');
   if(!hasProduct(product)||!code(challenge)||req.method==='POST'&&!validId(choice))return reject();
   const s=await session(req,env);
   if(s)return await launch(req,env,s,product,challenge,req.method==='POST'?choice:null);
   if(req.method!=='GET')return reject();
   const state=random(),browser=random(),nonce=random(),verifier=random();
   const target=await oidc.start(env,{state,nonce,verifier,challenge:await hash(verifier),callback:identityOrigin+'/identity/callback'});
   await env.ID_DB.prepare('INSERT INTO oidc_flows VALUES(?,?,?,?,?,?,?)')
    .bind(await hash(state),await hash(browser),nonce,verifier,product,challenge,Date.now()+300000).run();
   return redirect(target,[cookie(flowCookie,browser,300)]);
  }catch{ return unavailable(); }
 },async scheduled(_ctrl,env){
   const now=Date.now();
   await env.ID_DB.batch(['oidc_flows','identity_sessions','product_launch_codes'].map(table=>env.ID_DB.prepare('DELETE FROM '+table+' WHERE expires_at<=?').bind(now)));
 }};
}
export async function redeemIdentity(req,env,product){
 const url=new URL(req.url);
 if(req.method!=='POST'||url.origin!=='https://identity.'+product+'.internal'||url.pathname!=='/redeem'||url.search||!configured(env))return json({error:'Unavailable'},404);
 try{
  const {code:ticket,verifier}=await req.json();
  if(!code(ticket)||!code(verifier))return json({error:'Invalid launch'},403);
  const now=Date.now();
  const t=await env.ID_DB.prepare('DELETE FROM product_launch_codes WHERE code_hash=? AND product=? AND challenge=? AND expires_at>? RETURNING *')
    .bind(await hash(ticket),product,await hash(verifier),now).first();
  if(!t)return json({error:'Invalid launch'},403);
  const live=await env.ID_DB.prepare('SELECT session_hash FROM identity_sessions WHERE session_hash=? AND issuer=? AND subject=? AND expires_at>?').bind(t.session_hash,t.issuer,t.subject,now).first();
  if(!live)return json({error:'Sign-in expired'},403);
  const active=(await grants(env,t,product)).some(x=>x.native_company_id===t.company_id&&x.native_user_id===t.user_id);
  return active?json({company_id:t.company_id,user_id:t.user_id}):json({error:'Access unavailable'},403);
 }catch{return json({error:'Unavailable'},503);}
}
