const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const KEY='reylex.ownerhq.v5';
const defaults={
 company:{brand:'REYLEX',legal:'REYLEX Systems',tagline:'Operational software for the physical world.',support:'support@jelix.example'},
 products:[
  {id:'jworks',name:'JWORKS',desc:'Project & Portfolio Intelligence',stage:'Testing',prod:'13.4.0',test:'13.4.0',dev:'13.4.0',health:'Healthy',customers:0,users:0,issues:3},
  {id:'trace',name:'TRACE',desc:'Asset & Operational Intelligence',stage:'Development',prod:'2.2.5',test:'2.2.5',dev:'2.2.5',health:'Healthy',customers:0,users:0,issues:2},
  {id:'pulse',name:'PULSE',desc:'Maintenance & Reliability',stage:'Development',prod:'0.6',test:'0.6',dev:'0.6',health:'Unverified',customers:0,users:0,issues:0}],
 customers:[],
 releases:[{product:'JWORKS',version:'13.3',env:'Testing',status:'QA',date:'2026-10-08',notes:'Current testing candidate.'},{product:'TRACE',version:'1.2',env:'Development',status:'Building',date:'2026-10-08',notes:'Integration foundation.'},{product:'REYLEX',version:'2.0',env:'Development',status:'Building',date:'2026-10-08',notes:'Parent platform operating system.'}],
 milestones:[{title:'Platform foundation',target:'2026-10-31',progress:82,status:'On track'},{title:'First external design partner',target:'2026-12-15',progress:15,status:'Next gate'},{title:'First paying customer',target:'2027-02-28',progress:5,status:'Planned'},{title:'Five active organizations',target:'2027-06-30',progress:0,status:'Planned'},{title:'Repeatable acquisition',target:'2027-12-31',progress:0,status:'Planned'}],
 tasks:[{text:'Resolve JWorks testing issues',type:'Product',priority:'HIGH',done:false},{text:'Recruit first external design partner',type:'Business',priority:'HIGH',done:false},{text:'Connect GitHub repository data',type:'Platform',priority:'NEXT',done:false},{text:'Define first paid pilot package',type:'Commercial',priority:'NEXT',done:false}],
 campaigns:[{name:'Founder-led design partner outreach',channel:'Direct / LinkedIn',status:'Planned',goal:'3–5 qualified design partners'}],
 ideas:[{name:'Maintenance Intelligence',problem:'Disconnected maintenance context and reliability decisions',fit:8,effort:7,status:'Parked'}],
 business:{mrr:0,prospects:0,demos:0,designPartners:0},
 connections:{github:{status:'Not connected',detail:'Add GitHub API integration in v2 backend'},cloudflare:{status:'Configured',detail:'Workers static deployment'},identity:{status:'Prototype',detail:'Production auth requires backend/identity provider'},billing:{status:'Not connected',detail:'Stripe-ready commercial layer'}}
};
let state=(()=>{try{return {...defaults,...JSON.parse(localStorage.getItem(KEY)||'{}')}}catch{return structuredClone(defaults)}})();
function save(){localStorage.setItem(KEY,JSON.stringify(state)); toast('Saved locally'); renderAll();}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function toast(t){let x=$('#toast');x.textContent=t;x.classList.add('show');setTimeout(()=>x.classList.remove('show'),1600)}
const names={command:'Portfolio Command Center',products:'Product Portfolio',customers:'Customers & Organizations',releases:'Release Control',platform:'Platform & Integrations',identity:'Identity & Access',marketing:'Marketing Command',business:'Business Plan',milestones:'Milestones',incubator:'Ideas / Incubator',quotes:'Quote Builder',guides:'Integration Manuals',brand:'Company Settings'};
$$('nav button[data-view]').forEach(b=>b.onclick=()=>{$$('nav button').forEach(x=>x.classList.remove('active'));$$('.view').forEach(x=>x.classList.remove('active'));b.classList.add('active');$('#'+b.dataset.view).classList.add('active');$('#viewTitle').textContent=names[b.dataset.view];$('#viewLabel').textContent=b.textContent.toUpperCase()});
function renderProducts(){ $('#productGrid').innerHTML=state.products.map(p=>`<button class="big-card clickable" onclick="openProduct('${p.id}')"><span>${esc(p.stage)} / ${esc(p.health)}</span><h3>${esc(p.name)}</h3><p>${esc(p.desc)}</p><dl><dt>Production</dt><dd>${esc(p.prod)}</dd><dt>Testing</dt><dd>${esc(p.test)}</dd><dt>Development</dt><dd>${esc(p.dev)}</dd><dt>Open issues</dt><dd>${p.issues}</dd></dl></button>`).join('') }
window.openProduct=id=>{let p=state.products.find(x=>x.id===id);$('#modalTitle').textContent=p.name+' Product Command';$('#modalBody').innerHTML=`<div class="modal-grid"><div><small>STAGE</small><b>${esc(p.stage)}</b></div><div><small>HEALTH</small><b>${esc(p.health)}</b></div><div><small>PRODUCTION</small><b>${esc(p.prod)}</b></div><div><small>TESTING</small><b>${esc(p.test)}</b></div></div><label>Development version<input id="pDev" value="${esc(p.dev)}"></label><label>Open issues<input id="pIssues" type="number" value="${p.issues}"></label><button class="primary" onclick="updateProduct('${p.id}')">Save product</button>`;$('#modal').showModal()};
window.updateProduct=id=>{let p=state.products.find(x=>x.id===id);p.dev=$('#pDev').value;p.issues=+$('#pIssues').value;save();$('#modal').close()};
function renderCustomers(){ $('#customerRows').innerHTML=state.customers.length?state.customers.map((c,i)=>`<div class="data-row"><b>${esc(c.org)}</b><span>${esc(c.contact)}</span><span>${esc(c.products)}</span><span>${esc(c.stage)}</span><button onclick="state.customers.splice(${i},1);save()">×</button></div>`).join(''):`<div class="empty"><b>CRM READY</b><h3>No organizations yet.</h3><p>Add prospects, design partners and customers here.</p></div>` }
window.addCustomer=()=>{let org=prompt('Organization name');if(!org)return;let contact=prompt('Primary contact','');let products=prompt('Products','JWorks');let stage=prompt('Stage','Prospect');state.customers.push({org,contact,products,stage});state.business.prospects++;save()};
function renderReleases(){ $('#releaseRows').innerHTML=state.releases.map((r,i)=>`<div class="data-row"><b>${esc(r.product)} ${esc(r.version)}</b><span>${esc(r.env)}</span><span>${esc(r.status)}</span><span>${esc(r.date)}</span><button onclick="state.releases.splice(${i},1);save()">×</button></div>`).join('') }
window.addRelease=()=>{let product=prompt('Product','JWORKS');if(!product)return;let version=prompt('Version','');let env=prompt('Environment','Development');state.releases.unshift({product,version,env,status:'Planned',date:new Date().toISOString().slice(0,10),notes:''});save()};
function renderTasks(){ $('#taskRows').innerHTML=state.tasks.map((t,i)=>`<div class="item ${t.priority==='HIGH'?'hot':''}"><b>${String(i+1).padStart(2,'0')}</b><div><strong class="${t.done?'strike':''}">${esc(t.text)}</strong><span>${esc(t.type)}</span></div><em>${esc(t.priority)}</em><input type="checkbox" ${t.done?'checked':''} onchange="state.tasks[${i}].done=this.checked;save()"></div>`).join('') }
function renderMilestones(){ $('#milestoneRows').innerHTML=state.milestones.map((m,i)=>`<div class="milestone"><div><b>${esc(m.title)}</b><span>${esc(m.target)} · ${esc(m.status)}</span></div><div class="bar"><i style="width:${m.progress}%"></i></div><strong>${m.progress}%</strong><button onclick="editMilestone(${i})">Edit</button></div>`).join('') }
window.editMilestone=i=>{let m=state.milestones[i];let p=prompt('Progress %',m.progress);if(p===null)return;m.progress=Math.max(0,Math.min(100,+p||0));m.status=prompt('Status',m.status)||m.status;save()};
function renderMarketing(){ $('#campaignRows').innerHTML=state.campaigns.map(c=>`<div class="data-row"><b>${esc(c.name)}</b><span>${esc(c.channel)}</span><span>${esc(c.status)}</span><span>${esc(c.goal)}</span></div>`).join('') }
function renderIdeas(){ $('#ideaRows').innerHTML=state.ideas.map((x,i)=>`<div class="data-row"><b>${esc(x.name)}</b><span>${esc(x.problem)}</span><span>Fit ${x.fit}/10 · Effort ${x.effort}/10</span><span>${esc(x.status)}</span><button onclick="state.ideas.splice(${i},1);save()">×</button></div>`).join('') }
window.addIdea=()=>{let name=prompt('Idea / product name');if(!name)return;let problem=prompt('Problem it solves','');state.ideas.push({name,problem,fit:5,effort:5,status:'New'});save()};
function renderConnections(){ $('#connectionRows').innerHTML=Object.entries(state.connections).map(([k,v])=>`<div class="health-row"><span>${k.toUpperCase()}<small>${esc(v.detail)}</small></span><b>${esc(v.status)}</b></div>`).join('') }
function renderScore(){let done=state.tasks.filter(t=>t.done).length;$('#scorecards').innerHTML=`<div><small>PRODUCT READINESS</small><strong>${Math.round(state.milestones[0].progress)}%</strong></div><div><small>PROSPECTS</small><strong>${state.business.prospects}</strong></div><div><small>DESIGN PARTNERS</small><strong>${state.business.designPartners}</strong></div><div><small>MRR</small><strong>$${state.business.mrr}</strong></div><div><small>ACTIONS CLOSED</small><strong>${done}/${state.tasks.length}</strong></div>`}
function renderAll(){renderProducts();renderCustomers();renderReleases();renderTasks();renderMilestones();renderMarketing();renderIdeas();renderConnections();renderScore();$('#brandInput').value=state.company.brand;$('#brandPreview').textContent=state.company.brand;$('#legalInput').value=state.company.legal;$('#taglineInput').value=state.company.tagline}
window.saveBrand=()=>{state.company.brand=$('#brandInput').value||'REYLEX';state.company.legal=$('#legalInput').value;state.company.tagline=$('#taglineInput').value;save()};
window.resetDemo=()=>{if(confirm('Reset Owner HQ local data?')){localStorage.removeItem(KEY);location.reload()}}
renderAll();
fetch('/api/me').then(r=>r.ok?r.json():null).then(data=>{const item=$('#subscriptionsNav');if(item&&data?.identity_access_pilot===true)item.hidden=false;}).catch(()=>{});

