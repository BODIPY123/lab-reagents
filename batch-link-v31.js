/* Optional native-menu link. No changes to app.js, no database access here. */
(() => {
  function attach(){
    const app=document.querySelector('#app');
    const adminNav=app?.querySelector('[data-tab="members"]');
    const nav=adminNav?.closest('nav');
    if(!nav || nav.querySelector('#v31-batch-nav'))return;
    const a=document.createElement('a');
    a.id='v31-batch-nav'; a.className='nav-btn'; a.href='./batch-v31.html';
    a.style.cssText='text-decoration:none;display:flex;align-items:center;gap:10px;';
    const label=document.createElement('span');label.className='nav-left';label.textContent='▣　批量库存 / 回收站';
    a.append(label);nav.append(a);
  }
  const root=document.querySelector('#app');
  if(root){new MutationObserver(attach).observe(root,{childList:true,subtree:true});attach();}
})();
