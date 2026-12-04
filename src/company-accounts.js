import {productAdmin} from './product-admin.js';
const pathRoot='/api/company-accounts';
const productKey=/^(pulse|jworks|trace)$/;
const nativeId=/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const companyCode=/^[a-z0-9][a-z0-9-]{2,62}$/;
const tiers=new Set(['Pilot','Standard','Professional','Enterprise']);
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const bad=(error,status=400)=>json({error},status);
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max?v.trim():null;
const id=v=>typeof v==='string'&&nativeId.test(v);
const normalized=v=>typeof v==='string'?v.trim().toLowerCase():'';
const duplicate=e=>/constraint|unique/i.test(String(e?.message||e));
async function read(req){
 const head=req.headers.get('Content-Type')||'';
 if(!/^application\/json(?:\s*;|$)/i.test(head)||!req.body||Number(req.headers.get('Content-Length'))>12000)return null;
 const reader=req.body.getReader();let n=0,s='';const d=new TextDecoder();
 try{
  while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>12000){await reader.cancel();return null;}s+=d.decode(value,{stream:true});}
  const v=JSON.parse(s+d.decode());return v&&typeof v==='object'&&!Array.isArray(v)?v:null;
 }catch{return null;}
}
async function forward(req,env,actor,path,method='GET',body){
 const u=new URL(path,new URL(req.url).origin);
 return productAdmin(new Request(u,{method,headers:{Origin:u.origin,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env,actor,path);
}
async function companies(req,env,actor,product){
 const response=await forward(req,env,actor,'/api/product-admin/'+product+'/companies');
 if(!response.ok)return null;
 return (await response.json()).companies;
}
function options(body,current){return typeof body?.plan==='string'&&(tiers.has(body.plan)||body.plan===current)&&Number.isInteger(body.seat_limit)&&body.seat_limit>=1&&body.seat_limit<=10000?{plan:body.plan,seat_limit:body.seat_limit}:null;}
export async function companyAccounts(req,env,actor,path){
 if(!actor||actor==='development-owner')return bad('Sign in as the Company HQ owner.',401);
 const db=env.DB;if(!db)return bad('The company workspace is unavailable.',503);
 if(req.method!=='GET'&&req.headers.get('Origin')!==new URL(req.url).origin)return bad('Invalid request origin.',403);
 try{
  if(path===pathRoot&&req.method==='GET'){
   const catalog=(await (await forward(req,env,actor,'/api/product-admin')).json()).products;
   const [orgs,links,productLists]=await Promise.all([
    db.prepare('SELECT id,company_code,name FROM hq_organizations ORDER BY name,id').all(),
    db.prepare('SELECT organization_id,product,native_company_id,pending_code FROM hq_organization_products').all(),
    Promise.all(catalog.map(async p=>[p.id,p.connected?await companies(req,env,actor,p.id):null]))
   ]);
   const records=Object.fromEntries(productLists),linked=links.results;
   const organizations=orgs.results.map(o=>({...o,products:linked.filter(l=>l.organization_id===o.id).map(l=>({...l,company:records[l.product]?.find(c=>c.id===l.native_company_id)||null}))}));
   const unlinked=Object.fromEntries(catalog.map(p=>[p.id,(records[p.id]||[]).filter(c=>!linked.some(l=>l.product===p.id&&l.native_company_id===c.id))]));
   return json({organizations,products:catalog.map(p=>({id:p.id,name:p.name,available:records[p.id]!==null})),unlinked,tiers:[...tiers]});
  }
  if(path===pathRoot&&req.method==='POST'){
   const v=await read(req),name=text(v?.name,120),code=normalized(v?.company_code);
   if(!name||!companyCode.test(code))return bad('Enter a company name and a code of 3–63 letters, numbers or hyphens.');
   const org=crypto.randomUUID();
   const add=db.prepare('INSERT INTO hq_organizations (id,company_code,name,created_by) VALUES (?,?,?,?)').bind(org,code,name,actor);
   if(v.source){
    if(!productKey.test(v.source.product)||!id(v.source.native_company_id))return bad('Select a product company to link.');
    const rows=await companies(req,env,actor,v.source.product);
    if(!rows?.some(c=>c.id===v.source.native_company_id))return bad('That product company could not be verified.',404);
    await db.batch([add,db.prepare('INSERT INTO hq_organization_products(organization_id,product,native_company_id,updated_by) VALUES(?,?,?,?)').bind(org,v.source.product,v.source.native_company_id,actor)]);
   }else await add.run();
   return json({id:org,company_code:code,name},201);
  }
  const m=path.match(/^\/api\/company-accounts\/([A-Za-z0-9-]{1,80})\/products\/([a-z]+)$/);
  if(!m||!productKey.test(m[2]))return bad('Company product not found.',404);
  const [,org,product]=m;
  if(!['POST','PATCH'].includes(req.method))return bad('Method not allowed.',405);
  const organization=await db.prepare('SELECT id,name,company_code FROM hq_organizations WHERE id=?').bind(org).first();
  if(!organization)return bad('HQ company not found.',404);
  const saved=await db.prepare('SELECT native_company_id,pending_code,created_at FROM hq_organization_products WHERE organization_id=? AND product=?').bind(org,product).first();
  const v=await read(req);if(!v)return bad('Enter valid product details.');
  const available=await companies(req,env,actor,product);
  if(!available)return bad('This product is temporarily unavailable. No changes were attempted.',503);
  const nativePath='/api/product-admin/'+product+'/companies';
  if(req.method==='PATCH'){
   const native=available.find(c=>c.id===saved?.native_company_id),settings=options(v,native?.plan);
   if(!settings)return bad('Select a plan tier and a valid seat limit.');
   if(!native)return bad('Link a company in this product before editing it.',409);
   return forward(req,env,actor,nativePath+'/'+native.id,'PATCH',{...settings,name:native.name});
  }
  if(saved?.native_company_id)return bad('This product already has a linked company.',409);
  if(v.mode==='cancel_pending'){
   if(!saved?.pending_code)return bad('There is no pending setup to clear.',409);
   if(available.some(c=>normalized(c.login_code||c.id)===saved.pending_code))return bad('The product company exists. Link it instead of clearing setup.',409);
   const cleared=await db.prepare("DELETE FROM hq_organization_products WHERE organization_id=? AND product=? AND pending_code=? AND native_company_id IS NULL AND created_at<=datetime('now','-5 minutes')").bind(org,product,saved.pending_code).run();
   if(!cleared.meta.changes)return bad('Wait at least five minutes after setup before clearing a pending attempt.',409);
   return json({ok:true});
  }
  if(v.mode==='link'){
   const native=available.find(c=>c.id===v.native_company_id);
   if(!native||!id(native.id))return bad('Select an existing company in this product.',404);
   if(saved?.pending_code&&normalized(native.login_code||native.id)!==saved.pending_code)return bad('Select the company matching the pending setup code.',409);
   if(saved){
    const change=await db.prepare('UPDATE hq_organization_products SET native_company_id=?,pending_code=NULL,updated_by=? WHERE organization_id=? AND product=? AND native_company_id IS NULL AND pending_code=?').bind(native.id,actor,org,product,saved.pending_code).run();
    if(!change.meta.changes)return bad('The product changed. Reload and check its link.',409);
   }else await db.prepare('INSERT INTO hq_organization_products(organization_id,product,native_company_id,updated_by) VALUES(?,?,?,?)').bind(org,product,native.id,actor).run();
   return json({ok:true,native_company_id:native.id},201);
  }
  if(v.mode!=='create')return bad('Choose whether to link or create a product company.');
  const login=normalized(v.company_code),settings=options(v);
  if(!companyCode.test(login)||!settings||!v.administrator)return bad('Enter a company code, plan, seats and first administrator.');
  if(saved)return bad('This product setup is pending. Check for its company before attempting another creation.',409);
  if(available.some(c=>normalized(c.login_code||c.id)===login))return bad('That company code exists in this product. Choose Link existing instead.',409);
  await db.prepare('INSERT INTO hq_organization_products(organization_id,product,pending_code,updated_by) VALUES(?,?,?,?)').bind(org,product,login,actor).run();
  const response=await forward(req,env,actor,nativePath,'POST',{id:login,name:organization.name,...settings,administrator:v.administrator});
  if(!response.ok){
   if([400,403,404,409].includes(response.status))await db.prepare('DELETE FROM hq_organization_products WHERE organization_id=? AND product=? AND pending_code=? AND native_company_id IS NULL').bind(org,product,login).run();
   else return bad('The product did not confirm creation. Setup is pending; check for the matching company before trying again.',502);
   return response;
  }
  const created=await response.json(),native=created.id||created.company?.id;
  if(!id(native))return bad('The product may have created the company. Link the matching existing record to finish setup.',502);
  const linked=await db.prepare('UPDATE hq_organization_products SET native_company_id=?,pending_code=NULL,updated_by=? WHERE organization_id=? AND product=? AND pending_code=? AND native_company_id IS NULL').bind(native,actor,org,product,login).run();
  if(!linked.meta.changes)return bad('The product company was created, but its HQ link needs to be verified.',409);
  return json({ok:true,native_company_id:native},201);
 }catch(e){
  if(duplicate(e))return bad('That company code or product company is already linked or being set up.',409);
  return bad('Company HQ could not confirm the change. Reload and check before retrying.',503);
 }
}
