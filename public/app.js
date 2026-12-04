const menu=document.querySelector('.menu');
const nav=document.getElementById('site-nav');
if(menu&&nav){
  const mobile=window.matchMedia('(max-width: 850px)');
  function setOpen(open){
    nav.classList.toggle('menu-open',open);
    menu.setAttribute('aria-expanded',String(open));
    menu.setAttribute('aria-label',open?'Close navigation':'Open navigation');
  }
  menu.addEventListener('click',()=>setOpen(menu.getAttribute('aria-expanded')!=='true'));
  mobile.addEventListener('change',()=>setOpen(false));
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&menu.getAttribute('aria-expanded')==='true'){
      setOpen(false);
      menu.focus();
    }
  });
  nav.addEventListener('click',event=>{if(event.target.closest('a'))setOpen(false);});
}
