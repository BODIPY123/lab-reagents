/* Supabase SDK is loaded when the deployment configuration is present. */

const $ = (q) => document.querySelector(q);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g,
  (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]);
const fmtDate = (value) => value ? new Date(value).toLocaleString("zh-CN", {hour12:false}) : "—";
const abbr = (value,n=28) => (String(value ?? "").length > n ? String(value).slice(0,n)+"…" : String(value ?? ""));
const categories = [
  "待核定","未列管","其他危险化学品","易制毒化学品",
  "易制爆危险化学品","剧毒化学品","民用爆炸物品","多重列管"
];
// 危险特性与公安管制类别分开记录；并非自动法规判定。
const hazardOptions = [
  "待核定","易燃","腐蚀性","急性毒性","氧化性",
  "爆炸危险","刺激性/有害","健康危害","环境危害","其他"
];
const hazardList = r => (Array.isArray(r?.hazard_tags) && r.hazard_tags.length ? r.hazard_tags : ["待核定"]);
const hazardText = r => hazardList(r).join("、");
const hazardChips = r => hazardList(r).map(t => `<span class="hazard-chip ${t === "待核定" ? "hazard-pending" : ""}">${esc(t)}</span>`).join("");
const TAXONOMY = {"有机溶剂": ["常规含氮溶剂", "常规卤代溶剂", "超干溶剂", "常规含氧溶剂", "常规烃类溶剂", "常规含硫溶剂"], "有机合成试剂": ["有机硫试剂", "有机合成砌块", "反应试剂与助剂", "含氧有机试剂", "有机磷、硅与金属试剂"], "酸及酸衍生物": ["脂肪族及脂环族羧酸", "芳香酸、杂环酸与多酚", "羧酸酯与磷酸酯", "无机酸与酸性配方", "酸酐、酰卤与磺酰氯"], "碱及含氮试剂": ["胺盐、脒盐与酰肼", "有机磷试剂", "氨基醇", "无机碱与醇盐", "脂肪胺与多胺", "含氮杂环与环状碱"], "无机盐与金属试剂": ["氢化物与硼氢化物", "稀土与碱土金属盐", "过渡金属盐与配合物", "碱金属盐与铵盐", "过硫酸盐与无机氧化剂", "无机单质", "其他无机卤化试剂"], "染料与指示剂": ["荧光染料与标记试剂", "染色与显色试剂", "酸碱与络合指示剂"], "生化试剂与培养基": ["生化检测试剂与代谢物", "缓冲剂与螯合剂", "氨基酸及衍生物", "表面活性剂与变性剂", "维生素与抗氧化剂", "抗生素及相关中间体", "培养基组分", "糖类、糖衍生物与甜味剂"], "聚合物、单体与材料": ["环状酯单体", "丙烯酸类与苯乙烯类单体", "聚合物与高分子材料", "无机材料与填料", "聚合引发剂"]};
const blankFilters = () => ({name:"",cas:"",location:"",spec:"",purity:"",brand:"",reagent_class:"",reagent_group:"",hazard:"",stock:"all",sort:"name"});
let reagentPage = 1;
const PAGE_SIZE=25;
const groupsFor = c => [...new Set([...(c ? (TAXONOMY[c]||[]) : Object.values(TAXONOMY).flat()), ...records.filter(r=>!c||r.reagent_class===c).map(r=>r.reagent_group)].filter(Boolean))];
const classes=()=>[...new Set([...Object.keys(TAXONOMY),...records.map(r=>r.reagent_class).filter(Boolean)])];
const opts=(items,selected,all)=>`<option value="">${all}</option>${items.map(c=>`<option value="${esc(c)}" ${selected===c?"selected":""}>${esc(c)}</option>`).join("")}`;
const classKey=r=>r.reagent_class||"__unclassified__";
const groupKey=r=>r.reagent_group||"__unclassified__";
function classNav(){
  const rows=[...classes(),"__unclassified__"];
  return `<section class="card card-pad v3-class-card"><div class="card-head"><div><h2>按试剂分类浏览</h2><small>登记行数 · 与公安管制类别分开</small></div></div><div class="v3-class-grid">
  <button class="v3-cat ${!advanced.reagent_class?"selected":""}" data-act="class-browse" data-class=""><span>全部试剂</span><strong>${records.length}</strong></button>
  ${rows.map(c=>`<button class="v3-cat ${advanced.reagent_class===c?"selected":""}" data-act="class-browse" data-class="${esc(c)}"><span>${c==="__unclassified__"?"待分类":esc(c)}</span><strong>${records.filter(r=>classKey(r)===c).length}</strong></button>`).join("")}</div></section>`;
}
function locationNav(){
 const counts=new Map();
 records.forEach(r=>counts.set(r.storage_location||"__missing__", (counts.get(r.storage_location||"__missing__")||0)+1));
 return `<section class="card card-pad v3-class-card"><div class="card-head"><h2>按储存位置浏览</h2><small>点击位置筛选台账</small></div><div class="v3-class-grid">${[...counts.entries()].sort((a,b)=>a[0].localeCompare(b[0],"zh-CN")).map(([loc,n])=>`<button class="v3-cat" data-act="location-browse" data-location="${esc(loc)}"><span>${loc==="__missing__"?"待填写":esc(loc)}</span><strong>${n}</strong></button>`).join("")||emptyState("暂无库存")}</div></section>`;
}
const actions = {create:"新增试剂",update:"修改记录",archive:"归档试剂"};
const statuses = {pending:"待审核",approved:"已通过",rejected:"已驳回"};
const cfg = window.LAB_CONFIG ?? {};

let sb = null;
let user = null;
let member = null;
let records = [];
let requests = [];
let members = [];
let invites = [];
let audits = [];
let view = "dashboard";
let search = "";
let catFilter = "";
let advanced = blankFilters();
let advancedOpen = false;
let toastTimer = null;
let modalState = null;
let busy = false;

function isAdmin(){ return member?.role === "admin" && member?.active === true; }
function showToast(message, error=false) {
  const node=$("#toast");
  node.textContent=String(message || "已完成");
  node.className=`show${error ? " error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{node.className="";},3900);
}
function checkError(response) {
  if(response?.error) throw new Error(response.error.message || "操作失败");
  return response?.data;
}
function statusBadge(status) {
  const variant={pending:"warn",approved:"success",rejected:"danger"}[status] || "neutral";
  return `<span class="tag tag-${variant}">${esc(statuses[status]||status)}</span>`;
}
function categoryBadge(category) {
  return `<span class="tag ${category === "待核定" ? "tag-warn" :
    category === "未列管" ? "tag-success" : "tag-neutral"}">${esc(category)}</span>`;
}
function userLabel(id){
  const p=members.find(m=>m.id===id) || (id===user?.id?member:null);
  if(p) {
    const name=String(p.display_name||"").trim();
    return name ? `${name}（${p.email}）` : p.email;
  }
  return id===user?.id ? (user?.email||"当前成员") : (id?.slice(0,8)+"…" || "—");
}
function qValue(record) { return record.quantity == null ? "待盘点" :
  `${Number(record.quantity).toLocaleString("zh-CN",{maximumFractionDigits:3})}${record.unit ? " "+record.unit : ""}`; }
function emptyState(text="暂无记录", icon="⌁") {
  return `<div class="empty"><div class="empty-mark">${icon}</div><div>${esc(text)}</div></div>`;
}
function formErrorMessage(error) {
  const message=String(error?.message ?? error ?? "未知错误");
  if(/Invalid login credentials/.test(message)) return "邮箱或密码错误";
  if(/Email not confirmed/.test(message)) return "请先点击邮箱中的验证链接";
  if(/User already registered/.test(message)) return "此邮箱已经注册，请直接登录";
  if(/rate limit/i.test(message)) return "操作过于频繁，请稍后再试";
  return message;
}
function submitLabel(text,processing="处理中…"){
  return busy ? processing : text;
}

