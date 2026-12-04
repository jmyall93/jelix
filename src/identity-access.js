// Owner HQ controls the SSO overlay only. Product plans, billing, seats and native access are unchanged.
const prefix='/api/identity/access';
const products={pulse:'PULSE_ADMIN',jworks:'JWORKS_ADMIN',trace:'TRACE_ADMIN'};
const states=new Set(['active','suspended']);
const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(s);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const opaque=s=>typeof s==='string'&&s.length>=1&&s.length<=255&&!/[\x00-\x20\x7f]/.test(s);
const safeActor=s=>typeof s==='string'&&s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const validProduct=s=>typeof s==='string'&&Object.hasOwn(products,s);
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const bad=(error,status)=>json({error},status);
const selected='id,organization_id,product,native_company_id,state,ends_at,created_at,updated_at';
const linkSelected='id,entitlement_id,issuer,subject,native_user_id,state,created_at,updated_at';

export async function lookupIdentityAccess(db,issuer,subject,product,now=Date.now()){
 if(!db||!opaque(issuer)||!opaque(subject)||!validProduct(product)||!Number.isSafeInteger(now))return [];
 const r=await db.prepare(
  "SELECT e.id AS entitlement_id,l.id AS link_id,e.organization_id,e.native_company_id,l.native_user_id,e.ends_at FROM identity_entitlements e JOIN identity_product_links l ON l.entitlement_id=e.id WHERE e.product=? AND e.state='active' AND (e.ends_at IS NULL OR e.ends_at>?) AND l.state='active' AND l.issuer=? AND l.subject=? ORDER BY e.organization_id,e.native_company_id"
 ).bind(product,now,issuer,subject).all();
 return r.results||[];
}

const picked=(obj,keys)=>Object.keys(obj).every(k=>keys.includes(k));
const validEnd=x=>x===null||(Number.isSafeInteger(x)&&x>0&&x<=253402300799999);
async function body(req) {
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||'')||!req.body)throw Error('invalid');
 const reader=req.body.getReader(), decoder=new TextDecoder(); let text='',length=0;
 try{
  while(true){
   const {value,done}=await reader.read();if(done)break;
   length+=value.byteLength;if(length>4096){await reader.cancel();throw Error('invalid');}
   text+=decoder.decode(value,{stream:true});
  }
  const value=JSON.parse(text+decoder.decode());
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('invalid');
  return value;
 }finally{reader.releaseLock();}
}
async function nativeRows(env,actor,product,company){
 const service=env[products[product]];if(!service)return null;
 const suffix=company?'/'+encodeURIComponent(company)+'/users':'';
 try{
  const r=await service.fetch(new Request('https://'+product+'.hq.internal/companies'+suffix,{headers:{'Accept':'application/json','X-Reylex-Actor':actor}}));
  if(!r.ok)return r.status===404?[]:null;
  const data=await r.json();
  const rows=company?data?.users:data?.companies;
  return Array.isArray(rows)?rows:null;
 }catch{return null;}
}
function audit(db,actor,action,entitlement,link,ts){
 return db.prepare('INSERT INTO identity_access_audit(id,actor,action,entitlement_id,link_id,created_at) VALUES(?,?,?,?,?,?)')
 .bind(crypto.randomUUID(),actor,action,entitlement,link,ts);
}
function issuerAllowed(env,issuer){
 if(!opaque(issuer)||!env.REYLEX_OIDC_ISSUER)return false;
 try{
  const u=new URL(issuer);
  return issuer===env.REYLEX_OIDC_ISSUER&&u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash;
 }catch{return false;}
}
function enabledUser(rows,userId){
 return rows.some(u=>u?.id===userId&&(typeof u.active==='boolean'?u.active:Object.hasOwn(u,'disabled_at')&&u.disabled_at==null));
}

