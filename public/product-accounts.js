(() => {
const $=id=>document.getElementById(id),product=$('product'),consolePane=$('console'),companyList=$('companies'),userList=$('users'),members=$('members'),dialog=$('editor'),form=$('edit-form');
let catalog=[],companies=[],selection=null,revision=0,modal=null;
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const status=(message='',error='')=>{$('notice').textContent=message;$('error').textContent=error;};
const base=()=>'/api/product-admin/'+encodeURIComponent(product.value)+'/companies';
const accountBase=id=>base()+'/'+encodeURIComponent(id)+'/users';
const descriptor=()=>catalog.find(p=>p.id===product.value);
function button(label,onClick){const b=node('button',label,'secondary');b.type='button';b.onclick=onClick;return b;}
async function request(url,method='GET',body){
 const r=await fetch(url,{method,credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 if(r.status===401){location.replace('/owner-login.html');throw Error('Sign in to Company HQ again.');}
 const x=await r.json().catch(()=>null);
 if(!r.ok||!x)throw Error(x?.error||'The product did not confirm this request.');
 return x;
}
function row(title,meta,actions){
 const r=node('div',undefined,'record'),info=node('div'),controls=node('div',undefined,'actions');
 info.append(node('strong',title),node('small',meta));controls.append(...actions);r.append(info,controls);return r;
}
async function listCompanies(reopen=null,announce=''){
 const current=++revision;
 selection=null;members.hidden=true;companyList.replaceChildren();userList.replaceChildren();
 const entry=descriptor();consolePane.hidden=!entry?.connected;
 if(!entry?.connected){status(entry?entry.name+' is not connected for account management yet.':'');return;}
 status('Loading '+entry.name+' companies…');
 try{
  const data=await request(base());if(revision!==current)return;
  companies=data.companies;
  companyList.replaceChildren(...companies.map(c=>row(c.name,
   'Company ID: '+(c.login_code||c.id)+' · '+c.plan+' · '+(c.active_users??'—')+' / '+c.seat_limit+' seats',
   [button('Manage users',()=>openUsers(c)),button('Edit company',()=>openEditor('company',c))])));
  if(!companies.length)companyList.append(node('p','No companies in '+entry.name+' yet.','meta'));
  status(announce);
  if(reopen){const item=companies.find(c=>c.id===reopen);if(item)await openUsers(item,announce);}
 }catch(e){if(revision===current)status('',e.message);}
}
async function openUsers(company,announce=''){
 const current=++revision;selection=company;
 members.hidden=false; $('members-title').textContent=company.name+' users';userList.replaceChildren(node('p','Loading users…','meta'));
 try{
  const data=await request(accountBase(company.id));if(revision!==current)return;
  const rows=data.users.map(u=>row(u.name||u.username,
   [u.username,u.email,u.role,u.active?'Active':'Disabled'].filter(Boolean).join(' · '),
   [button('Manage user',()=>openEditor('user',company,u))]));
  userList.replaceChildren(...rows);if(!rows.length)userList.append(node('p','No company users yet.','meta'));status(announce);
 }catch(e){if(revision===current){userList.replaceChildren();status('',e.message);}}
}
function field(name,label,{type='text',value='',required=true,min,max,options}={}){
 const cell=node('div',undefined,'field'),lbl=node('label',label),input=document.createElement(options?'select':'input');
 input.id='field-'+name;input.name=name;input.required=required;lbl.htmlFor=input.id;
 if(options){for(const option of options){const opt=node('option',option);opt.value=option;input.append(opt);}}
 else{input.type=type;if(max!==undefined)input[type==='number'?'max':'maxLength']=max;if(min!==undefined)input[type==='number'?'min':'minLength']=min;if(type==='password')input.autocomplete='new-password';}
 input.value=value;cell.append(lbl,input);return cell;
}
function passwordField(required){
 const cell=field('password',required?'Initial password':'New password (optional)',{type:'password',required,min:16,max:128}),fieldControl=cell.querySelector('input');
 const tools=node('div',undefined,'actions password-actions');
 const show=button('Show password',()=>{const opening=fieldControl.type==='password';fieldControl.type=opening?'text':'password';show.textContent=opening?'Hide password':'Show password';show.setAttribute('aria-pressed',String(opening));});
 show.setAttribute('aria-pressed','false');
 const generate=button('Generate strong password',()=>{fieldControl.value=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');});
 tools.append(generate,show);
 cell.append(tools,node('p','Save it before submitting. You can’t retrieve it later. Share it through an approved secure channel.','hint'));
 return cell;
}
function openEditor(type,company=null,user=null){
 if(dialog.open)return;
 const p=descriptor();if(!p?.connected)return;
 modal={type,company,user,base:base(),name:p.name};
 $('form-error').textContent='';
 $('dialog-title').textContent=({
  'new-company':'Add company to '+p.name,company:'Edit '+company?.name,'new-user':'Add user to '+company?.name,user:'Manage '+(user?.name||user?.username)
 })[type];
 const content=$('fields'),grid=node('div',undefined,'grid');content.replaceChildren(grid);
 if(type==='company'||type==='new-company'){
  if(!company)grid.append(field('id','Company ID',{max:80}));
  grid.append(field('company_name','Company name',{value:company?.name||'',max:120}),
   field('plan','Plan label (not billing)',{value:company?.plan||'Pilot',max:80}),field('seat_limit','Seat limit',{type:'number',min:1,max:10000,value:company?.seat_limit||5}));
 }
 if(type==='new-company'||type==='new-user'){
  if(type==='new-company')content.append(node('h3','First company administrator'));
  const details=node('div',undefined,'grid');
  details.append(field('name','Full name',{max:120}),field('email','Email',{type:'email',max:254}),field('username','Username',{max:80}));
  if(type==='new-user')details.append(field('role','Role',{options:p.roles,value:p.roles.find(r=>r==='member'||r==='user'||r==='technician')||p.roles.at(-1)}));
  content.append(details,passwordField(true));
 }
 if(type==='user'){
  grid.append(field('role','Role',{options:p.roles,value:user.role}));
  const lbl=node('label',undefined,'check'),enabled=node('input');enabled.type='checkbox';enabled.name='active';enabled.checked=user.active;
  lbl.append(enabled,document.createTextNode('Account active'));grid.append(lbl);content.append(passwordField(false),node('p','Disabling the account or changing its password may sign the user out.','hint'));
 }
 dialog.showModal();
}
$('close').onclick=()=>{if(!$('save').disabled)dialog.close();};
dialog.addEventListener('cancel',e=>{if($('save').disabled)e.preventDefault();});
dialog.addEventListener('close',()=>{form.reset();$('fields').replaceChildren();modal=null;});
form.onsubmit=async e=>{
 e.preventDefault();if(!modal||$('save').disabled)return;
 const target=modal,{type,company,user,base:destination}=target,v=Object.fromEntries(new FormData(form));
 const member={name:v.name,email:v.email,username:v.username,password:v.password};
 let path=destination,method='POST',body;
 if(type==='new-company'||type==='company'){
  body={name:v.company_name,plan:v.plan,seat_limit:Number(v.seat_limit)};
  if(company){path+='/'+encodeURIComponent(company.id);method='PATCH';}
  else{body.id=v.id;body.administrator=member;}
 }else{
  path+='/'+encodeURIComponent(company.id)+'/users';
  if(type==='new-user')body={...member,role:v.role};
  else{path+='/'+encodeURIComponent(user.id);method='PATCH';body={role:v.role,active:v.active==='on'};if(v.password)body.password=v.password;}
 }
 if(type==='user'&&(body.password||body.active!==user.active||body.role!==user.role)&&!confirm('Apply this access change to '+(user.name||user.username)+' in '+target.name+'?'))return;
 const save=$('save');save.disabled=true;$('form-error').textContent='';
 try{
  await request(path,method,body);
  form.reset();dialog.close();
  await listCompanies(company?.id,'Saved in '+target.name+'.');
 }catch(error){$('form-error').textContent=error.message;}
 finally{save.disabled=false;}
};
$('new-company').onclick=()=>openEditor('new-company');
$('new-user').onclick=()=>{if(selection)openEditor('new-user',selection);};
product.onchange=()=>listCompanies();
request('/api/product-admin').then(({products})=>{
 catalog=products;
 product.replaceChildren(...catalog.map(x=>{const option=node('option',x.name+(x.connected?'':' (not connected)'));option.value=x.id;return option;}));
 const query=new URLSearchParams(location.search), target=query.get('product');
 product.value=catalog.find(x=>x.connected&&x.id===target)?.id||catalog.find(x=>x.connected)?.id||catalog[0]?.id||'';
 product.disabled=false;return listCompanies(query.get('company'));
}).catch(e=>status('',e.message));
})();
