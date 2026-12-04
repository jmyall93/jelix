const products = Object.freeze({
  pulse: { binding:'PULSE_ADMIN', label:'PULSE', roles:['admin','manager','supervisor','technician','viewer'] },
  jworks: { binding:'JWORKS_ADMIN', label:'JWorks', roles:['admin','manager','user','viewer'] },
  trace: { binding:'TRACE_ADMIN', label:'TRACE', roles:['admin','manager','member','viewer'] },
});
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'
}});
const bad=(msg,status=400)=>json({error:msg},status);
const fields=(record,keys)=>Object.fromEntries(keys.filter(k=>typeof record?.[k]==='string'||typeof record?.[k]==='number'||typeof record?.[k]==='boolean'||record?.[k]===null).map(k=>[k,record[k]]));
const companyFields=['id','login_code','name','plan','seat_limit','active_users','total_users','created_at'];
const userFields=['id','name','email','username','role','active','disabled_at','created_at'];
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(s);
const string=(s,max)=>typeof s==='string'&&s.length<=max&&!!s.trim();
const validPassword=s=>typeof s==='string'&&s.trim().length>=16&&s.length<=128;
const validEmail=s=>string(s,254)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

function userInput(u,roles,admin=false){
  if(!u||!string(u.name,120)||!validEmail(u.email)||!string(u.username,80)||!validPassword(u.password))return;
  const role=admin?'admin':u.role;
  if(!roles.includes(role))return;
  return {name:u.name.trim(),email:u.email.trim(),username:u.username.trim(),password:u.password,role};
}
function companyInput(body){
  if(!body||!string(body.name,120)||!string(body.plan,80)||!Number.isInteger(body.seat_limit)||body.seat_limit<1||body.seat_limit>10000)return;
  return {name:body.name.trim(),plan:body.plan.trim(),seat_limit:body.seat_limit};
}
async function smallJson(req){
 const max=16000;
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))return null;
 if(!req.body||Number(req.headers.get('Content-Length'))>max)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder();
 let text='',len=0;
 try{
  while(true){const {value,done}=await reader.read();if(done)break;len+=value.byteLength;if(len>max){await reader.cancel();return null;}text+=decoder.decode(value,{stream:true});}
  const parsed=JSON.parse(text+decoder.decode());return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:null;
 }catch{return null;}
}

export async function productAdmin(req,env,actor,path){
 if(!actor||actor==='development-owner'||!validEmail(actor))return bad('Sign in as the Company HQ owner.',401);
 if(path==='/api/product-admin'&&req.method==='GET'){
  return json({products:Object.entries(products).map(([id,p])=>({id,name:p.label,roles:p.roles,connected:!!env[p.binding]}))});
 }
 const route=path.match(/^\/api\/product-admin\/(pulse|jworks|trace)\/(companies)(?:\/([A-Za-z0-9_-]{1,80})(?:\/(users)(?:\/([A-Za-z0-9_-]{1,80}))?)?)?$/);
 if(!route)return bad('Product account action not found.',404);
 const [,key,,companyId,users,userId]=route,product=products[key],method=req.method;
 if(companyId&&!validId(companyId)||userId&&!validId(userId))return bad('Invalid account identifier.');
 const action=!companyId?'companies':!users?'company':!userId?'users':'user';
 if(!({companies:['GET','POST'],company:['PATCH'],users:['GET','POST'],user:['PATCH']}[action]).includes(method))return bad('Method not allowed.',405);
 const binding=env[product.binding];
 if(!binding)return bad(product.label+' is not connected for account management yet.',503);
 let body;
 if(method!=='GET'){
  if(req.headers.get('Origin')!==new URL(req.url).origin)return bad('Invalid request origin.',403);
  const input=await smallJson(req);if(!input)return bad('Enter valid account details.');
  if(action==='companies'){
   const c=companyInput(input),admin=userInput(input.administrator,product.roles,true);
   if(c&&admin&&validId(input.id))body={...c,id:input.id,administrator:admin};
  }else if(action==='company')body=companyInput(input);
  else if(action==='users')body=userInput(input,product.roles);
  else if(product.roles.includes(input.role)&&typeof input.active==='boolean'&&(input.password===undefined||validPassword(input.password))){
   body={role:input.role,active:input.active};
   if(input.password!==undefined)body.password=input.password;
  }
  if(!body)return bad('Check the required fields, seat limit, role and password (16–128 characters).');
 }
 const routePath='/companies'+(companyId?'/'+companyId:'')+(users?'/users':'')+(userId?'/'+userId:'');
 let response,data;
 try{
  const headers={'Accept':'application/json','X-Reylex-Actor':actor};
  if(body)headers['Content-Type']='application/json';
  response=await binding.fetch(new Request('https://'+key+'.hq.internal'+routePath,{method,headers,body:body?JSON.stringify(body):undefined}));
  data=await response.json();
 }catch{return bad(product.label+' did not respond. Check its current records before retrying.',502);}
 if(!response.ok){
  // Only forward fixed, user-actionable errors; upstream exception text can include internal values.
  const status=response.status;
  const message={
    400:'The product rejected these account details.',
    401:'The product did not accept the HQ connection.',
    403:'The product did not permit this change.',
    404:'The company or user was not found in this product.',
    409:'The product rejected a conflict. Check company ID, usernames, available seats or last administrator.',
    429:'The product is temporarily limiting requests.'
  }[status];
  return bad(message||product.label+' could not confirm the change.',message?status:502);
 }
 if(method==='GET'){
  if(action==='companies'&&Array.isArray(data?.companies))return json({companies:data.companies.map(c=>fields(c,companyFields))});
  if(action==='users'&&Array.isArray(data?.users))return json({users:data.users.map(u=>{
    const clean=fields(u,userFields);if(typeof clean.active!=='boolean')clean.active=clean.disabled_at==null;return clean;
  })});
  return bad('The product returned an unexpected response.',502);
 }
 if(!data||(!data.ok&&!data.id&&!data.company?.id&&!data.user?.id))return bad('The product did not confirm the change.',502);
 return json({ok:true,...fields(data,['id','user_id']),...(data.company?{company:fields(data.company,companyFields)}:{}),...(data.user?{user:fields(data.user,userFields)}:{})},response.status===201?201:200);
}
