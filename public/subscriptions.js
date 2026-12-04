(() => {
const $=id=>document.getElementById(id);
const path='/api/identity/access/entitlements';
const productsApi='/api/product-admin';
let issuer=null, selected=null, editSeq=0, grantSeq=0, subscriptions=[];
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
const announce=(text='',issue='')=>{$('feedback').textContent=text;$('issue').textContent=issue;};
function button(label,fn){const n=el('button',label,'secondary');n.type='button';n.onclick=fn;return n;}
function option(value,label){const n=el('option',label);n.value=value;return n;}
async function api(url,method='GET',body){
 const r=await fetch(url,{method,credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 if(r.status===401){location.assign('/owner-login.html');throw Error('Sign in to Company HQ.');}
 const b=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(b.error||'Couldn’t load subscription access.');
 return b;
}
const dayValue=v=>v?new Date(v).toISOString().slice(0,10):'';
const dateFor=v=>v?Date.parse(v+'T23:59:59.999Z'):null;
const row=(title,detail)=>{const box=el('div',undefined,'record'),info=el('div'),actions=el('div',undefined,'actions');info.append(el('strong',title),el('small',detail));box.append(info,actions);return {box,actions};};
async function guarded(control,action,success){
 control.disabled=true;announce();
 try{await action();announce(success);}
 catch(e){announce('',e.message);}
 finally{control.disabled=false;}
}
async function loadCompanies(){
 const n=++grantSeq,p=$('grant-product').value,select=$('grant-company');
 select.replaceChildren(option('','Choose a company'));$('grant-submit').disabled=true;
 if(!p)return;
 try{
  const data=await api(productsApi+'/'+encodeURIComponent(p)+'/companies');
  if(n!==grantSeq)return;
  select.append(...data.companies.map(c=>option(c.id,c.name+' ('+(c.login_code||c.id)+')')));
  $('grant-submit').disabled=!data.companies.length;
 }catch(e){if(n===grantSeq)announce('',e.message);}
}
async function refresh(){
 const data=await api(path);issuer=data.issuer;subscriptions=data.entitlements;
 const list=$('subscriptions');list.replaceChildren();
 for(const s of subscriptions){
  const expired=s.ends_at&&s.ends_at<=Date.now();
  const pair=row(s.organization_id+' / '+s.product.toUpperCase(),s.native_company_id+' · '+(expired?'Expired':s.state)+(s.ends_at?' · ends '+dayValue(s.ends_at)+' UTC':' · no end date'));
  const date=el('input');date.type='date';date.value=dayValue(s.ends_at);date.setAttribute('aria-label','End date for '+s.organization_id+' / '+s.product);
  const dateSave=button('Save end date',()=>guarded(dateSave,async()=>{
   await api(path+'/'+s.id,'PATCH',{ends_at:dateFor(date.value)});await refresh();
  },'End date updated.'));
  const action=s.state==='suspended'?'Restore central access':'Suspend central access';
  const change=button(action,()=>{
   if(!confirm(action+' for '+s.organization_id+' / '+s.product+'? Native product accounts will not change.'))return;
   guarded(change,async()=>{await api(path+'/'+s.id,'PATCH',{state:s.state==='suspended'?'active':'suspended'});await refresh();},'Central access updated.');
  });
  pair.actions.append(date,dateSave,change,button('Linked identities',()=>openLinks(s).catch(e=>announce('',e.message))));
  list.append(pair.box);
 }
 if(!subscriptions.length)list.append(el('p','No central access has been granted. Native sign-ins are unaffected.','hint'));
}
async function openLinks(s){
 selected=s;const n=++editSeq;
 $('links-pane').hidden=false;$('links-title').textContent='Linked identities: '+s.organization_id+' / '+s.product;
 $('issuer-info').textContent=issuer?'Issuer: '+issuer+'. Link using the immutable subject from this provider.':'Configure the identity provider before linking a user.';
 $('links').replaceChildren();$('native-user').replaceChildren(option('','Choose a native user'));$('link-submit').disabled=true;
 const [native,data]=await Promise.all([api(productsApi+'/'+s.product+'/companies/'+encodeURIComponent(s.native_company_id)+'/users'),api(path+'/'+s.id+'/links')]);
 if(n!==editSeq)return;
 const active=native.users.filter(u=>u.active);
 $('native-user').append(...active.map(u=>option(u.id,(u.name||u.username)+' ('+u.username+')')));
 $('link-submit').disabled=!issuer||!active.length;
 const labels=new Map(native.users.map(u=>[u.id,u.name||u.username]));
 for(const l of data.links){
  const display=labels.get(l.native_user_id)||'Native account unavailable';
  const pair=row(display,l.state+' · subject '+l.subject);
  const switcher=button(l.state==='active'?'Suspend link':'Restore link',()=>{
   if(!confirm((l.state==='active'?'Suspend':'Restore')+' this central identity link? Native product access is unchanged.'))return;
   guarded(switcher,async()=>{await api(path+'/'+s.id+'/links/'+l.id,'PATCH',{state:l.state==='active'?'suspended':'active'});await openLinks(s);},'Identity link updated.');
  });
  pair.actions.append(switcher);$('links').append(pair.box);
 }
 if(!data.links.length)$('links').append(el('p','No identity is linked to this product company.','hint'));
}
$('grant-product').onchange=()=>loadCompanies();
$('grant-form').onsubmit=e=>{
 e.preventDefault();
 const product=$('grant-product').value, organization=$('organization').value.trim(), company=$('grant-company').value;
 if(!confirm('Grant central access to '+organization+' for '+product.toUpperCase()+'?'))return;
 guarded($('grant-submit'),async()=>{
  await api(path,'POST',{organization_id:organization,product,native_company_id:company,ends_at:dateFor($('grant-end').value)});await refresh();
 },'Subscription access granted.');
};
$('link-form').onsubmit=e=>{
 e.preventDefault();const s=selected,native=$('native-user'),child=native.selectedOptions[0];
 if(!issuer||!s||!child)return;
 if(!confirm('Link this identity to '+child.textContent+' in '+s.product.toUpperCase()+'?'))return;
 guarded($('link-submit'),async()=>{
  await api(path+'/'+s.id+'/links','POST',{issuer,subject:$('native-subject').value.trim(),native_user_id:native.value});
  $('native-subject').value='';await openLinks(s);
 },'Identity linked.');
};
Promise.all([api(productsApi),refresh()]).then(([{products}])=>{
 const items=products.filter(p=>p.connected);
 $('grant-product').replaceChildren(option('','Choose a product'),...items.map(p=>option(p.id,p.name)));
 if(!items.length)announce('No product connections are available.');
}).catch(e=>announce('',e.message));
})();
