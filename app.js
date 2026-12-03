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
  const p=members.find(m=>m.id===id);
  if(p) return p.display_name || p.email;
  return id===user?.id ? user?.email : id?.slice(0,8)+"…";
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
        <div class="brand-name">试剂云台账</div><div class="brand-sub">LAB LEDGER / V1</div>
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
        <div class="user-name">${esc(user.email)}</div>
        <div class="user-role">${esc(role)}</div>
        <button class="btn" data-act="logout">⇥　退出登录</button>
      </div>
    </aside>
    <main class="main">
      <header class="header">
        <div><span class="kicker">LABORATORY MANAGEMENT</span>
          <h1>${title}</h1><p class="header-subtitle">${sub}</p></div>
        <div class="header-actions"><span class="tag tag-success"><span class="pill-dot"></span>${esc(role)}</span>
          <button class="btn mobile-only" data-act="logout">退出</button><button class="btn" data-act="refresh">↻　刷新</button></div>
      </header>
      <div id="main-content">${renderView()}</div>
      <div class="footer-line">实验室试剂云台账 · 重要数据需核对实物瓶签、SDS及本单位的管理规定。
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
  const activity=requests.slice(0,7).map(r=>`<div class="timeline-item">
    <div class="timeline-dot">◌</div><div class="timeline-detail">
      <div class="timeline-title">${esc(actions[r.action])} · ${esc(requestTitle(r))}</div>
      <div class="timeline-meta">${esc(userLabel(r.submitted_by))} · ${esc(fmtDate(r.submitted_at))}
      · ${esc(statuses[r.status])}</div></div></div>`).join("");
  return `<section class="cards">${blocks}</section><section class="columns">
    <div class="card card-pad">
      <div class="card-head"><h2>管理类别分布</h2><span class="badge-inline">仅按已登记类别统计</span></div>
      ${counts.length?chart:emptyState("暂未导入试剂")}
      <div class="info-box">⚑ 类别为“待核定”的条目不能视为“非管制化学品”。
      试剂的最终类别应由管理员结合 CAS、浓度、实物标签、SDS 和最新适用名录确认。</div>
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
  const keyword=search.toLowerCase().trim();
  return records.filter(r=>
    (!catFilter || r.control_category===catFilter) &&
    (!keyword || [r.name,r.cas,r.spec,r.storage_location,r.remarks].join(" ").toLowerCase().includes(keyword))
  );
}
function recordRows(){
  const list=filteredRecords();
  if(!list.length)return `<tr><td colspan="7">${emptyState("没有符合条件的试剂记录")}</td></tr>`;
  return list.map(r=>`<tr>
    <td><div class="cell-title wrap">${esc(r.name)}</div></td>
    <td><span style="font-variant-numeric:tabular-nums">${esc(r.cas||"—")}</span></td>
    <td>${esc(r.spec||"—")}</td>
    <td>${esc(qValue(r))}</td>
    <td><div class="wrap ${!r.storage_location?"muted-value":""}">${esc(r.storage_location||"待填写")}</div></td>
    <td>${categoryBadge(r.control_category)}</td>
    <td class="action-cell"><button class="btn btn-small" data-act="edit" data-id="${r.id}">申请修改</button>
      <button class="btn btn-small btn-danger" data-act="archive" data-id="${r.id}">申请归档</button></td>
  </tr>`).join("");
}
function renderReagents(){
  return `<div class="toolbar">
    <div class="toolbar-start">
      <input class="search-input" id="reagent-search" value="${esc(search)}"
        placeholder="搜索品名 / CAS / 位置…">
      <select class="filter-select" id="category-filter"><option value="">全部类别</option>
        ${categories.map(c=>`<option value="${esc(c)}"${catFilter===c?" selected":""}>${esc(c)}</option>`).join("")}</select>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn btn-primary" data-act="new">＋ 新增试剂</button>
      ${isAdmin()?`<button class="btn btn-soft" data-act="import">↥　导入 CSV</button>`:""}
      <button class="btn" data-act="export">↧　导出当前列表</button>
    </div>
  </div>
  <div class="card">
    <div class="card-head" style="padding:17px 18px;margin:0">
      <div><h2 style="margin:0">试剂库存清单</h2>
        <small id="reagent-count">共 ${filteredRecords().length} 条记录</small></div>
      <span class="tag tag-neutral">成员申请 → 管理员审核 → 正式生效</span>
    </div>
    <div class="table-wrap"><table><thead><tr>
      <th>品名</th><th>CAS号</th><th>规格数量</th><th>现存数量</th>
      <th>储存位置</th><th>管制类别</th><th>操作</th>
    </tr></thead><tbody id="reagents-body">${recordRows()}</tbody></table></div>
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
    <div><b class="mini">${esc(m.email)}</b>
      <div class="cell-sub">${esc(m.display_name||"—")} · ${esc(m.id.slice(0,8))}</div></div>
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
function newRequest(action,record=null) {
  const original=record??{};
  modalState={type:"edit",action,reagent_id:record?.id??null};
  const body=`<form id="reagent-form">
    <div class="form-grid">
      ${formField("name","试剂品名 *",original.name,true,true)}
      ${formField("cas","CAS号",original.cas)}
      ${formField("spec","规格数量（包装信息）",original.spec)}
      ${formField("quantity","实际库存数量",original.quantity??"")}
      ${formField("unit","计量单位（瓶 / g / mL 等）",original.unit)}
      ${formField("storage_location","储存位置",original.storage_location)}
      <label class="field-span">管理类别<select name="control_category">
        ${categories.map(c=>`<option value="${esc(c)}" ${original.control_category===c?"selected":""}>${esc(c)}</option>`).join("")}
      </select></label>
      <label class="field-span">备注<textarea name="remarks" rows="3">${esc(original.remarks)}</textarea></label>
      <label class="field-span">本次修改原因<textarea name="reason" rows="2" required
        placeholder="例如：现场盘点修正库存、更新柜号">${action==="create"?"新试剂登记":""}</textarea></label>
    </div>
    <div class="note" style="margin-top:14px">
      请分清“包装规格”和“实际库存数量”。管理类别应经实物、SDS 和名录复核后填写。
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
    name:"品名",cas:"CAS号",spec:"规格数量",quantity:"实际库存",unit:"单位",
    storage_location:"储存位置",control_category:"管制类别",remarks:"备注"
  };
  const old=records.find(x=>x.id===r.reagent_id);
  const data=r.payload||{};
  let body="";
  if(r.action==="archive")body=`<p>申请归档：<b>${esc(requestTitle(r))}</b></p>`;
  else body=`<div class="diff-grid">${Object.entries(fields).map(([key,label])=>
    `<div class="diff-field"><b>${label}</b>${esc(data[key]??"—")}
      ${old && String(old[key]??"")!==String(data[key]??"") ?
        `<div class="mini muted" style="margin-top:5px">原值：${esc(old[key]??"—")}</div>` : ""}
      </div>`).join("")}</div>`;
  openModal("申请详情",`<div class="info-box">
    <strong>${esc(actions[r.action])} · ${esc(requestTitle(r))}</strong><br>
    申请人：${esc(userLabel(r.submitted_by))}<br>提交时间：${esc(fmtDate(r.submitted_at))}<br>
    当前状态：${esc(statuses[r.status])}<br>申请理由：${esc(r.reason||"未说明")}<br>
    ${r.review_note ? `审核意见：${esc(r.review_note)}` : ""}
    </div><div class="review-preview">${body}</div>
    <div class="modal-footer"><button class="btn" data-act="close-modal">关闭</button></div>`);
}
function openImport(){
  if(!isAdmin())return;
  modalState={type:"import"};
  openModal("导入 Excel 转换的 CSV 台账",`<form id="import-form">
    <div class="info-banner">仅管理员可执行首次导入。请先下载提供的私有 CSV，
      核对记录后从电脑本地选择文件。CSV 不需要上传到 GitHub。</div>
    <label>选择 CSV 文件<input id="csv-file" name="csv" type="file" accept=".csv,text/csv" required></label>
    <p class="mini muted" style="line-height:1.8">字段顺序：品名、CAS号、规格数量、库存数量、单位、储存位置、管制类别、备注。
      导入会新增记录，不会自动去重；如已导入，请勿重复执行。</p>
    <div class="modal-footer"><button type="button" class="btn" data-act="close-modal">取消</button>
      <button class="btn btn-primary" type="submit">核对并导入</button></div>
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
  const s=String(value??"");
  return /[",\n\r]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;
}
function downloadCSV(){
  const cols=[
    ["品名","name"],["CAS号","cas"],["规格数量","spec"],
    ["库存数量","quantity"],["单位","unit"],["储存位置","storage_location"],
    ["管制类别","control_category"],["备注","remarks"]
  ];
  const lines=[cols.map(x=>csvQuote(x[0])).join(",")];
  filteredRecords().forEach(r=>lines.push(cols.map(x=>csvQuote(r[x[1]])).join(",")));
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
    "invite-form","import-form"].includes(form.id))return;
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
        options:{emailRedirectTo:location.origin+location.pathname}
      }));
      closeModal();
      showToast("注册已提交：请检查邮箱并完成验证，再登录");
    }
    if(form.id==="reagent-form"){
      const action=modalState.action;
      const payload={
        name:data.name,cas:data.cas,spec:data.spec,quantity:data.quantity,
        unit:data.unit,storage_location:data.storage_location,
        control_category:data.control_category,remarks:data.remarks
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
      if(!file)throw new Error("请选择 CSV 文件");
      const input=parseCSV(await file.text());
      if(input.length<2)throw new Error("CSV 文件内没有有效台账记录");
      const header=input[0].map(x=>x.trim());
      const need=["品名","CAS号","规格数量","库存数量","单位","储存位置","管制类别","备注"];
      if(!need.every(x=>header.includes(x)))throw new Error(
        `CSV 表头不完整，需要：${need.join("、")}`);
      const values=(i,col)=>String(i[header.indexOf(col)]??"").trim();
      const mapped=input.slice(1).map(row=>({
        name:values(row,"品名"),cas:values(row,"CAS号"),
        spec:values(row,"规格数量"),quantity:values(row,"库存数量"),
        unit:values(row,"单位"),storage_location:values(row,"储存位置"),
        control_category:values(row,"管制类别")||"待核定",
        remarks:values(row,"备注")
      }));
      if(mapped.length>300)throw new Error("单次最多导入300条，请分批导入");
      if(!window.confirm(`将新增 ${mapped.length} 条记录（不会自动去重），确定已核对文件吗？`))return;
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
  if(act==="close-modal"){closeModal();return;}
  if(act==="tab"){switchView(target.dataset.tab);return;}
  if(act==="register"){
    openModal("受邀成员注册",`<p class="muted mini">请确保管理员已将你的邮箱加入白名单，并按邮件链接验证。</p>
      <form id="signup-form" class="form-stack" style="display:grid;gap:14px">
        <label>已获授权的邮箱<input type="email" name="email" required placeholder="member@university.edu"></label>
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
  if(event.target.id==="reagent-search"){
    search=event.target.value;
    renderReagentRows();
  }
});
document.addEventListener("change",event=>{
  if(event.target.id==="category-filter"){
    catFilter=event.target.value;
    renderReagentRows();
  }
});
document.addEventListener("keydown",event=>{
  if(event.key==="Escape" && $("#modal-root").innerHTML) closeModal();
});
function renderReagentRows(){
  const body=$("#reagents-body");if(!body)return;
  body.innerHTML=recordRows();
  labelTableCells(body.closest("table"));
  const count=$("#reagent-count");
  if(count)count.textContent=`当前 ${filteredRecords().length} 条 / 全部 ${records.length} 条`;
}
start();