async function start() {
  if(!cfg.supabaseUrl || !cfg.supabasePublishableKey ||
    cfg.supabaseUrl.includes("YOUR_PROJECT") || cfg.supabasePublishableKey.includes("REPLACE_ME")){
    $("#app").innerHTML = `<div class="boot-loader">
      <div style="font-size:34px">⚙</div><h2>还差一步配置</h2>
      <p>请按 README 中的说明修改 <code>config.js</code>，<br>填入 Supabase 项目 URL 和 Publishable Key。</p>
      <p class="mini">注意：不要填写 Supabase Secret Key。</p><p><a href="./preview.html" class="btn">先看交互效果预览</a></p></div>`;
    return;
  }
  try {
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2?bundle");
    sb = createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, {
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
    });
    await resolveSession();
    sb.auth.onAuthStateChange((event) => {
      if(["SIGNED_IN","SIGNED_OUT","USER_UPDATED"].includes(event)){
        setTimeout(()=>resolveSession().catch(e=>showToast(formErrorMessage(e),true)),0);
      }
    });
  } catch(err){
    $("#app").innerHTML=`<div class="boot-loader"><h2>连接服务失败</h2>
      <p>${esc(formErrorMessage(err))}</p><button class="btn" data-act="retry-boot">重新连接</button></div>`;
  }
}
async function resolveSession() {
  const {data,error} = await sb.auth.getUser();
  user = !error ? data?.user : null;
  if(!user) {
    member=null;records=[];requests=[];
    renderLogin();
    return;
  }
  const {data:profile,error:profileError} = await sb
    .from("members").select("*").eq("id",user.id).maybeSingle();
  if(profileError) throw profileError;
  member = profile;
  if(!member?.active) {
    renderNoAccess();
    return;
  }
  await fetchAll();
  renderApp();
}
function renderLogin(){
  $("#app").innerHTML = `<div class="login-page">
    <section class="login-art">
      <div class="login-brand"><span class="brand-logo">⌬</span>
        <div>实验室试剂云台账<div class="brand-sub">LAB LEDGER / INVENTORY</div></div></div>
      <div class="login-lead"><div class="kicker" style="color:#9accc3">SECURE · COLLABORATIVE</div>
        <h1>每一瓶试剂，<br>都有迹可循。</h1>
        <p>统一台账 · 成员提交 · 管理员审核 · 完整留痕<br>为实验室的日常管理，建立一份可信赖的记录。</p></div>
      <div class="login-art-foot">专属实验室成员入口 · 非公开库存信息</div>
    </section>
    <section class="login-form-side">
      <div class="login-panel">
        <div class="kicker">MEMBER ACCESS</div>
        <h2>欢迎回来</h2>
        <p class="muted mini">仅受邀的实验室成员可访问数据</p>
        <form id="login-form" class="form-stack">
          <label>邮箱<input name="email" type="email" autocomplete="username" required placeholder="name@university.edu"></label>
          <label>密码<input name="password" type="password" autocomplete="current-password" minlength="6" required placeholder="请输入密码"></label>
          <button class="btn btn-primary" type="submit">登录实验室台账</button>
        </form>
        <div class="login-divider">首次加入？</div>
        <button class="btn" data-act="register" style="width:100%">使用受邀邮箱注册</button>
        <p class="login-helper" style="margin:18px 0 0">
        请先让管理员将邮箱加入成员名单，再注册并验证邮箱。网站入口公开，但台账内容只有授权人员可见。</p>
      </div>
    </section>
  </div>`;
}
function renderNoAccess(){
  $("#app").innerHTML = `<div class="boot-loader"><div style="font-size:42px">🔒</div>
    <h2>暂未获得实验室访问权限</h2>
    <p>已登录：${esc(user?.email||"")}</p>
    <p class="mini" style="max-width:430px;line-height:1.9">
      请管理员将此邮箱加入授权名单。若刚刚收到邀请，请先完成邮箱验证，再重新登录。</p>
    <div style="display:flex;justify-content:center;gap:10px">
      <button class="btn" data-act="refresh-access">重新检查权限</button>
      <button class="btn btn-primary" data-act="logout">退出登录</button></div></div>`;
}
async function fetchReagentsPaged() {
  const all = [];
  // Supabase API 的单次返回量可能有上限，按每页500行读取，避免大量台账缺页。
  for (let page = 0; page < 200; page++) {
    const response = await sb.from("reagents").select("*")
      .eq("active", true).order("id", {ascending:true})
      .range(page * 500, page * 500 + 499);
    const data = checkError(response) || [];
    all.push(...data);
    if (data.length < 500) break;
  }
  return all.sort((a,b)=>String(a.name).localeCompare(String(b.name),"zh-CN")
    || String(a.id).localeCompare(String(b.id)));
}
async function fetchAll() {
  const admin = isAdmin();
  const reagentPromise = fetchReagentsPaged();
  const queries = [
    sb.from("change_requests").select("*").order("submitted_at",{ascending:false}).limit(300)
  ];
  if(admin) queries.push(
    sb.from("members").select("*").order("email"),
    sb.from("allowed_emails").select("*").order("email"),
    sb.from("audit_events").select("*").order("created_at",{ascending:false}).limit(200)
  );
  const responses = await Promise.all(queries);
  responses.forEach(checkError);
  records = await reagentPromise;
  requests = responses[0].data || [];
  members = admin ? (responses[1].data || []) : [];
  invites = admin ? (responses[2].data || []) : [];
  audits = admin ? (responses[3].data || []) : [];
}
function navButton(key,icon,label) {
  let count = "";
  if(key==="review"){
    const num=requests.filter(r=>r.status==="pending").length;
    if(num)count=`<span class="nav-count">${num}</span>`;
  }
  return `<button class="nav-btn ${view===key?"active":""}" data-act="tab" data-tab="${key}">
      <span class="nav-left"><span class="nav-emoji">${icon}</span>${label}</span>${count}
    </button>`;
}
function titleForView(){
  return ({dashboard:["总览仪表盘","掌握实验室试剂库存与待审核动态"],
    reagents:["试剂电子台账","检索、查看并提交试剂信息更新"],
    review:[isAdmin()?"审核中心":"我的申请","所有修改经管理员确认后才生效"],
    members:["成员与权限","添加受邀邮箱、授权角色及停用成员"],
    audit:["操作留痕","查看重要操作及审批变更记录"]})[view] || ["试剂台账",""];
}

function labelTableCells(root) {
  if (!root) return;
  const tables = root.matches?.("table") ? [root] : [...root.querySelectorAll("table")];
  tables.forEach(table => {
    const headings = [...table.querySelectorAll("thead th")].map(th => th.textContent.trim());
    table.querySelectorAll("tbody tr").forEach(tr => {
      [...tr.children].forEach((cell, index) => {
        if (cell.tagName === "TD" && !cell.hasAttribute("colspan")) {
          cell.setAttribute("data-label", headings[index] || "详细信息");
        }
      });
    });
  });
}

