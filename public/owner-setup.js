let token = location.hash.slice(1);
history.replaceState(null,'',location.pathname);
const form=document.getElementById('ownerSetup');
const state=document.getElementById('state');
const password=document.getElementById('newPassword');
const saved=document.getElementById('saved');
const reveal=document.getElementById('reveal');
if(!/^[A-Za-z0-9_-]{43}$/.test(token)){
  state.textContent='Open your private, one-time setup invitation to continue.';
}else{
  form.hidden=false;
  password.addEventListener('input',()=>{saved.checked=false;});
  document.getElementById('generate').onclick=()=>{
    password.value=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');
    saved.checked=false;
  };
  reveal.onclick=()=>{
    const show=password.type==='password';
    password.type=show?'text':'password';
    reveal.setAttribute('aria-pressed',String(show));
    reveal.textContent=show?'Hide password':'Show password';
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    const submit=form.querySelector('[type=submit]');
    if(submit.disabled||!saved.checked)return;
    submit.disabled=true;
    try{
      const res=await fetch('/api/auth/enroll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,password:password.value})});
      const msg=await res.json().catch(()=>null);
      if(!msg)throw Error('Company HQ returned an unexpected server response. Your invitation may still be valid.');
      if(!res.ok)throw Error(msg.error||'Setup did not complete.');
      form.reset();token='';form.hidden=true;
      state.textContent='Password saved. Use Company HQ sign-in below.';
    }catch(error){state.textContent=error.message;}finally{submit.disabled=false;}
  };
}