export async function handleIdentityAccess(req,env,actor){
 if(!safeActor(actor))return bad('Sign in as the Company HQ owner.',401);
 const url=new URL(req.url), db=env.DB, method=req.method;
 if(!db)return bad('Identity access database not available.',503);
 if(!['GET','POST','PATCH'].includes(method))return bad('Method not allowed.',405);
 if(method!=='GET'&&req.headers.get('Origin')!==url.origin)return bad('Invalid request origin.',403);
 const r=url.pathname.slice(prefix.length).match(/^\/entitlements(?:\/([a-f0-9-]+)(?:\/(links)(?:\/([a-f0-9-]+))?)?)?$/);
 if(!url.pathname.startsWith(prefix+'/')||!r)return bad('Subscription access route not found.',404);
 const [,entitlementId,links,linkId]=r;
 if((entitlementId&&!uuid(entitlementId))||(linkId&&!uuid(linkId)))return bad('Invalid subscription access record.',400);
 const route=!entitlementId?'list':!links?'entitlement':!linkId?'links':'link';
 if(!({list:['GET','POST'],entitlement:['PATCH'],links:['GET','POST'],link:['PATCH']}[route]).includes(method))return bad('Method not allowed.',405);
 let input;
 if(method!=='GET'){try{input=await body(req);}catch{return bad('Enter valid subscription access details.',400);}}
 const ts=Date.now();
 try{
  if(route==='list'){
   if(method==='GET'){
    const rows=await db.prepare('SELECT '+selected+' FROM identity_entitlements ORDER BY organization_id,product,native_company_id').all();
    return json({entitlements:rows.results||[], issuer:typeof env.REYLEX_OIDC_ISSUER==='string'?env.REYLEX_OIDC_ISSUER:null});
   }
   if(!picked(input,['organization_id','product','native_company_id','ends_at'])||!id(input.organization_id)||!validProduct(input.product)||!id(input.native_company_id)||(Object.hasOwn(input,'ends_at')&&(!validEnd(input.ends_at)||(input.ends_at!==null&&input.ends_at<=ts))))return bad('Choose a product company, organization ID, and a future end date if needed.',400);
   const native=await nativeRows(env,actor,input.product,null);
   if(!native)return bad('Cannot verify the selected product company right now.',503);
   if(!native.some(c=>c?.id===input.native_company_id))return bad('The selected product company was not found.',404);
   const item={id:crypto.randomUUID(),organization_id:input.organization_id,product:input.product,native_company_id:input.native_company_id,state:'active',ends_at:input.ends_at??null,created_at:ts,updated_at:ts};
   await db.batch([db.prepare("INSERT INTO identity_entitlements(id,organization_id,product,native_company_id,state,ends_at,created_at,updated_at) VALUES(?,?,?,?,'active',?,?,?)").bind(item.id,item.organization_id,item.product,item.native_company_id,item.ends_at,ts,ts),audit(db,actor,'grant_created',item.id,null,ts)]);
   return json({entitlement:item},201);
  }
  const entitlement=await db.prepare('SELECT '+selected+' FROM identity_entitlements WHERE id=?').bind(entitlementId).first();
  if(!entitlement)return bad('Subscription access record was not found.',404);
  if(route==='entitlement'){
   if(!Object.keys(input).length||!picked(input,['state','ends_at'])||(Object.hasOwn(input,'state')&&!states.has(input.state))||(Object.hasOwn(input,'ends_at')&&!validEnd(input.ends_at)))return bad('Choose a valid state or end date.',400);
   const state=input.state??entitlement.state, ends=Object.hasOwn(input,'ends_at')?input.ends_at:entitlement.ends_at;
   if(state==='active'&&ends!==null&&ends<=ts)return bad('Move or remove the expired end date before granting access.',400);
   const [updated]=await db.batch([db.prepare('UPDATE identity_entitlements SET state=?, ends_at=?, updated_at=? WHERE id=? AND state=? AND ends_at IS ?').bind(state,ends,ts,entitlementId,entitlement.state,entitlement.ends_at),db.prepare('INSERT INTO identity_access_audit(id,actor,action,entitlement_id,created_at) SELECT ?,?,?,?,? WHERE changes()=1').bind(crypto.randomUUID(),actor,state==='suspended'?'grant_suspended':'grant_updated',entitlementId,ts)]);
   if(updated?.meta?.changes!==1)return bad('This access record changed. Reload to review the current state.',409);
   return json({entitlement:{...entitlement,state,ends_at:ends,updated_at:ts}});
  }
  if(route==='links'){
   if(method==='GET'){
    const rows=await db.prepare('SELECT '+linkSelected+' FROM identity_product_links WHERE entitlement_id=? ORDER BY created_at,id').bind(entitlementId).all();
    return json({links:rows.results||[]});
   }
   if(!picked(input,['issuer','subject','native_user_id'])||!issuerAllowed(env,input.issuer)||!opaque(input.subject)||!id(input.native_user_id))return bad('Choose a native user and provide an exact subject from the configured identity provider.',400);
   const members=await nativeRows(env,actor,entitlement.product,entitlement.native_company_id);
   if(!members)return bad('Cannot verify the selected product user right now.',503);
   if(!enabledUser(members,input.native_user_id))return bad('The selected product user is not active in this company.',404);
   const link={id:crypto.randomUUID(),entitlement_id:entitlementId,issuer:input.issuer,subject:input.subject,native_user_id:input.native_user_id,state:'active',created_at:ts,updated_at:ts};
   await db.batch([db.prepare("INSERT INTO identity_product_links(id,entitlement_id,issuer,subject,native_user_id,state,created_at,updated_at) VALUES(?,?,?,?,?,'active',?,?)").bind(link.id,entitlementId,link.issuer,link.subject,link.native_user_id,ts,ts),audit(db,actor,'link_created',entitlementId,link.id,ts)]);
   return json({link},201);
  }
  if(!picked(input,['state'])||!states.has(input.state))return bad('Choose a valid access state.',400);
  const link=await db.prepare('SELECT '+linkSelected+' FROM identity_product_links WHERE entitlement_id=? AND id=?').bind(entitlementId,linkId).first();
  if(!link)return bad('Identity link was not found.',404);
  if(input.state==='active'){
   if(!issuerAllowed(env,link.issuer))return bad('The original issuer is no longer configured.',409);
   const members=await nativeRows(env,actor,entitlement.product,entitlement.native_company_id);
   if(!members)return bad('Cannot verify the selected product user right now.',503);
   if(!enabledUser(members,link.native_user_id))return bad('The selected product user is no longer active.',404);
  }
  await db.batch([db.prepare('UPDATE identity_product_links SET state=?,updated_at=? WHERE entitlement_id=? AND id=?').bind(input.state,ts,entitlementId,linkId),audit(db,actor,input.state==='suspended'?'link_suspended':'link_reactivated',entitlementId,linkId,ts)]);
  return json({link:{...link,state:input.state,updated_at:ts}});
 }catch(e){
  if(/UNIQUE constraint failed/i.test(String(e?.message)))return bad('This company or identity already has an access mapping. Review the existing record.',409);
  return bad('Company HQ could not update subscription access.',503);
 }
}
