(() => {
const $=id=>document.getElementById(id),api='/api/company-accounts';
const dialog=$('company-editor'),form=$('company-form'),list=$('companies'),workspace=$('workspace');
let data=null,current=null,edit=null,tick=0;
const node=(tag,content,cls)=>{const el=document.createElement(tag);if(content!==undefined)el.textContent=content;if(cls)el.className=cls;return el;};
const notice=(message='',error='')=>{$('notice').textContent=message;$('error').textContent=error;};
function button(label,action){const b=node('button',label,'secondary');b.type='button';b.onclick=action;return b;}
function link(label,url){const a=node('a',label);a.href=url;return a;}
async function request(path='',method='GET',payload){
 const r=await fetch(api+path,{method,cache:'no-store',credentials:'same-origin',...(payload?{headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});
 if(r.status===401){location.replace('/owner-login.html');throw Error('Sign in to Company HQ again.');}
 const v=await r.json().catch(()=>null);if(!r.ok||!v)throw Error(v?.error||'Company HQ could not confirm the request.');return v;
}
function row(title,details,actions){
 const outer=node('div',undefined,'record'),labels=node('div'),tools=node('div',undefined,'actions');
 labels.append(node('strong',title),node('small',details));tools.append(...actions);outer.append(labels,tools);return outer;
}
const subpath=(o,p)=>'/'+encodeURIComponent(o.id)+'/products/'+encodeURIComponent(p.id);
function render(){
 if(!data)return;
 const company=data.organizations.find(o=>o.id===current);
 list.replaceChildren(...data.organizations.map(o=>{
  const manage=button('Open company',()=>{current=o.id;render();$('workspace-title').scrollIntoView({block:'nearest'});});
  manage.setAttribute('aria-pressed',String(current===o.id));
  return row(o.name,o.company_code+' · '+o.products.filter(p=>p.native_company_id).length+' linked products',[manage]);
 }));
 if(!data.organizations.length)list.append(node('p','No HQ companies yet. Add a new company or start from an existing product company.','meta'));
 const existing=data.products.flatMap(p=>(data.unlinked[p.id]||[]).map(c=>row(c.name,p.name+' · '+(c.login_code||c.id),[button('Start with this company',()=>open('new',null,p,c))])));
 $('existing').replaceChildren(...existing);
 $('existing-section').hidden=!existing.length;
 if(!data.organizations.length&&existing.length)$('existing-details').open=true;
 workspace.hidden=!company;
 if(!company)return;
 $('workspace-title').textContent=company.name;$('workspace-code').textContent='HQ company code: '+company.company_code;
 $('plans').replaceChildren(...data.products.map(p=>{
  const attached=company.products.find(c=>c.product===p.id),native=attached?.company;
  const panel=node('article',undefined,'plan-card'),caption=node('h3',p.name),tools=node('div',undefined,'actions');
  panel.append(caption);
  if(native){
   panel.append(node('p',(native.login_code||native.id)+' · '+(native.plan||'—'),'meta'),node('p',(native.active_users??'—')+' of '+native.seat_limit+' seats used'));
   tools.append(button('Edit plan & seats',()=>open('edit',company,p,native)),link('Manage users','/product-directory.html?'+new URLSearchParams({product:p.id,company:native.id})));
  }else if(!p.available)panel.append(node('p','Product unavailable. No changes can be made right now.','meta'));
  else if(attached?.native_company_id)panel.append(node('p','This product account could not be found. No replacement was created.','meta'));
  else if(attached?.pending_code){
   panel.append(node('p','Setup pending for '+attached.pending_code+'. Check for the matching account before retrying.','meta'));
   const match=(data.unlinked[p.id]||[]).find(x=>String(x.login_code||x.id).toLowerCase()===attached.pending_code);
   if(match)tools.append(button('Finish linking',()=>open('link',company,p,match)));
   else tools.append(button('Clear pending setup',()=>clearPending(company,p)));
  }else{
   panel.append(node('p','Not configured for this company.','meta'));
   tools.append(button('Add product',()=>open('create',company,p)));
   if(data.unlinked[p.id]?.length)tools.append(button('Link existing',()=>open('link',company,p)));
  }
  panel.append(tools);return panel;
 }));
}
async function load(id=current,message=''){
 const key=++tick;notice('Loading companies…');
 try{const next=await request();if(key!==tick)return;data=next;current=id||data.organizations[0]?.id||null;render();$('add-company').disabled=false;notice(message);}
 catch(e){if(key===tick)notice('',e.message);}
}
function field(name,label,{initial='',type='text',max,min,choices}={}){
 const outer=node('div',undefined,'field'),lbl=node('label',label),input=node(choices?'select':'input');
 input.name=name;input.id='edit-'+name;input.required=true;lbl.htmlFor=input.id;
 if(choices){for(const c of choices){const o=node('option',c.label);o.value=c.value;input.append(o);}}
 else{input.type=type;if(max!==undefined)input[type==='number'?'max':'maxLength']=max;if(min!==undefined)input[type==='number'?'min':'minLength']=min;}
 input.value=initial;outer.append(lbl,input);return outer;
}
const codestr=x=>String(x??'').toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,63);
function open(mode,o,p,c){
 if(dialog.open)return;
 edit={mode,o,p,c};$('form-error').textContent='';
 const fields=$('fields');fields.replaceChildren();
 $('dialog-title').textContent=mode==='new'?'Add HQ company':mode==='edit'?'Edit '+p.name+' plan and seats':mode==='link'?'Link existing '+p.name+' company':'Add '+p.name;
 if(mode==='new'){
  fields.append(field('name','Company name',{initial:c?.name||'',max:120}),field('company_code','HQ company code',{initial:c?codestr(c.login_code||c.id):'',max:63,min:3}));
  if(c)fields.append(node('p','Links the existing '+p.name+' company. It will not create a second product account.','hint'));
 }else if(mode==='link'){
  const choices=(c?[c]:data.unlinked[p.id]||[]).map(x=>({value:x.id,label:x.name+' ('+(x.login_code||x.id)+')'}));
  fields.append(field('native_company_id','Existing product company',{choices,initial:choices[0]?.value}),node('p','This links the records without changing any product users or seats.','hint'));
 }else{
  const tiers=[...new Set([...(c?.plan?[c.plan]:[]),...data.tiers])].map(x=>({label:x,value:x}));
  if(mode==='create')fields.append(field('company_code','Product company code',{initial:o.company_code,max:63,min:3}));
  fields.append(field('plan','Plan tier',{choices:tiers,initial:c?.plan||'Standard'}),field('seat_limit','Seat limit',{initial:c?.seat_limit||5,type:'number',min:1,max:10000}));
  if(mode==='create'){
   fields.append(node('h3','First product administrator'),field('name','Name',{max:120}),field('email','Email',{type:'email',max:254}),field('username','Username',{max:80}));
   const pw=field('password','Initial password (16+ characters)',{type:'password',min:16,max:128}),inp=pw.querySelector('input');inp.autocomplete='new-password';
   const gen=button('Generate strong password',()=>{inp.value=Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('');});
   const show=button('Show password',()=>{const reveal=inp.type==='password';inp.type=reveal?'text':'password';show.textContent=reveal?'Hide password':'Show password';show.setAttribute('aria-pressed',String(reveal));});
   show.setAttribute('aria-pressed','false');const tools=node('div',undefined,'actions password-actions');tools.append(gen,show);
   pw.append(tools,node('p','Save this privately before submitting. Nothing is emailed automatically.','hint'));fields.append(pw);
  }
 }
 dialog.showModal();
}
async function clearPending(o,p){
 if(!confirm('Clear the pending setup for '+p.name+'? This never deletes a product company.'))return;
 try{await request(subpath(o,p),'POST',{mode:'cancel_pending'});await load(o.id,'Pending setup cleared.');}catch(e){notice('',e.message);}
}
$('cancel').onclick=()=>{if(!$('save').disabled)dialog.close();};
dialog.addEventListener('cancel',e=>{if($('save').disabled)e.preventDefault();});
dialog.addEventListener('close',()=>{form.reset();$('fields').replaceChildren();edit=null;});
form.onsubmit=async event=>{
 event.preventDefault();if(!edit||$('save').disabled)return;
 const {mode,o,p,c}=edit,v=Object.fromEntries(new FormData(form));
 const save=$('save');save.disabled=true;$('form-error').textContent='';
 try{
  let next=o?.id;
  if(mode==='new'){
   const body={name:v.name,company_code:v.company_code};if(c)body.source={product:p.id,native_company_id:c.id};
   next=(await request('','POST',body)).id;
  }else if(mode==='link')await request(subpath(o,p),'POST',{mode:'link',native_company_id:v.native_company_id});
  else{
   const settings={plan:v.plan,seat_limit:Number(v.seat_limit)};
   if(mode==='edit')await request(subpath(o,p),'PATCH',settings);
   else await request(subpath(o,p),'POST',{...settings,mode:'create',company_code:v.company_code,administrator:{name:v.name,email:v.email,username:v.username,password:v.password}});
  }
  form.reset();dialog.close();await load(next,mode==='new'?'HQ company saved.':p.name+' settings saved.');
 }catch(e){$('form-error').textContent=e.message;}
 finally{save.disabled=false;}
};
$('add-company').onclick=()=>open('new');
load();
})();
