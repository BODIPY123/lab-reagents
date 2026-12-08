
/* Adds an ordinary link to the member navigation after the original app renders.
   No login state or data is changed. If a newer nav is incompatible, use the direct URL. */
(() => {
  function attach(){
    if(document.getElementById("location-map-link-v32"))return;
    const nav=[...document.querySelectorAll(".sidebar .nav, .sidebar nav, nav")].find(n=>n.textContent.includes("试剂台账"));
    if(!nav)return;
    const a=document.createElement("a");
    a.id="location-map-link-v32";a.href="./location-map-v32.html";a.className="nav-btn";
    a.style.cssText="display:flex;align-items:center;text-decoration:none;gap:10px;";
    a.textContent="▦　试剂存放地图";
    const near=[...nav.children].find(n=>n.textContent.includes("试剂台账"));
    if(near)near.after(a);else nav.append(a);
  }
  const start=()=>{attach();new MutationObserver(attach).observe(document.body,{childList:true,subtree:true})};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();