function renderApp(){
  const [title,sub]=titleForView();
  const role = isAdmin() ? "管理员 · 可审核" : "实验室成员 · 可提交";
  $("#app").innerHTML = `<div class="layout">
    <aside class="sidebar">
      <div class="brand"><span class="brand-logo">⌬</span><div>
        <div class="brand-name">试剂云台账</div><div class="brand-sub">LAB LEDGER / V3</div>
      </div></div>
      <div><div class="nav-caption">WORKSPACE</div><nav class="nav">
        ${navButton("dashboard","◫","工作总览")}
        ${navButton("reagents","▤","试剂台账")}
        ${navButton("review","◎",isAdmin()?"审核中心":"我的申请")}
        ${isAdmin()?navButton("members","♙","成员管理"):""}
        ${isAdmin()?navButton("audit","◷","操作记录"):""}
      </nav></div>
      <div class="sidebar-bottom">
        <div class="small-kicker">CURRENT MEMBER</div>
        <div class="user-name">${esc(member?.display_name?.trim() || "未设置显示名称")}</div>
        <div class="user-email">${esc(user?.email||"")}</div>
        <div class="user-role">${esc(role)}</div>
        <button class="btn" data-act="profile">✎　修改我的显示名称</button>
        <button class="btn" data-act="logout">⇥　退出登录</button>
      </div>
    </aside>
    <main class="main">
      <header class="header">
        <div><span class="kicker">LABORATORY MANAGEMENT</span>
          <h1>${title}</h1><p class="header-subtitle">${sub}</p></div>
        <div class="header-actions"><span class="tag tag-success"><span class="pill-dot"></span>${esc(member?.display_name?.trim() || "我的账号")} · ${esc(role)}</span>
          <button class="btn mobile-only" data-act="profile">修改名称</button>
          <button class="btn mobile-only" data-act="logout">退出</button>
          <button class="btn" data-act="refresh">↻　刷新</button></div>
      </header>
      <div id="main-content">${renderView()}</div>
      <div class="footer-line">实验室试剂云台账 V3.0 · 重要数据需核对实物瓶签、SDS及本单位的管理规定。
      系统中“待核定”不代表普通试剂；审批功能不能替代法定的危险化学品管理要求。</div>
    </main>
  </div>`;

  labelTableCells($("#app"));
}
function renderView(){
  if(view==="dashboard")return renderDashboard();
  if(view==="reagents")return renderReagents();
  if(view==="review")return renderReview();
  if(view==="members")return renderMembers();
  if(view==="audit")return renderAudit();
  return "";
}
function renderDashboard(){
  const pending=requests.filter(r=>r.status==="pending").length;
  const missing=records.filter(r=>!r.storage_location).length;
  const uncertain=records.filter(r=>r.control_category==="待核定").length;
  const unique=new Set(records.map(r=>r.cas).filter(Boolean)).size;
  const metrics = [
    ["在库试剂记录",records.length,"已建立的有效台账行数","▤"],
    ["储存位置待补",missing,"需要现场核对和补填","⌖"],
    [isAdmin()?"待审核申请":"我的待审申请",pending,"新信息提交后暂不生效","◎"],
    ["管理类别待核定",uncertain,`已录入 CAS ${unique} 种（去重）`,"◈"]
  ];
  const blocks=metrics.map(([name,num,foot,icon])=>`<article class="metric">
    <div class="metric-head"><div class="metric-name">${name}</div><span class="metric-icon">${icon}</span></div>
    <div class="metric-number">${num}</div><div class="metric-foot">${foot}</div></article>`).join("");
  const counts=categories.map(cat=>({cat,num:records.filter(r=>r.control_category===cat).length}))
    .filter(x=>x.num>0);
  const chart=counts.map(x=>`<div style="margin-bottom:14px">
    <div class="progress-item mini"><span>${esc(x.cat)}</span><b>${x.num}</b></div>
    <div class="progress-track"><div class="progress-fill"
      style="width:${records.length ? Math.max(2,Math.round(x.num/records.length*100)) : 0}%"></div></div>
    </div>`).join("");
  const hazards=hazardOptions.map(h=>({name:h,num:records.filter(r=>hazardList(r).includes(h)).length})).filter(h=>h.num);
  const hazardSummary=hazards.length?hazards.map(h=>`<span class="hazard-count"><b>${esc(h.name)}</b><span>${h.num}</span></span>`).join(""):"暂无危险特性登记";
  const activity=requests.slice(0,7).map(r=>`<div class="timeline-item">
    <div class="timeline-dot">◌</div><div class="timeline-detail">
      <div class="timeline-title">${esc(actions[r.action])} · ${esc(requestTitle(r))}</div>
      <div class="timeline-meta">${esc(userLabel(r.submitted_by))} · ${esc(fmtDate(r.submitted_at))}
      · ${esc(statuses[r.status])}</div></div></div>`).join("");
  return `<section class="cards">${blocks}</section>${classNav()}${locationNav()}<section class="columns">
    <div class="card card-pad">
      <div class="card-head"><h2>管理类别分布</h2><span class="badge-inline">仅按已登记类别统计</span></div>
      ${counts.length?chart:emptyState("暂未导入试剂")}
      <div class="info-box">⚑ 类别为“待核定”的条目不能视为“非管制化学品”。
      试剂的最终类别应由管理员结合 CAS、浓度、实物标签、SDS 和最新适用名录确认。</div>
      <div class="hazard-dashboard"><h3>危险特性标签分布（按记录计）</h3><div class="hazard-counts">${hazardSummary}</div>
      <p class="mini muted">一条试剂可对应多个危险特性；“待核定”不代表无危险。</p></div>
    </div>
    <div class="card card-pad">
      <div class="card-head"><h2>最近的提交与审核</h2>
        <button class="btn btn-small" data-act="tab" data-tab="review">查看全部</button></div>
      <div class="timeline">${activity||emptyState("暂无协作记录")}</div>
    </div>
    </section><div class="card card-pad" style="margin-top:18px">
      <div class="card-head"><h2>快捷操作</h2></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn btn-primary" data-act="new">＋ 新增试剂申请</button>
        <button class="btn" data-act="tab" data-tab="reagents">查看完整台账</button>
        ${isAdmin()?'<button class="btn btn-soft" data-act="tab" data-tab="review">进入管理员审核</button>':""}
      </div>
    </div>`;
}
function filteredRecords(){
  const keyword=search.trim().toLowerCase();
  const fields=Object.fromEntries(["name","cas","location","spec","purity"].map(key =>
    [key,String(advanced[key]||"").trim().toLowerCase()]));
  const selected=records.filter(r=>{
    const available=Number(r.quantity);
    const stock= r.quantity==null?"unknown": available===0 ? "zero":"positive";
    return (!catFilter || r.control_category===catFilter)
      && (!advanced.reagent_class || classKey(r)===advanced.reagent_class)
      && (!advanced.reagent_group || groupKey(r)===advanced.reagent_group)
      && (!advanced.brand || (r.brand||"")===advanced.brand)
      && (!fields.purity || String(r.purity||"").toLowerCase().includes(fields.purity))
      && (advanced.exactLocation===undefined || (r.storage_location||"__missing__")===advanced.exactLocation)
      && (!advanced.hazard || hazardList(r).includes(advanced.hazard))
      && (advanced.stock==="all" || stock===advanced.stock)
      && (!keyword || [r.name,r.cas,r.spec,r.storage_location,r.remarks,
          r.control_category,hazardText(r),r.reagent_class,r.reagent_group,r.purity,r.brand].join(" ").toLowerCase().includes(keyword))
      && (!fields.name || String(r.name||"").toLowerCase().includes(fields.name))
      && (!fields.cas || String(r.cas||"").toLowerCase().includes(fields.cas))
      && (!fields.location || String(r.storage_location||"").toLowerCase().includes(fields.location))
      && (!fields.spec || String(r.spec||"").toLowerCase().includes(fields.spec));
  });
  return selected.sort((a,b)=>{
    if(advanced.sort==="cas")return String(a.cas||"").localeCompare(String(b.cas||""));
    if(advanced.sort==="location")return String(a.storage_location||"").localeCompare(String(b.storage_location||""),"zh-CN");
    if(advanced.sort==="quantity-asc"||advanced.sort==="quantity-desc"){
      if(a.quantity==null&&b.quantity==null)return 0;
      if(a.quantity==null)return 1;
      if(b.quantity==null)return -1;
      return (Number(a.quantity)-Number(b.quantity))*(advanced.sort==="quantity-asc"?1:-1);
    }
    if(advanced.sort==="recent")return String(b.updated_at||"").localeCompare(String(a.updated_at||""));
    return String(a.name||"").localeCompare(String(b.name||""),"zh-CN");
  });
}
function recordRows(){
  const all=filteredRecords();
  reagentPage=Math.min(Math.max(1,reagentPage),Math.max(1,Math.ceil(all.length/PAGE_SIZE)));
  const list=all.slice((reagentPage-1)*PAGE_SIZE,reagentPage*PAGE_SIZE);
  if(!list.length)return `<tr><td colspan="11">${emptyState("没有符合条件的试剂记录")}</td></tr>`;
  return list.map(r=>`<tr>
    <td><div class="cell-title wrap">${esc(r.name)}</div></td>
    <td><span style="font-variant-numeric:tabular-nums">${esc(r.cas||"—")}</span></td>
    <td><div class="wrap">${esc(r.reagent_class||"待分类")}</div><small>${esc(r.reagent_group||"待分组")}</small></td>
    <td>${esc(r.purity||"—")}</td>
    <td>${esc(r.spec||"—")}</td>
    <td>${esc(r.brand||"—")}</td>
    <td>${esc(qValue(r))}</td>
    <td><div class="wrap ${!r.storage_location?"muted-value":""}">${esc(r.storage_location||"待填写")}</div></td>
    <td>${categoryBadge(r.control_category)}</td>
    <td><div class="hazard-tags">${hazardChips(r)}</div></td>
    <td class="action-cell"><button class="btn btn-small" data-act="edit" data-id="${r.id}">申请修改</button>
      <button class="btn btn-small btn-danger" data-act="archive" data-id="${r.id}">申请归档</button></td>
  </tr>`).join("");
}
function pagerHTML(){
  const n=filteredRecords().length,pages=Math.max(1,Math.ceil(n/PAGE_SIZE));
  return `<span class="mini muted">${n?`第 ${(reagentPage-1)*PAGE_SIZE+1}–${Math.min(reagentPage*PAGE_SIZE,n)} 条`:"0 条"} · ${reagentPage}/${pages} 页</span><div><button class="btn btn-small" data-act="page-prev" ${reagentPage<=1?"disabled":""}>上一页</button> <button class="btn btn-small" data-act="page-next" ${reagentPage>=pages?"disabled":""}>下一页</button></div>`;
}
function renderReagents(){
  return `${classNav()}${advanced.exactLocation!==undefined?`<div class="info-banner">位置筛选：${esc(advanced.exactLocation==="__missing__"?"待填写":advanced.exactLocation)} <button class="btn btn-small" data-act="reset-filters">清除</button></div>`:""}<div class="toolbar">
    <div class="toolbar-start">
      <input class="search-input" id="reagent-search" value="${esc(search)}"
        aria-label="全文搜索试剂" placeholder="全文搜索：品名 / CAS / 品牌 / 位置 / 分类…">
      <select class="filter-select" id="category-filter" aria-label="按公安管制类别筛选"><option value="">全部公安管制类别</option>
        ${categories.map(c=>`<option value="${esc(c)}"${catFilter===c?" selected":""}>${esc(c)}</option>`).join("")}</select>
    </div>
    <div class="toolbar-actions">
      <button class="btn btn-primary" data-act="new">＋ 新增试剂</button>
      ${isAdmin()?`<button class="btn btn-soft" data-act="import">↥　导入 Excel / CSV</button>`:""}
      <button class="btn" data-act="export">↧　导出筛选结果</button>
    </div>
  </div>
  <details class="advanced-box" id="advanced-search-panel" ${advancedOpen?"open":""}>
    <summary>⌕　高级检索 · 多条件组合 <span class="advanced-summary-hint">点击展开筛选</span></summary>
    <div class="advanced-grid">
      <label>一级分类<select id="advanced-class">${opts(classes(),advanced.reagent_class,"全部分类")}<option value="__unclassified__" ${advanced.reagent_class==="__unclassified__"?"selected":""}>待分类</option></select></label>
      <label>试剂组别<select id="advanced-group">${opts(groupsFor(advanced.reagent_class),advanced.reagent_group,"全部组别")}<option value="__unclassified__" ${advanced.reagent_group==="__unclassified__"?"selected":""}>待分组</option></select></label>
      <label>品牌<select id="advanced-brand">${opts([...new Set(records.map(r=>r.brand).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"zh-CN")),advanced.brand,"全部品牌")}</select></label>
      <label>规格 / 纯度<input id="advanced-purity" value="${esc(advanced.purity)}" placeholder="如：AR"></label>
      <label>品名包含<input id="advanced-name" value="${esc(advanced.name)}" placeholder="如：四氢呋喃"></label>
      <label>CAS 号包含<input id="advanced-cas" value="${esc(advanced.cas)}" placeholder="如：109-99"></label>
      <label>储存位置包含<input id="advanced-location" value="${esc(advanced.location)}" placeholder="如：第一层"></label>
      <label>包装规格包含<input id="advanced-spec" value="${esc(advanced.spec)}" placeholder="如：500 mL"></label>
      <label>危险特性<select id="advanced-hazard"><option value="">全部危险特性</option>
        ${hazardOptions.map(h=>`<option value="${esc(h)}" ${advanced.hazard===h?"selected":""}>${esc(h)}</option>`).join("")}</select></label>
      <label>库存状态<select id="advanced-stock">
        ${[["all","全部"],["positive","现有库存 > 0"],["zero","库存为 0"],["unknown","待盘点 / 未填写"]].map(([k,t])=>`<option value="${k}" ${advanced.stock===k?"selected":""}>${t}</option>`).join("")}
      </select></label>
      <label>排序<select id="advanced-sort">
        ${[["name","品名排序"],["cas","CAS 号排序"],["location","储存位置排序"],["quantity-desc","库存数量从多到少"],["quantity-asc","库存数量从少到多"],["recent","最近更新"]].map(([k,t])=>`<option value="${k}" ${advanced.sort===k?"selected":""}>${t}</option>`).join("")}
      </select></label>
      <button class="btn btn-soft advanced-clear" data-act="reset-filters">清空全部筛选</button>
    </div>
    <div class="mini muted">危险特性与公安管制类别是两个不同维度；所有分类由授权人员依据瓶签、SDS 和适用名录核定。</div>
  </details>
  <div class="card">
    <div class="card-head" style="padding:17px 18px;margin:0">
      <div><h2 style="margin:0">试剂库存清单</h2>
        <small id="reagent-count">当前 ${filteredRecords().length} 条 / 全部 ${records.length} 条</small></div>
      <span class="tag tag-neutral">成员申请 → 管理员审核 → 正式生效</span>
    </div>
    <div class="table-wrap"><table><thead><tr>
      <th>品名</th><th>CAS号</th><th>分类 / 组别</th><th>规格 / 纯度</th><th>包装规格</th><th>品牌</th><th>现存数量</th>
      <th>储存位置</th><th>公安管制类别</th><th>危险特性</th><th>操作</th>
    </tr></thead><tbody id="reagents-body">${recordRows()}</tbody></table></div><div id="v3-pager" class="v3-pager">${pagerHTML()}</div>
  </div>`;
}
function requestTitle(r){
  if(r.action==="create")return r.payload?.name||"未命名试剂";
  const ref=records.find(x=>x.id===r.reagent_id);
  return ref?.name||r.payload?.name||`记录 ${String(r.reagent_id).slice(0,8)}`;
}
function renderReview(){
  const pending=requests.filter(r=>r.status==="pending");
  const history=requests.filter(r=>r.status!=="pending");
  const rows=(items,withBtns)=>items.map(r=>`<tr>
    <td><div class="cell-title">${esc(requestTitle(r))}</div><div class="cell-sub">${esc(actions[r.action])}</div></td>
    <td>${esc(userLabel(r.submitted_by))}</td>
    <td>${esc(fmtDate(r.submitted_at))}</td>
    <td>${statusBadge(r.status)}</td>
    <td class="action-cell"><button class="btn btn-small" data-act="request-details" data-id="${r.id}">查看</button>
      ${withBtns&&isAdmin()?`<button class="btn btn-small btn-primary" data-act="review" data-decision="approve" data-id="${r.id}">通过</button>
        <button class="btn btn-small btn-danger" data-act="review" data-decision="reject" data-id="${r.id}">驳回</button>`:""}</td>
  </tr>`).join("");
  const table=(items,withBtns)=>!items.length?emptyState("目前没有此类申请"):
    `<div class="table-wrap"><table><thead><tr><th>品名 / 操作</th><th>提交人</th><th>时间</th><th>状态</th><th>操作</th></tr></thead>
    <tbody>${rows(items,withBtns)}</tbody></table></div>`;
  return `<div class="info-banner">
    ${isAdmin()?"管理员通过后才会更新正式库存。若申请基于旧版本数据，系统会阻止误覆盖。":
      "你提交的新增、修改和归档申请会保留记录；只有管理员审核通过，才会写入正式台账。"}
  </div>
  <div class="card" style="margin-bottom:18px">
    <div class="card-head" style="padding:19px 20px;margin:0"><h2>待审核 · ${pending.length} 条</h2></div>
    ${table(pending,true)}
  </div>
  <div class="card">
    <div class="card-head" style="padding:19px 20px;margin:0"><h2>已处理申请 · ${history.length} 条</h2></div>
    ${table(history,false)}
  </div>`;
}
function renderMembers(){
  if(!isAdmin())return emptyState("没有管理员权限");
  const memberContent=members.map(m=>`<div class="member-row" data-member="${m.id}">
    <div><b class="member-display-name">${esc(m.display_name?.trim()||"未设置显示名称")}</b>
      <div class="cell-sub">${esc(m.email)} · ${esc(m.id.slice(0,8))}</div></div>
    <select class="role-select" aria-label="成员角色">
      <option value="member" ${m.role==="member"?"selected":""}>普通成员</option>
      <option value="admin" ${m.role==="admin"?"selected":""}>管理员</option>
    </select>
    <label style="flex-direction:row;align-items:center;gap:7px;font-size:11px;font-weight:500">
      <input type="checkbox" class="active-toggle" ${m.active?"checked":""}> 允许访问</label>
    <button class="btn btn-small" data-act="save-member" data-id="${m.id}">保存权限</button>
  </div>`).join("");
  const inviteContent=invites.map(i=>`<tr><td>${esc(i.email)}</td><td>${i.role==="admin"?"管理员":"成员"}</td>
    <td>${members.some(m=>m.email===i.email)?"已加入":"等待注册并验证邮箱"}</td></tr>`).join("");
  return `<div class="info-banner">仅在白名单中的邮箱完成验证后，才可以访问试剂数据。
    管理员可控制成员是否启用、是否具有审核权限。未加入成员名单的人无法查看试剂记录。</div>
    <section class="card card-pad" style="margin-bottom:18px">
      <div class="card-head"><h2>添加受邀成员</h2></div>
      <form id="invite-form" style="display:flex;gap:10px;align-items:end;flex-wrap:wrap">
        <label style="min-width:230px;flex:1">成员邮箱
          <input name="email" type="email" placeholder="member@university.edu" required></label>
        <label style="min-width:130px">授权角色<select name="role">
          <option value="member">实验室成员</option><option value="admin">管理员</option></select></label>
        <button type="submit" class="btn btn-primary">加入白名单</button>
      </form>
      <p class="mini muted" style="margin:13px 0 0">
        此操作授权邮箱，不会自动发送邀请邮件。管理员需把网站网址告知成员，请其使用相同邮箱注册并验证。</p>
    </section>
    <section class="card card-pad" style="margin-bottom:18px">
      <div class="card-head"><h2>已注册成员 · ${members.length}</h2></div>
      <div class="member-list">${memberContent||emptyState("暂无注册成员")}</div>
    </section>
    <section class="card">
      <div class="card-head" style="padding:19px 20px;margin:0"><h2>授权邮箱 · ${invites.length}</h2></div>
      <div class="table-wrap"><table><thead><tr><th>邮箱</th><th>预设角色</th><th>状态</th></tr></thead>
      <tbody>${inviteContent||`<tr><td colspan="3">${emptyState("还未添加邮箱")}</td></tr>`}</tbody></table></div>
    </section>`;
}
function renderAudit(){
  if(!isAdmin())return emptyState("没有管理员权限");
  const labels={
    request_submitted:"提交修改申请",approved_create:"审核通过：新增",
    approved_update:"审核通过：修改",approved_archive:"审核通过：归档",
    rejected_request:"驳回申请",initial_import:"导入初始台账",
    allow_email:"授权成员邮箱",member_access_changed:"变更成员权限"
  };
  return `<div class="info-banner">这里保留最近 200 条关键操作记录，包括申请、审核、批量导入与权限变更。
  数据库存储完整日志；如有长期保留要求，请定期按机构规定做备份和归档。</div>
  <div class="card"><div class="table-wrap"><table><thead><tr>
    <th>时间</th><th>操作</th><th>操作人</th><th>对象</th><th>备注</th></tr></thead>
    <tbody>${audits.map(a=>`<tr>
      <td>${esc(fmtDate(a.created_at))}</td>
      <td>${esc(labels[a.event_type]||a.event_type)}</td>
      <td>${esc(userLabel(a.actor_id))}</td>
      <td>${esc(a.entity_type)} <small>${esc(abbr(a.entity_id||"",16))}</small></td>
      <td><small>${esc(a.after_value?.name || a.after_value?.reason || a.after_value?.note || "—")}</small></td>
    </tr>`).join("")||`<tr><td colspan="5">${emptyState("暂无操作记录")}</td></tr>`}</tbody>
  </table></div></div>`;
}
function switchView(target){
  if(!["dashboard","reagents","review","members","audit"].includes(target))return;
  if(["members","audit"].includes(target)&&!isAdmin())return;
  view=target;
  renderApp();
}
function openModal(title,body,foot=""){
  $("#modal-root").innerHTML=`<div class="modal-overlay" id="modal-overlay">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-header"><h2 id="modal-title">${esc(title)}</h2>
        <button class="close" type="button" data-act="close-modal" aria-label="关闭">×</button></div>
      ${body}${foot}
    </div></div>`;
}
function closeModal(){modalState=null;$("#modal-root").innerHTML="";}
function formField(name,title,value="",required=false,wide=false,type="text"){
  return `<label ${wide?'class="field-span"':""}>${title}
    <input name="${name}" type="${type}" value="${esc(value)}" ${required?"required":""}></label>`;
}
function openProfile(){
  modalState={type:"profile"};
  openModal("修改我的显示名称",`<form id="profile-form" class="form-stack" style="display:grid;gap:15px">
    <div class="info-banner">显示名称用于管理员审核、操作记录和成员列表，便于分辨谁提交了申请。
      邮箱仍是登录账号，不会改变权限。</div>
    <label>当前登录邮箱<input value="${esc(user?.email||"")}" disabled aria-label="登录邮箱不可修改"></label>
    <label>我的显示名称（2–30字）<input name="display_name" maxlength="30" minlength="2" required
      value="${esc(member?.display_name||"")}" placeholder="例如：张三 / 李老师 / 实验室安全员"></label>
    <div class="modal-footer"><button type="button" class="btn" data-act="close-modal">取消</button>
      <button type="submit" class="btn btn-primary">保存名称</button></div>
  </form>`);
}
function newRequest(action,record=null) {
  const original=record??{};
  modalState={type:"edit",action,reagent_id:record?.id??null};
  const body=`<form id="reagent-form">
    <div class="form-grid">
      ${formField("name","试剂品名 *",original.name,true,true)}
      ${formField("cas","CAS号",original.cas)}
      <label>一级分类<input name="reagent_class" list="v3-class-list" value="${esc(original.reagent_class||"")}" maxlength="150" placeholder="选择或填写分类"></label>
      <datalist id="v3-class-list">${classes().map(c=>`<option value="${esc(c)}"></option>`).join("")}</datalist>
      <label>二级试剂组别<input name="reagent_group" list="v3-group-list" value="${esc(original.reagent_group||"")}" maxlength="150" placeholder="选择或填写组别"></label>
      <datalist id="v3-group-list">${groupsFor(original.reagent_class).map(c=>`<option value="${esc(c)}"></option>`).join("")}</datalist>
      ${formField("purity","规格 / 纯度",original.purity)}
      ${formField("brand","品牌",original.brand)}
      ${formField("spec","包装规格",original.spec)}
      ${formField("quantity","实际库存数量",original.quantity??"")}
      ${formField("unit","计量单位（瓶 / g / mL 等）",original.unit)}
      ${formField("storage_location","储存位置",original.storage_location)}
      <label class="field-span">公安管制类别（由管理员核定）<select name="control_category">
        ${categories.map(c=>`<option value="${esc(c)}" ${original.control_category===c?"selected":""}>${esc(c)}</option>`).join("")}
      </select></label>
      <fieldset class="field-span hazard-fieldset"><legend>危险特性（可多选，依据 SDS / 标签填写）</legend>
        <div class="hazard-checkboxes">${hazardOptions.map(h=>`<label class="hazard-option"><input type="checkbox"
          name="hazard_tags" value="${esc(h)}" ${hazardList(original).includes(h)?"checked":""}>
          <span>${esc(h)}</span></label>`).join("")}</div>
        <p class="mini muted">暂不确定请选择“待核定”；选择其他特性时会自动取消“待核定”。</p>
      </fieldset>
      <label class="field-span">备注<textarea name="remarks" rows="3">${esc(original.remarks)}</textarea></label>
      <label class="field-span">本次修改原因<textarea name="reason" rows="2" required
        placeholder="例如：现场盘点修正库存、更新柜号">${action==="create"?"新试剂登记":""}</textarea></label>
    </div>
    <div class="note" style="margin-top:14px">
      请分清“包装规格”和“实际库存数量”。管理类别应经实物、SDS 和名录复核后填写。
      危险特性仅用于内部检索与风险提示，不代替正式 GHS 分类或监管认定。
      保存仅提交申请，审核通过前不会改动正式台账。
    </div>
    <div class="modal-footer"><button type="button" class="btn" data-act="close-modal">取消</button>
      <button type="submit" class="btn btn-primary">提交管理员审核</button></div>
  </form>`;
  openModal(action==="create"?"新增试剂登记申请":"修改试剂信息",body);
}
function archiveRequest(record){
  modalState={type:"archive",reagent_id:record.id};
  openModal("申请归档试剂",`<div class="note">
    将提交归档“${esc(record.name)}”的申请。审核通过后从有效台账中隐藏，但历史和操作日志仍会保留。
    </div><form id="archive-form" style="margin-top:20px">
      <label>归档原因<textarea name="reason" required placeholder="例如：试剂已耗尽、库存报废、重复记录清理"></textarea></label>
      <div class="modal-footer"><button type="button" class="btn" data-act="close-modal">取消</button>
        <button type="submit" class="btn btn-danger">确认提交归档申请</button></div></form>`);
}
function previewRequest(id) {
  const r=requests.find(x=>x.id===id);
  if(!r)return;
  const fields={
    name:"品名",cas:"CAS号",reagent_class:"一级分类",reagent_group:"试剂组别",purity:"规格 / 纯度",brand:"品牌",spec:"包装规格",quantity:"实际库存",unit:"单位",
    storage_location:"储存位置",control_category:"公安管制类别",
    hazard_tags:"危险特性",remarks:"备注"
  };
  const old=records.find(x=>x.id===r.reagent_id);
  const data=r.action==="update"?{...(old||{}),...(r.payload||{})}:(r.payload||{});
  let body="";
  if(r.action==="archive")body=`<p>申请归档：<b>${esc(requestTitle(r))}</b></p>`;
  else body=`<div class="diff-grid">${Object.entries(fields).map(([key,label])=>
    `<div class="diff-field"><b>${label}</b>${esc(Array.isArray(data[key])?data[key].join("、"):(data[key]??"—"))}
      ${old && String(old[key]??"")!==String(data[key]??"") ?
        `<div class="mini muted" style="margin-top:5px">原值：${esc(Array.isArray(old[key])?old[key].join("、"):(old[key]??"—"))}</div>` : ""}
      </div>`).join("")}</div>`;
  openModal("申请详情",`<div class="info-box">
    <strong>${esc(actions[r.action])} · ${esc(requestTitle(r))}</strong><br>
    申请人：${esc(userLabel(r.submitted_by))}<br>提交时间：${esc(fmtDate(r.submitted_at))}<br>
    当前状态：${esc(statuses[r.status])}<br>申请理由：${esc(r.reason||"未说明")}<br>
    ${r.review_note ? `审核意见：${esc(r.review_note)}` : ""}
    </div><div class="review-preview">${body}</div>
    <div class="modal-footer"><button class="btn" data-act="close-modal">关闭</button></div>`);
}
async function readXlsx(file){
 if(file.size>20*1024*1024)throw Error('本地预览仅支持 20 MB 以内的普通 XLSX 文件。');
 const buf=await file.arrayBuffer(),v=new DataView(buf),utf=new TextDecoder('utf-8');
 let end=-1;for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-65557);i--)if(v.getUint32(i,true)===0x06054b50){end=i;break;}
 if(end<0)throw Error('文件不是有效的 XLSX 压缩包。');
 let ptr=v.getUint32(end+16,true),entries=new Map(),num=v.getUint16(end+10,true),expanded=0;
 for(let i=0;i<num;i++){
  if(v.getUint32(ptr,true)!==0x02014b50)throw Error('无法识别工作簿目录。');
  const method=v.getUint16(ptr+10,true),size=v.getUint32(ptr+20,true),uncompressed=v.getUint32(ptr+24,true),n=v.getUint16(ptr+28,true),x=v.getUint16(ptr+30,true),c=v.getUint16(ptr+32,true),off=v.getUint32(ptr+42,true);
  const path=utf.decode(new Uint8Array(buf,ptr+46,n));
  entries.set(path,{method,size,uncompressed,off});ptr+=46+n+x+c;
 }
 const parser=new DOMParser(),els=(doc,n)=>Array.from(doc.getElementsByTagNameNS('*',n));
 async function xml(path,optional=false){
  const e=entries.get(path);if(!e){if(optional)return null;throw Error('缺少工作簿组成文件：'+path);}
  expanded+=e.uncompressed;if(expanded>60*1024*1024)throw Error('工作簿解压内容过大。');
  if(v.getUint32(e.off,true)!==0x04034b50)throw Error('工作簿压缩数据异常。');
  const start=e.off+30+v.getUint16(e.off+26,true)+v.getUint16(e.off+28,true);
  let bytes=new Uint8Array(buf,start,e.size);
  if(e.method===8){
   if(typeof DecompressionStream==='undefined')throw Error('请使用近期版本的 Edge 或 Chrome 打开此预览。');
   bytes=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }else if(e.method!==0)throw Error('工作簿压缩方式不受支持。');
  if(bytes.byteLength!==e.uncompressed)throw Error('工作簿解压长度异常。');
  const d=parser.parseFromString(utf.decode(bytes),'application/xml');
  if(d.getElementsByTagName('parsererror').length)throw Error('工作簿 XML 格式错误。');
  return d;
 }
 const wb=await xml('xl/workbook.xml'),rels=await xml('xl/_rels/workbook.xml.rels'),ss=await xml('xl/sharedStrings.xml',true);
 const strings=ss?els(ss,'si').map(si=>els(si,'t').map(t=>t.textContent).join('')):[];
 const paths=new Map(els(rels,'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
 function normalize(p){const parts=[];for(const x of p.split('/')){if(x==='..')parts.pop();else if(x&&x!=='.')parts.push(x);}return parts.join('/');}
 function col(ref){let n=0;for(const c of (ref.match(/^[A-Z]+/i)||['A'])[0].toUpperCase())n=n*26+c.charCodeAt(0)-64;return n-1;}
 const headers={'试剂分类':'category','试剂名称':'name','CAS 号':'cas','规格／纯度':'purity','包装规格':'pack','当前库存':'quantity','品牌':'brand','存放位置':'location','试剂组别':'group'};
 const normalizeHeader=s=>String(s??'').trim().replace(/\s+/g,'').replace(/／/g,'/');
 const headerMap=new Map(Object.entries(headers).map(([k,v])=>[normalizeHeader(k),v]));
 let result=[],sheets=0,skipped=[];
 for(const sh of els(wb,'sheet')){
  const rid=sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sh.getAttribute('r:id');
  const target=paths.get(rid);if(!target)continue;
  const d=await xml(normalize(target.startsWith('/')?target:'xl/'+target));
  const raw=els(d,'row').map(r=>{
   let vals=[];
   for(const c of els(r,'c')){
    const i=col(c.getAttribute('r')||'A1'),t=c.getAttribute('t'),node=els(c,'v')[0];
    let val=node?.textContent??'';
    if(t==='s')val=strings[Number(val)]??'';
    if(t==='inlineStr')val=els(c,'t').map(x=>x.textContent).join('');
    vals[i]=val;
   }return vals;
  });
  const hi=raw.findIndex(r=>r.some(v=>normalizeHeader(v)==='试剂名称')&&r.some(v=>normalizeHeader(v)==='试剂分类'));
  if(hi<0){skipped.push(sh.getAttribute('name'));continue;}
  const map=raw[hi].map(v=>headerMap.get(normalizeHeader(v)));
  if(!Object.values(headers).every(v=>map.includes(v)))throw Error('工作表 '+sh.getAttribute('name')+' 缺少必要表头。');
  sheets++;
  for(let i=hi+1;i<raw.length;i++){
   const obj={};
   map.forEach((k,j)=>{if(k)obj[k]=clean(raw[i][j]);});
   if(!obj.name)continue;
   const qty=obj.quantity;obj.quantity=qty===''?null:Number(qty);
   if(obj.quantity!==null&&(!Number.isFinite(obj.quantity)||obj.quantity<0))throw Error('库存数量格式异常，请检查 '+sh.getAttribute('name')+' 工作表。');
   result.push(obj);
  }
 }
 if(!result.length)throw Error('没有找到符合本次 Excel 表头的试剂记录。');
 return {result,sheets,skipped};
}


const clean=v=>String(v??"").trim();
function mapImportRow(o,i){
  const r={name:clean(o.name),cas:clean(o.cas),spec:clean(o.spec),purity:clean(o.purity),brand:clean(o.brand),
    reagent_class:clean(o.reagent_class),reagent_group:clean(o.reagent_group),quantity:clean(o.quantity),
    unit:clean(o.unit),storage_location:clean(o.storage_location),control_category:clean(o.control_category)||"待核定",
    hazard_tags:Array.isArray(o.hazard_tags)?o.hazard_tags:clean(o.hazard_tags).split(/[、,，;；|]/).map(clean).filter(Boolean),
    remarks:clean(o.remarks)};
  if(!r.name||r.name.length>200)throw Error(`第 ${i+1} 条：品名缺失或超过200字`);
  if(r.cas==="/"){r.cas="";r.remarks=[r.remarks,"原表 CAS 栏为“/”，待核对"].filter(Boolean).join("；");}
  if(r.cas&&!/^\d{2,7}-\d{2}-\d$/.test(r.cas))throw Error(`第 ${i+1} 条：CAS号格式不正确，请核对原文件`);
  if(r.quantity!==""&&(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(r.quantity)||Number(r.quantity)>99999999999))throw Error(`第 ${i+1} 条：库存数量不是有效非负数字`);
  if(!categories.includes(r.control_category))throw Error(`第 ${i+1} 条：公安管制类别无效`);
  if(!r.hazard_tags.length)r.hazard_tags=["待核定"];
  r.hazard_tags=[...new Set(r.hazard_tags)];
  if(r.hazard_tags.length>8||r.hazard_tags.some(h=>!hazardOptions.includes(h))||(r.hazard_tags.includes("待核定")&&r.hazard_tags.length>1))throw Error(`第 ${i+1} 条：危险特性无效`);
  for(const [k,n] of Object.entries({spec:150,purity:150,brand:150,reagent_class:150,reagent_group:150,unit:30,storage_location:250,remarks:1500}))if(r[k].length>n)throw Error(`第 ${i+1} 条：字段内容过长`);
  return r;
}
async function readImport(file){
  if(file.size>20*1024*1024)throw Error("仅支持20MB以内的文件");
  let raw=[];
  if(/\.xlsx$/i.test(file.name)){
    const {result}=await readXlsx(file);
    raw=result.map(r=>({name:r.name,cas:r.cas,spec:r.pack,purity:r.purity,brand:r.brand,
      reagent_class:r.category,reagent_group:r.group,quantity:r.quantity,storage_location:r.location,
      unit:"",control_category:"待核定",hazard_tags:["待核定"],remarks:""}));
  }else if(/\.csv$/i.test(file.name)){
    const input=parseCSV(await file.text());if(input.length<2)throw Error("CSV 没有有效数据");
    const normalize=s=>clean(s).replace(/\s+/g,"").replace(/／/g,"/");
    const header=input[0].map(normalize);
    const aliases={name:["品名","试剂名称"],cas:["CAS号"],spec:["规格数量","包装规格"],
      quantity:["库存数量","当前库存","现存数量"],unit:["单位"],storage_location:["储存位置","存放位置"],
      control_category:["管制类别","公安管制类别"],hazard_tags:["危险特性"],remarks:["备注"],
      reagent_class:["试剂分类","一级分类"],reagent_group:["试剂组别"],purity:["规格/纯度"],brand:["品牌"]};
    const indices=Object.fromEntries(Object.entries(aliases).map(([k,v])=>[k,header.findIndex(x=>v.includes(x))]));
    if(["name","cas","spec","quantity","storage_location"].some(k=>indices[k]<0))throw Error("CSV 必须包含品名、CAS号、包装规格、库存数量、储存位置");
    raw=input.slice(1).map(row=>Object.fromEntries(Object.entries(indices).map(([k,i])=>[k,i<0?"":row[i]])));
  }else throw Error("请选择 .xlsx 或 UTF-8 .csv 文件");
  if(!raw.length||raw.length>1000)throw Error("一次只能导入1至1000条");
  return raw.map(mapImportRow);
}
function importSummary(mapped){
  const key=r=>[r.name,r.cas,r.spec,r.purity,r.brand,r.storage_location].map(v=>clean(v).toLowerCase()).join("\u001f");
  const weak=r=>[r.name,r.cas,r.spec,r.storage_location].map(v=>clean(v).toLowerCase()).join("\u001f");
  const existing=new Set(records.map(weak)),seen=new Set();let dup=0,overlap=0;
  for(const r of mapped){let k=key(r);if(seen.has(k))dup++;seen.add(k);if(existing.has(weak(r)))overlap++;}
  return {dup,overlap,unknown:mapped.filter(r=>r.quantity==="").length,casMissing:mapped.filter(r=>!r.cas).length};
}

function openImport(){
  if(!isAdmin())return;
  modalState={type:"import"};
  openModal("导入 Excel / CSV 台账",`<form id="import-form">
    <div class="info-banner">支持原库存汇总表的8个工作表及旧版CSV。Excel 在浏览器本机解析；确认后仅向原 Supabase 数据库提交数据。不需要上传真实文件到 GitHub。</div>
    <label>选择文件<input id="csv-file" name="csv" type="file" accept=".xlsx,.csv" required></label>
    <p class="mini muted">每次最多1000条。缺失库存保留为空，未提供管制类别或危险特性时为“待核定”。Excel 没有计量单位列，不擅自填为“瓶”。导入是新增，不覆盖、不自动去重。</p>
    <div id="import-summary" class="note" style="margin-top:12px">选择文件后点击核对；确认前不会写入数据库。</div>
    <div class="modal-footer"><button type="button" class="btn" data-act="close-modal">取消</button>
      <button class="btn btn-primary" type="submit">核对并确认导入</button></div>
  </form>`);
}
function parseCSV(text){
  const rows=[];let row=[],value="",quoted=false;
  const input=text.replace(/^\uFEFF/,"");
  for(let i=0;i<input.length;i++){
    const c=input[i];
    if(c==='"'){
      if(quoted && input[i+1]==='"'){value+='"';i++;}
      else quoted=!quoted;
    } else if(c==="," && !quoted){
      row.push(value);value="";
    } else if((c==="\r" || c==="\n") && !quoted){
      if(c==="\r" && input[i+1]==="\n")i++;
      row.push(value);value="";
      if(row.some(cell=>String(cell).trim()!==""))rows.push(row);
      row=[];
    } else value+=c;
  }
  if(quoted)throw new Error("CSV 引号未闭合");
  row.push(value);
  if(row.some(cell=>String(cell).trim()!==""))rows.push(row);
  return rows;
}
function csvQuote(value){
  const raw=String(value??"");
  const s=/^[=+\-@\t\r]/.test(raw)?"\'"+raw:raw;
  return /[",\n\r]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;
}
function downloadCSV(){
  const cols=[
    ["品名","name"],["CAS号","cas"],["规格数量","spec"],
    ["库存数量","quantity"],["单位","unit"],["储存位置","storage_location"],
    ["管制类别","control_category"],["备注","remarks"],
    ["危险特性","hazard_tags"],["试剂分类","reagent_class"],["试剂组别","reagent_group"],["规格／纯度","purity"],["品牌","brand"]
  ];
  const lines=[cols.map(x=>csvQuote(x[0])).join(",")];
  filteredRecords().forEach(r=>lines.push(cols.map(x=>csvQuote(x[1]==="hazard_tags"?hazardText(r):r[x[1]])).join(",")));
  const blob=new Blob(["\ufeff"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob);const a=document.createElement("a");
  a.href=url;a.download="试剂电子台账_"+new Date().toISOString().slice(0,10)+".csv";
  a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
async function run(fn){
  if(busy)return;
  busy=true;
  try { await fn(); }
  catch(error){showToast(formErrorMessage(error),true);}
  finally {busy=false;}
}
async function refresh(){
  await fetchAll();
  renderApp();
}
document.addEventListener("submit",async(event)=>{
  const form=event.target;
  if(!["login-form","signup-form","reagent-form","archive-form",
    "invite-form","import-form","profile-form"].includes(form.id))return;
  event.preventDefault();
  await run(async()=>{
    const data=Object.fromEntries(new FormData(form).entries());
    if(form.id==="login-form"){
      checkError(await sb.auth.signInWithPassword({email:data.email.trim(),password:data.password}));
      showToast("登录成功");
      await resolveSession();
    }
    if(form.id==="signup-form"){
      if(data.password.length<8)throw new Error("密码至少8个字符");
      checkError(await sb.auth.signUp({
        email:data.email.trim(),password:data.password,
        options:{emailRedirectTo:location.origin+location.pathname,
          data:{full_name:String(data.display_name||"").trim()}}
      }));
      closeModal();
      showToast("注册已提交：请检查邮箱并完成验证，再登录");
    }
    if(form.id==="profile-form"){
      const name=checkError(await sb.rpc("set_my_display_name",{
        p_display_name:String(data.display_name||"").trim()
      }));
      if(member)member.display_name=name;
      closeModal();await resolveSession();showToast("显示名称已更新");
    }
    if(form.id==="reagent-form"){
      const action=modalState.action;
      const payload={
        name:data.name,cas:data.cas,spec:data.spec,quantity:data.quantity,
        reagent_class:data.reagent_class,reagent_group:data.reagent_group,purity:data.purity,brand:data.brand,
        unit:data.unit,storage_location:data.storage_location,
        control_category:data.control_category,
        hazard_tags:new FormData(form).getAll("hazard_tags"),remarks:data.remarks
      };
      checkError(await sb.rpc("submit_request",{
        p_action:action,p_reagent_id:modalState.reagent_id,
        p_payload:payload,p_reason:data.reason
      }));
      closeModal();await refresh();
      showToast("申请已提交，待管理员审核");
    }
    if(form.id==="archive-form"){
      checkError(await sb.rpc("submit_request",{
        p_action:"archive",p_reagent_id:modalState.reagent_id,
        p_payload:{},p_reason:data.reason
      }));
      closeModal();await refresh();showToast("归档申请已提交");
    }
    if(form.id==="invite-form"){
      checkError(await sb.rpc("invite_member",{
        p_email:data.email.trim(),p_role:data.role
      }));
      await refresh();
      showToast("邮箱已授权，请通知成员使用该邮箱注册并验证");
    }
    if(form.id==="import-form"){
      const file=$("#csv-file")?.files?.[0];
      if(!file)throw new Error("请选择 Excel / CSV 文件");
      const mapped=await readImport(file);
      const s=importSummary(mapped);
      const info=`拟新增 ${mapped.length} 条；数量待盘点 ${s.unknown} 条；CAS待填写 ${s.casMissing} 条；文件内可能重复 ${s.dup} 条；与当前库存名称/CAS/包装/位置可能重复 ${s.overlap} 条。`;
      if($("#import-summary"))$("#import-summary").textContent=info;
      if(!window.confirm(info+"\n原记录不会被覆盖。请确认未重复导入，确定写入数据库？"))return;
      const count=checkError(await sb.rpc("import_reagents",{p_rows:mapped}));
      closeModal();await refresh();showToast(`成功导入 ${count} 条记录`);
    }
  });
});
document.addEventListener("click",async(event)=>{
  const target=event.target.closest("[data-act]");
  if(!target)return;
  const act=target.dataset.act;
  if(act==="retry-boot"){await start();return;}
  if(act==="profile"){openProfile();return;}
  if(act==="class-browse"){
    search="";catFilter="";advanced=blankFilters();advanced.reagent_class=target.dataset.class||"";advancedOpen=true;reagentPage=1;switchView("reagents");return;
  }
  if(act==="location-browse"){
    search="";catFilter="";advanced=blankFilters();advanced.exactLocation=target.dataset.location;advanced.location=target.dataset.location==="__missing__"?"":target.dataset.location;advancedOpen=true;reagentPage=1;switchView("reagents");return;
  }
  if(act==="page-prev"||act==="page-next"){
    reagentPage+=act==="page-next"?1:-1;renderReagentRows();return;
  }
  if(act==="reset-filters"){
    reagentPage=1;
    search="";catFilter="";advanced=blankFilters();
    advancedOpen=true;renderApp();return;
  }
  if(act==="close-modal"){closeModal();return;}
  if(act==="tab"){switchView(target.dataset.tab);return;}
  if(act==="register"){
    openModal("受邀成员注册",`<p class="muted mini">请确保管理员已将你的邮箱加入白名单，并按邮件链接验证。</p>
      <form id="signup-form" class="form-stack" style="display:grid;gap:14px">
        <label>已获授权的邮箱<input type="email" name="email" required placeholder="member@university.edu"></label>
        <label>显示名称（可登录后修改）<input name="display_name" minlength="2" maxlength="30" placeholder="例如：张三"></label>
        <label>设置密码（至少8位）<input type="password" name="password" required minlength="8"></label>
        <div class="modal-footer"><button type="button" class="btn" data-act="close-modal">取消</button>
          <button type="submit" class="btn btn-primary">注册并发送验证邮件</button></div>
      </form>`);
    return;
  }
  if(act==="request-details"){previewRequest(target.dataset.id);return;}
  if(act==="new"){newRequest("create");return;}
  if(act==="edit"){
    const r=records.find(x=>x.id===target.dataset.id);
    if(r)newRequest("update",r);
    return;
  }
  if(act==="archive"){
    const r=records.find(x=>x.id===target.dataset.id);
    if(r)archiveRequest(r);
    return;
  }
  if(act==="import"){openImport();return;}
  if(act==="export"){downloadCSV();return;}
  if(act==="logout"){await run(async()=>{checkError(await sb.auth.signOut());await resolveSession();});return;}
  if(act==="refresh"||act==="refresh-access"){
    await run(async()=>{if(act==="refresh-access")await resolveSession();else await refresh();
      showToast("数据已更新");});return;
  }
  if(act==="save-member"){
    const row=target.closest("[data-member]");
    if(!row)return;
    const role=row.querySelector(".role-select")?.value;
    const active=row.querySelector(".active-toggle")?.checked;
    if(!window.confirm("确定保存此成员的权限变更吗？"))return;
    await run(async()=>{
      checkError(await sb.rpc("manage_member",{
        p_user_id:target.dataset.id,p_role:role,p_active:active
      }));
      await resolveSession();showToast("成员权限已更新");
    });
    return;
  }
  if(act==="review"){
    if(!isAdmin())return;
    const approve=target.dataset.decision==="approve";
    const id=target.dataset.id;
    const item=requests.find(r=>r.id===id);
    if(!item)return;
    const explanation=window.prompt(
      `审核：${actions[item.action]} · ${requestTitle(item)}\n${approve?"填写审核备注（可留空）":"请填写驳回原因"}`,"");
    if(explanation===null)return;
    if(!approve && !explanation.trim()){showToast("驳回时必须填写原因",true);return;}
    if(!window.confirm(approve?"确定通过并写入正式台账？":"确认驳回申请？"))return;
    await run(async()=>{
      checkError(await sb.rpc("review_request",{
        p_request_id:id,p_approve:approve,p_review_note:explanation.trim()
      }));
      await refresh();showToast(approve?"审核通过，台账已更新":"已驳回申请");
    });
  }
});
document.addEventListener("input",event=>{
  const id=event.target.id;
  if(id==="reagent-search")search=event.target.value;
  else if({"advanced-name":"name","advanced-cas":"cas",
      "advanced-location":"location","advanced-spec":"spec","advanced-purity":"purity"}[id]){
    const key={"advanced-name":"name","advanced-cas":"cas",
      "advanced-location":"location","advanced-spec":"spec","advanced-purity":"purity"}[id];
    advanced[key]=event.target.value;
    if(key==="location")delete advanced.exactLocation;
  } else return;
  reagentPage=1;renderReagentRows();
});
document.addEventListener("change",event=>{
  const id=event.target.id;
  if(id==="category-filter")catFilter=event.target.value;
  else if(id==="advanced-class"){advanced.reagent_class=event.target.value;advanced.reagent_group="";reagentPage=1;renderApp();return;}
  else if(id==="advanced-group")advanced.reagent_group=event.target.value;
  else if(id==="advanced-brand")advanced.brand=event.target.value;
  else if(event.target.name==="reagent_class"){
    const dl=$("#v3-group-list");if(dl)dl.innerHTML=groupsFor(event.target.value).map(c=>`<option value="${esc(c)}"></option>`).join("");return;
  }
  else if(id==="advanced-hazard")advanced.hazard=event.target.value;
  else if(id==="advanced-stock")advanced.stock=event.target.value;
  else if(id==="advanced-sort")advanced.sort=event.target.value;
  else if(event.target.name==="hazard_tags"){
    const form=event.target.closest("form");
    if(!form)return;
    const opts=[...form.querySelectorAll('input[name="hazard_tags"]')];
    if(event.target.checked && event.target.value==="待核定"){
      opts.filter(el=>el.value!=="待核定").forEach(el=>el.checked=false);
    } else if(event.target.checked) {
      const unknown=opts.find(el=>el.value==="待核定");
      if(unknown)unknown.checked=false;
    }
    if(!opts.some(el=>el.checked)){
      const unknown=opts.find(el=>el.value==="待核定");
      if(unknown)unknown.checked=true;
    }
    return;
  } else return;
  reagentPage=1;renderReagentRows();
});
document.addEventListener("toggle",event=>{
  if(event.target.id==="advanced-search-panel")advancedOpen=event.target.open;
},true);
document.addEventListener("keydown",event=>{
  if(event.key==="Escape" && $("#modal-root").innerHTML) closeModal();
});
function renderReagentRows(){
  const body=$("#reagents-body");if(!body)return;
  body.innerHTML=recordRows();
  labelTableCells(body.closest("table"));
  const count=$("#reagent-count");
  if(count)count.textContent=`当前 ${filteredRecords().length} 条 / 全部 ${records.length} 条`;
  const pager=$("#v3-pager");if(pager)pager.innerHTML=pagerHTML();
}
start();