// One shared product directory; per-browser private overrides remain optional.
(function(){
 const products=globalThis.REYLEX_PRODUCT_DIRECTORY||[];
 const key='reylex.product.urls';
 const storageKeys={jworks:'JWORKS_URL',pulse:'PULSE_URL',trace:'TRACE_URL'};
 const shortcuts=document.getElementById('hqLaunchLinks');
 const connections=document.getElementById('productConnections');
 function safeURL(value){
  if(typeof value!=='string'||!value.trim())return null;
  try{const u=new URL(value.trim());return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
 }
 let overrides={};
 try{const raw=JSON.parse(localStorage.getItem(key)||'{}');if(raw&&typeof raw==='object'&&!Array.isArray(raw))overrides=raw;}catch{}
 function link(label,url,external=true){
  const a=document.createElement('a');a.textContent=label;a.href=url;
  if(external){a.target='_blank';a.rel='noopener noreferrer';a.setAttribute('aria-label',label+' (opens in a new tab)');}
  return a;
 }
 function copy(tag,text){const node=document.createElement(tag);node.textContent=text;return node;}
 function render(){
  if(shortcuts)shortcuts.replaceChildren(link('REYLEX corporate site','/',false),...products.map(p=>link(p.label,safeURL(overrides[storageKeys[p.id]])||p.url)));
  if(!connections)return;
  connections.replaceChildren(...products.map(p=>{
   const k=storageKeys[p.id],custom=safeURL(overrides[k]),tile=document.createElement('div');tile.className='connect-tile';
   const label=document.createElement('label'),input=document.createElement('input'),message=copy('p','');message.setAttribute('role','status');
   input.type='url';input.placeholder=p.url;input.value=custom||'';input.className='product-url';label.append(copy('span','Optional private URL for '+p.name),input);
   const action=link(p.label,custom||p.url);
   tile.append(copy('small',p.status),copy('h3',p.name),copy('p','Use the verified default or set a private override for this browser.'),action,label,message);
   input.addEventListener('change',()=>{
    const url=safeURL(input.value);
    if(input.value.trim()&&!url){message.textContent='Enter an HTTPS URL without embedded credentials.';return;}
    const next={...overrides};if(url)next[k]=url;else delete next[k];
    try{localStorage.setItem(key,JSON.stringify(next));}catch{message.textContent='This browser could not save the URL. No link changed.';return;}
    overrides=next;action.href=url||p.url;input.value=url||'';
    if(shortcuts)shortcuts.replaceChildren(link('REYLEX corporate site','/',false),...products.map(entry=>link(entry.label,safeURL(overrides[storageKeys[entry.id]])||entry.url)));
    message.textContent=url?'Private link saved in this browser.':'Verified default restored.';
   });
   return tile;
  }));
 }
 render();
})();
