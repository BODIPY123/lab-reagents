
/* Lab Ledger V3.3.2 | 手机底部导航
   Additive enhancement. Does not change authentication, RLS, inventory or click handlers.
   Only enhances a recognized existing sidebar; unknown layouts are left untouched. */
(() => {
  "use strict";
  if(document.getElementById("ll-nav-style-v332"))return;
  const style=document.createElement("style");
  style.id="ll-nav-style-v332";
  style.textContent="\n/* Lab Ledger V3.3.2 · mobile bottom navigation; desktop remains unchanged. */\n.ll-nav-icon,.ll-nav-text{display:none}\n@media(min-width:721px){.sidebar .ll-nav > .ll-nav-more{display:none!important}}\n@media(max-width:720px){\n  .sidebar .ll-nav-wrap{\n    position:fixed!important;z-index:80;left:0;right:0;bottom:0;width:auto!important;\n    background:#fff!important;border-top:1px solid #d8e5df!important;\n    padding:7px max(10px,env(safe-area-inset-right,0px)) calc(7px + env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px))!important;\n    box-shadow:0 -5px 24px #15384514!important;\n    box-sizing:border-box;max-height:65vh;max-height:65dvh;overflow:auto;overscroll-behavior:contain;\n  }\n  .sidebar .ll-nav-wrap .nav-caption{display:none!important}\n  .sidebar .ll-nav{\n    display:grid!important;grid-template-columns:repeat(var(--ll-cols,4),minmax(0,1fr))!important;\n    gap:5px!important;padding:0!important;overflow:visible!important;align-items:stretch;\n  }\n  .sidebar .ll-nav > .ll-nav-item{\n    position:relative!important;width:100%!important;min-width:0!important;\n    min-height:56px!important;height:auto!important;padding:6px 3px!important;\n    display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;\n    gap:3px!important;border:1px solid transparent!important;border-radius:10px!important;\n    font-size:0!important;line-height:1!important;text-decoration:none!important;text-align:center!important;\n    background:transparent!important;color:#526d66!important;box-sizing:border-box;\n    white-space:normal!important;overflow:visible!important;\n  }\n  .sidebar .ll-nav > .ll-nav-item > :not(.ll-nav-icon):not(.ll-nav-text):not(.nav-count){display:none!important}\n  .sidebar .ll-nav > .ll-nav-item .ll-nav-icon{display:flex;align-items:center;justify-content:center;flex:none;height:23px;width:25px}\n  .ll-nav-icon svg{width:22px;height:22px;display:block}\n  .sidebar .ll-nav > .ll-nav-item .ll-nav-text{display:block;font-size:12px;font-weight:650;line-height:1.2;max-width:100%;white-space:normal;overflow-wrap:anywhere}\n  .sidebar .ll-nav > .ll-nav-item.active,.sidebar .ll-nav > .ll-nav-item[aria-current=\"page\"],\n  .sidebar .ll-nav > .ll-nav-more.ll-more-active,.sidebar .ll-nav > .ll-nav-more[aria-expanded=\"true\"]{\n    background:#e5f1eb!important;color:#12665b!important;border-color:#d1e6dc!important;\n  }\n  .sidebar .ll-nav > .ll-nav-item:focus-visible{outline:2px solid #166b63;outline-offset:-2px}\n  .sidebar .ll-nav > .ll-nav-item .nav-count{top:3px!important;right:5px!important;font-size:10px!important;min-width:16px;padding:2px 4px;z-index:1}\n  .sidebar .ll-nav > .ll-nav-primary{grid-column:var(--ll-col);grid-row:1}\n  .sidebar .ll-nav > .ll-nav-extra{display:none!important}\n  .sidebar .ll-nav.ll-open > .ll-nav-primary{grid-row:var(--ll-last-row,2)}\n  .sidebar .ll-nav.ll-open > .ll-nav-extra{\n    display:flex!important;grid-column:var(--ll-col);grid-row:var(--ll-row);\n    border-color:#e2ece6!important;background:#f8fbf9!important;min-height:61px!important;\n  }\n  .sidebar .ll-nav.ll-open > .ll-nav-extra.active{background:#e5f1eb!important;color:#12665b!important}\n  .sidebar .ll-nav > .ll-nav-more{cursor:pointer}\n  .main.ll-nav-main{padding-bottom:calc(100px + env(safe-area-inset-bottom,0px))!important}\n}\n@media(max-width:360px){\n  .sidebar .ll-nav > .ll-nav-item .ll-nav-text{font-size:11px}\n  .sidebar .ll-nav-wrap{padding-left:6px!important;padding-right:6px!important}\n}\n@media(prefers-reduced-motion:reduce){.ll-nav-item{transition:none!important}}\n";
  document.head.append(style);
  const media=window.matchMedia("(max-width:720px)");
  const icons={
    home:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    ledger:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 11h6M9 15h4M3 6v12"/>',
    map:'<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16"/>',
    review:'<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="2" width="6" height="5" rx="1.4"/><path d="m9 13 2 2 4-4"/>',
    users:'<circle cx="10" cy="7" r="3"/><path d="M3 21v-3a7 7 0 0 1 14 0v3M16 4a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 4v3"/>',
    audit:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
    batch:'<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
    more:'<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>'
  };
  const svg=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[k]||icons.more)+'</svg>';
  let current=null, scheduled=false;
  const plain=el=>Array.from(el.childNodes).filter(x=>!(x.nodeType===1&&x.matches(".ll-nav-icon,.ll-nav-text,.nav-count"))).map(x=>x.textContent||"").join("").trim();
  const getType=el=>{
    const tab=el.dataset.tab||"", href=el.getAttribute("href")||"", t=plain(el);
    if(tab==="dashboard"||/工作总览|总览仪表盘/.test(t))return ["home","总览",0];
    if(tab==="reagents"||/试剂台账|试剂电子台账/.test(t))return ["ledger","台账",1];
    if(el.id==="location-map-link-v32"||/location-map-v32\.html/.test(href)||/存放地图/.test(t))return ["map","地图",2];
    if(tab==="review"||/审核中心|我的申请/.test(t))return ["review",/我的申请/.test(t)?"我的申请":"审核中心",-1];
    if(tab==="members"||/成员管理/.test(t))return ["users","成员管理",-1];
    if(tab==="audit"||/操作记录/.test(t))return ["audit","操作记录",-1];
    if(/batch-v31\.html/.test(href)||/批量|回收站/.test(t))return ["batch","批量管理",-1];
    return ["more",t.replace(/^[^\p{L}\p{N}]+/u,"").trim()||"其他功能",-1];
  };
  function decorate(el,icon,label){
    let a=el.querySelector(":scope > .ll-nav-icon"),b=el.querySelector(":scope > .ll-nav-text");
    if(!a){a=document.createElement("span");a.className="ll-nav-icon";a.setAttribute("aria-hidden","true");el.append(a)}
    if(a.dataset.icon!==icon){a.innerHTML=svg(icon);a.dataset.icon=icon}
    if(!b){b=document.createElement("span");b.className="ll-nav-text";b.setAttribute("aria-hidden","true");el.append(b)}
    if(b.textContent!==label)b.textContent=label;
    // Preserve the original accessible label if supplied, and retain original text/handlers.
    if(!el.hasAttribute("aria-label"))el.setAttribute("aria-label",plain(el).replace(/^[^\p{L}\p{N}]+/u,"").trim()||label);
    el.classList.add("ll-nav-item");
  }
  function openMenu(open,restore=false){
    if(!current)return;
    const nav=current.nav, more=current.more;
    if(!more||!more.isConnected)return;
    const next=Boolean(open&&media.matches&&current.extra.length);
    nav.classList.toggle("ll-open",next);
    more.setAttribute("aria-expanded",String(next));
    more.setAttribute("aria-label",next?"收起更多功能":"展开更多功能");
    decorate(more,next?"close":"more",next?"收起":"更多");
    if(restore&&media.matches)more.focus();
  }
  function update(){
    scheduled=false;
    const nav=document.querySelector(".sidebar .nav");
    if(!nav){current=null;return}
    const items=[...nav.children].filter(el=>el.matches("button.nav-btn,a.nav-btn")&&!el.classList.contains("ll-nav-more"));
    const typed=items.map(el=>({el,kind:getType(el)}));
    // Never guess at an unfamiliar layout.
    if(!typed.some(x=>x.kind[2]===0)||!typed.some(x=>x.kind[2]===1))return;
    const used=new Set(),primary=[],extra=[];
    for(const x of typed){
      const k=x.kind[2];
      if(k>=0&&!used.has(k)){primary.push(x);used.add(k)}else extra.push(x);
    }
    primary.sort((a,b)=>a.kind[2]-b.kind[2]);
    const same=current?.nav===nav,wasOpen=same&&nav.classList.contains("ll-open");
    let more=nav.querySelector(":scope > .ll-nav-more");
    if(extra.length&&!more){
      more=document.createElement("button");more.type="button";more.className="nav-btn ll-nav-more";
      more.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();openMenu(more.getAttribute("aria-expanded")!=="true")});
      nav.append(more);
    }else if(!extra.length&&more){more.remove();more=null}
    current={nav,more,extra};
    nav.classList.add("ll-nav");
    nav.parentElement.classList.add("ll-nav-wrap");
    nav.closest(".layout")?.querySelector(".main")?.classList.add("ll-nav-main");
    const cols=Math.max(2,primary.length+(extra.length?1:0));
    nav.style.setProperty("--ll-cols",cols);
    nav.style.setProperty("--ll-last-row",Math.ceil(extra.length/cols)+1);
    for(const [i,x] of primary.entries()){
      decorate(x.el,x.kind[0],x.kind[1]);x.el.classList.add("ll-nav-primary");x.el.classList.remove("ll-nav-extra");
      x.el.style.setProperty("--ll-col",i+1);
    }
    for(const [i,x] of extra.entries()){
      decorate(x.el,x.kind[0],x.kind[1]);x.el.classList.add("ll-nav-extra");x.el.classList.remove("ll-nav-primary");
      x.el.style.setProperty("--ll-col",i%cols+1);x.el.style.setProperty("--ll-row",Math.floor(i/cols)+1);
    }
    if(more){
      more.classList.add("ll-nav-primary");more.style.setProperty("--ll-col",cols);
      more.classList.toggle("ll-more-active",extra.some(x=>x.el.classList.contains("active")||x.el.getAttribute("aria-current")==="page"));
      openMenu(wasOpen);
    }
  }
  function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(update)}}
  function start(){
    update();
    new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});
    document.addEventListener("click",e=>{
      if(current?.nav.classList.contains("ll-open")&&!e.target.closest?.(".ll-nav-more"))openMenu(false);
      schedule();
    });
    document.addEventListener("keydown",e=>{if(e.key==="Escape"&&current?.nav.classList.contains("ll-open")){e.preventDefault();openMenu(false,true)}});
    media.addEventListener?.("change",()=>{openMenu(false);schedule()});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();
