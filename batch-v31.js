/* Lab Ledger V3.1: independent administrator module, using the original auth session. */
const $=q=>document.querySelector(q);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=v=>v?new Date(v).toLocaleString('zh-CN',{hour12:false}):'—';
const txt=v=>String(v??'').trim();
const sortZh=(a,b)=>String(a).localeCompare(String(b),'zh-CN');
const unique=arr=>[...new Set(arr.map(txt).filter(Boolean))].sort(sortZh);
const cfg=window.LAB_CONFIG||{};
const app=$('#app'),dialog=$('#confirm');
let sb,profile,fields={category:null,group:null},records=[],archived=[],imports=[],active=true,page=1,busy=false;
let selected=new Set(),filter={keyword:'',category:'',location:'',batch:''};
let lastReceipt='';
const PAGE_SIZE=25, MAX_BATCH=1000;
const actionName={archive:'归档',restore:'恢复',update:'修改'};
const activeRows=()=>active?records:archived;
const category=r=>fields.category?txt(r[fields.category]):'';
const group=r=>fields.group?txt(r[fields.group]):'';
const allRows=()=>records.concat(archived);
function result(res){if(res.error)throw Error(res.error.message||'操作失败');return res.data;}
function rpc(name,args={}){return sb.rpc(name,args).then(result);}
function errorText(e){return String(e?.message||e||'未知错误');}
function gate(title,msg,link=true){
  records=[];archived=[];imports=[];selected.clear();
  if(dialog.open)dialog.close();
  app.innerHTML=`<section class="panel loading"><h1>${esc(title)}</h1><p class="muted">${esc(msg)}</p>${link?'<p><a class="btn primary" href="./index.html">返回原台账</a></p>':''}</section>`;
}
async function fetchRows(p_active){
  const out=[];let cursor=null;
  for(let i=0;i<500;i++){
    const rows=await rpc('lab_v31_list',{p_active,p_after:cursor});
    if(!Array.isArray(rows))throw Error('库存接口返回格式异常');
    out.push(...rows);
    if(rows.length<300)return out.sort((a,b)=>sortZh(a.name,b.name)||String(a.id).localeCompare(String(b.id)));
    const next=rows.at(-1)?.id;
    if(!next||next===cursor)throw Error('分页游标异常，未显示不完整库存');
    cursor=next;
  }
  throw Error('库存规模超出读取保护上限，未显示不完整库存');
}
async function load(){
  const previousBatch=filter.batch?imports[Number(filter.batch)-1]:null;
  const [meta,rows,trash,batches]=await Promise.all([rpc('lab_v31_fields'),fetchRows(true),fetchRows(false),rpc('lab_v31_imports')]);
  if(!meta||typeof meta!=='object'||!Array.isArray(batches))throw Error('V3.1 接口格式异常');
  fields=meta;records=rows;archived=trash;imports=batches;selected.clear();page=1;
  if(previousBatch){const i=imports.findIndex(b=>b.import_time===previousBatch.import_time&&b.actor_id===previousBatch.actor_id);filter.batch=i<0?'':String(i+1);}else filter.batch='';
}
async function start(){
  try{
    if(!cfg.supabaseUrl||!cfg.supabasePublishableKey){gate('未读取到原站配置','请确认原来的 config.js 仍位于网站根目录。');return;}
    const {createClient}=await import('https://esm.sh/@supabase/supabase-js@2?bundle');
    sb=createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    const {data,error}=await sb.auth.getUser();
    if(error||!data?.user){gate('请先登录','请在原网站使用管理员账号登录，然后重新打开批量库存。');return;}
    profile=result(await sb.from('members').select('id,display_name,role,active').eq('id',data.user.id).maybeSingle());
    if(profile?.role!=='admin'||profile?.active!==true){gate('仅管理员可访问','普通成员仍可在原台账提交新增、修改与归档申请。');return;}
    await load();render();
    sb.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT')gate('已退出登录','请返回原台账重新登录。');});
  }catch(e){gate('暂时无法打开批量管理','请确认 V3.1 增量 SQL 已执行，并保留原 config.js。详细信息：'+errorText(e));}
}
function filtered(){
  const keyword=filter.keyword.toLowerCase().trim();
  const loc=filter.location.toLowerCase().trim();
  const b=filter.batch?imports[Number(filter.batch)-1]:null;
  const batchIds=b?new Set(b.ids||[]):null;
  return activeRows().filter(r=>(!batchIds||batchIds.has(r.id))&&(!filter.category||category(r)===filter.category)&&
    (!loc||txt(r.storage_location).toLowerCase().includes(loc))&&
    (!keyword||[r.name,r.cas,r.spec,r.brand,r.purity,r.spec_purity,r.storage_location,r.remarks,category(r),group(r)].map(txt).join(' ').toLowerCase().includes(keyword)));
}
function options(values,chosen,placeholder){return `<option value="">${esc(placeholder)}</option>`+values.map(v=>`<option value="${esc(v)}" ${v===chosen?'selected':''}>${esc(v)}</option>`).join('');}
function render(){
  const cats=unique(allRows().map(category));
  const batchOptions=imports.map((b,i)=>`<option value="${i+1}" ${String(i+1)===filter.batch?'selected':''}>${esc(date(b.import_time))} · ${esc(b.count)} 条（在库 ${esc(b.active_count)}）</option>`).join('');
  const unavailable=!fields.category||!fields.group;
  app.innerHTML=`<div class="hero"><div><div class="kicker">INVENTORY OPERATIONS / ADMIN</div><h1>批量库存管理</h1><p class="muted">一次处理多条库存，误归档的试剂可在回收站恢复。</p><span class="mini-tag">管理员 · ${esc(profile?.display_name||'已授权')}</span></div><button class="btn" id="refresh">↻ 刷新库存</button></div>
    <div id="message" aria-live="polite">${lastReceipt?`<div class="notice receipt">${esc(lastReceipt)}</div>`:''}</div>
    <div class="stats"><div class="stat"><span>在库记录</span><strong>${records.length}</strong></div><div class="stat"><span>回收站记录</span><strong>${archived.length}</strong></div><div class="stat"><span>本次已选择</span><strong id="stat-selected">0</strong></div></div>
    <section class="panel"><div class="tabs" role="tablist" aria-label="库存状态"><button class="tab ${active?'active':''}" data-tab="active" role="tab" aria-selected="${active}">在库试剂 · ${records.length}</button><button class="tab ${!active?'active':''}" data-tab="archive" role="tab" aria-selected="${!active}">回收站 · ${archived.length}</button></div>
    <div class="filters"><label>搜索品名 / CAS / 品牌<input type="search" id="keyword" placeholder="输入关键字" value="${esc(filter.keyword)}"></label>
      <label>试剂分类<select id="category" ${!fields.category?'disabled':''}>${options(cats,filter.category,'全部分类')}</select></label>
      <label>储存位置<input id="location" placeholder="输入柜号或位置" value="${esc(filter.location)}"></label>
      <label>历史导入时间<select id="batch-filter" ${!imports.length?'disabled':''}><option value="">全部记录</option>${batchOptions}</select></label></div>
    <div class="row spread"><span class="small muted">按历史导入时间筛选仅作候选识别；请先核对实际品名和条数。</span><button class="btn" id="reset-filter">清空筛选</button></div>
    ${unavailable?`<div class="notice warn small">未能唯一识别全部 V3.0 分类字段。归档、恢复、位置修改仍可使用；分类与组别修改将一起禁用，避免分类关系写错。请运行 verify_v31.sql 核对字段。${esc(JSON.stringify({分类候选:fields.category_candidates||[],组别候选:fields.group_candidates||[]}))}</div>`:''}
    <div class="batchbar"><div><strong>已勾选 <span id="selection-count">0</span> 条</strong><div class="small muted" id="selection-hint">跨页选择；更改筛选将清空勾选。</div></div><div class="row"><button class="btn soft" id="select-page">全选本页</button><button class="btn soft" id="select-filter">全选筛选结果</button><button class="btn" id="clear-selection">取消全选</button></div></div>
    <div class="row">${active?'<button class="btn danger" data-operation="archive" disabled>批量归档</button><button class="btn primary" data-operation="update" disabled>批量修改分类 / 位置</button>':'<button class="btn primary" data-operation="restore" disabled>批量恢复</button>'}<span class="small muted">每次最多 1000 条，归档不会永久删除。</span></div></section>
    <section class="panel listpanel"><div class="listhead"><div><h2>${active?'在库试剂清单':'回收站清单'}</h2><p class="small muted" id="list-info"></p></div><button class="btn" id="export">导出筛选结果 JSON</button></div><div class="table-scroll"><table><thead><tr><th>选择</th><th>试剂品名</th><th>CAS 号</th><th>试剂分类 / 组别</th><th>包装 / 纯度</th><th>库存数量</th><th>储存位置</th><th>更新时间</th></tr></thead><tbody id="rows"></tbody></table></div><div class="pagination"><button class="btn" id="prev">上一页</button><span id="page-info" class="small"></span><button class="btn" id="next">下一页</button></div></section>`;
  drawRows();
}
function drawRows(){
  const rows=filtered(),pages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE));
  page=Math.min(Math.max(1,page),pages);
  const visible=rows.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);
  $('#rows').innerHTML=visible.length?visible.map(r=>`<tr class="${selected.has(r.id)?'checked':''}"><td><input type="checkbox" data-pick="${esc(r.id)}" aria-label="选择 ${esc(r.name)}" ${selected.has(r.id)?'checked':''}></td><td class="name" data-label="品名">${esc(r.name)}${r.brand?`<div class="sub">${esc(r.brand)}</div>`:''}</td><td data-label="CAS">${esc(r.cas||'—')}</td><td data-label="分类 / 组别">${esc(category(r)||'未填写')}<div class="sub">${esc(group(r)||'—')}</div></td><td data-label="规格 / 纯度">${esc([r.spec,r.purity||r.spec_purity].filter(Boolean).join(' · ')||'—')}</td><td data-label="库存">${esc(r.quantity==null?'待盘点':`${r.quantity} ${r.unit||''}`.trim())}</td><td data-label="储存位置">${esc(r.storage_location||'待填写')}</td><td data-label="更新时间">${esc(date(r.updated_at))}</td></tr>`).join(''):'<tr><td class="empty" colspan="8">没有符合筛选条件的试剂</td></tr>';
  $('#list-info').textContent=`筛选 ${rows.length} 条 / 当前状态共 ${activeRows().length} 条`;
  $('#page-info').textContent=`第 ${page} / ${pages} 页`;
  $('#prev').disabled=busy||page<=1;$('#next').disabled=busy||page>=pages;
  $('#select-page').disabled=busy||!visible.length;$('#select-filter').disabled=busy||!rows.length||rows.length>MAX_BATCH;
  $('#export').disabled=busy||!rows.length;
  updateSelection();
}
function updateSelection(){
  $('#stat-selected').textContent=selected.size;$('#selection-count').textContent=selected.size;
  const n=filtered().length;
  $('#selection-hint').textContent=n>MAX_BATCH?'筛选结果超过 1000 条，请缩小筛选范围或分页勾选。':'跨页选择；更改筛选将清空勾选。';
  $('#clear-selection').disabled=busy||!selected.size;
  document.querySelectorAll('[data-operation]').forEach(b=>b.disabled=busy||!selected.size||selected.size>MAX_BATCH);
}
function setMessage(message,kind=''){
  const root=$('#message');if(root)root.innerHTML=`<div role="status" class="notice ${kind==='error'?'error':kind==='warn'?'warn':''} receipt">${esc(message)}</div>`;
}
function filterChanged(key,value){filter[key]=value;selected.clear();page=1;drawRows();}
function pick(ids){
  const next=new Set([...selected,...ids]);if(next.size>MAX_BATCH){setMessage('每次最多选择 1000 条，请缩小筛选范围。','warn');return;}
  selected=next;drawRows();
}
function selectedRows(){return activeRows().filter(r=>selected.has(r.id));}
function exportFiltered(){
  const payload={exported_at:new Date().toISOString(),state:active?'active':'archived',records:filtered()};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=`lab-ledger-${active?'active':'archive'}-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function openConfirm(action){
  if(busy||!actionName[action]||selected.size<1||selected.size>MAX_BATCH)return;
  const rows=selectedRows(),count=rows.length;
  if(count!==selected.size){setMessage('选中记录状态已变化，请刷新。','warn');return;}
  const word=actionName[action],phrase=`${word} ${count}`;
  const cats=unique(allRows().map(category));
  const groups=unique(allRows().map(group));
  const canClassify=!!(fields.category&&fields.group);
  const groupOptions=(values,chosen='__choose__')=>`<option value="__choose__" ${chosen==='__choose__'?'selected':''}>请选择组别或明确清空</option><option value="" ${chosen===''?'selected':''}>清空组别（明确清空）</option>`+values.map(v=>`<option value="${esc(v)}" ${v===chosen?'selected':''}>${esc(v)}</option>`).join('');
  const updateUI=action==='update'?`<div class="fields"><div class="checkfield"><label class="checkline"><input type="checkbox" id="set-location">修改储存位置</label><input id="new-location" type="text" maxlength="250" disabled placeholder="新位置；留空表示清空"></div>
    <div class="checkfield"><label class="checkline"><input type="checkbox" id="set-category" ${!canClassify?'disabled':''}>修改一级分类</label><select id="new-category" disabled>${options(cats,'','选择已有分类')}</select></div>
    <div class="checkfield"><label class="checkline"><input type="checkbox" id="set-group" ${!canClassify?'disabled':''}>修改二级组别</label><select id="new-group" disabled>${groupOptions(groups)}</select><p class="small muted">换一级分类时同时确认组别。请选择与目标一级分类相符的组别。</p></div></div>`:'';
  const note=action==='archive'?'将从正常库存清单移除，但数据库保留记录，可以恢复。请勿把未实际出库的管制试剂误归档。':action==='restore'?'将恢复原库存记录及其 ID。请核对当前库存，避免重复登记。':'仅修改下方明确勾选的字段；公安管制类别、危险特性、库存数量及其他信息不变。';
  dialog.innerHTML=`<form id="confirm-form"><div class="row spread"><h2 id="confirm-title">确认批量${word} ${count} 条</h2><button type="button" class="btn" id="cancel-top" aria-label="关闭">×</button></div><div class="notice ${action==='archive'?'warn':''}">${esc(note)}</div>
    <p class="small muted">已选记录预览（最多 8 条；全部选中条数为 ${count}）</p><div class="sample-list">${rows.slice(0,8).map(r=>`<div>${esc(r.name)} · ${esc(r.cas||'无 CAS')} · ${esc(r.storage_location||'位置待填')}</div>`).join('')}${count>8?`<div>另有 ${count-8} 条…</div>`:''}</div>${updateUI}
    <div class="fields"><label>操作原因（必填）<textarea id="reason" maxlength="500" rows="2" required placeholder="例如：重复导入，经核对需归档"></textarea></label><label>二次确认：请输入「${esc(phrase)}」<input id="confirmation" autocomplete="off" required placeholder="${esc(phrase)}"></label></div><div id="dialog-error" aria-live="polite"></div>
    <div class="dialog-actions"><button type="button" class="btn" id="cancel">取消</button><button type="submit" class="btn ${action==='archive'?'danger':'primary'}" id="submit-op">确认${word}</button></div></form>`;
  dialog.showModal();
  function setGroups(){
    const target=$('#set-category')?.checked?$('#new-category').value:null;
    const oneCategory=new Set(rows.map(category));
    const list=target?unique(allRows().filter(r=>category(r)===target).map(group)):oneCategory.size===1?unique(allRows().filter(r=>category(r)===category(rows[0])).map(group)):groups;
    const prev=$('#new-group').value;$('#new-group').innerHTML=groupOptions(list,prev===''||list.includes(prev)?prev:'__choose__');
  }
  if(action==='update'){
    setGroups();
    for(const key of ['location','category','group']){
      $(`#set-${key}`).addEventListener('change',()=>{
        $(`#new-${key}`).disabled=!$(`#set-${key}`).checked;
        if(key==='category'&&fields.group){if($('#set-category').checked){$('#set-group').checked=true;$('#new-group').disabled=false;}setGroups();}
      });
    }
    $('#new-category').addEventListener('change',setGroups);
  }
  const close=()=>{if(!busy)dialog.close();};
  $('#cancel').addEventListener('click',close);$('#cancel-top').addEventListener('click',close);
  $('#confirm-form').addEventListener('submit',async event=>{
    event.preventDefault();if(busy)return;
    const fail=m=>$('#dialog-error').innerHTML=`<div class="notice error">${esc(m)}</div>`;
    const reason=$('#reason').value.trim();if(!reason){fail('请填写操作原因。');return;}
    if($('#confirmation').value.trim()!==phrase){fail(`请准确输入：${phrase}`);return;}
    const patch={};
    if(action==='update'){
      if($('#set-location').checked)patch.storage_location=$('#new-location').value.trim();
      if($('#set-category').checked){patch.category=$('#new-category').value;if(!patch.category){fail('请选择一级分类。');return;}if(fields.group&&!$('#set-group').checked){fail('修改分类时需同时确认组别。');return;}}
      if($('#set-group').checked){patch.group=$('#new-group').value;if(patch.group==='__choose__'){fail('请选择二级组别，或明确选择清空组别。');return;}if(patch.group&&!patch.category&&new Set(rows.map(category)).size>1){fail('选中记录含多个一级分类，请同时选择统一的一级分类，或先按分类筛选。');return;}}
      if(!Object.keys(patch).length){fail('至少勾选一个需要修改的字段。');return;}
    }
    busy=true;$('#submit-op').disabled=true;$('#submit-op').textContent='正在提交…';$('#cancel').disabled=true;$('#cancel-top').disabled=true;
    try{
      const receipt=await rpc('lab_v31_apply',{p_action:action,p_items:rows.map(r=>({id:r.id,version:r.version})),p_patch:patch,p_reason:reason});
      lastReceipt=`批量${word}成功：${receipt.count} 条。\n操作批次：${receipt.batch_id}`;
      dialog.close();selected.clear();
      try{await load();busy=false;render();}catch(e){busy=false;gate('操作已提交，但刷新失败',lastReceipt+'。请重新打开页面查看最新库存。'+errorText(e));}
    }catch(e){busy=false;$('#submit-op').textContent=`确认${word}`;$('#submit-op').disabled=false;$('#cancel').disabled=false;$('#cancel-top').disabled=false;
      fail('提交未获得成功回执：'+errorText(e)+'。请先取消并刷新，核对库存或操作记录，再决定是否重试。');}
  });
}
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
app.addEventListener('input',e=>{
  if(busy)return;const target=e.target;
  if(target.id==='keyword'||target.id==='location')filterChanged(target.id,target.value);
});
app.addEventListener('change',e=>{
  if(busy)return;const t=e.target;
  if(t.id==='category')filterChanged('category',t.value);
  else if(t.id==='batch-filter')filterChanged('batch',t.value);
  else if(t.matches('[data-pick]')){
    const id=t.dataset.pick;
    if(t.checked&&selected.size>=MAX_BATCH){t.checked=false;setMessage('每次最多选择 1000 条。','warn');return;}
    if(t.checked)selected.add(id);else selected.delete(id);
    t.closest('tr').classList.toggle('checked',t.checked);updateSelection();
  }
});
app.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||busy||b.disabled)return;
  if(b.dataset.tab){active=b.dataset.tab==='active';selected.clear();filter={keyword:'',category:'',location:'',batch:''};page=1;render();return;}
  if(b.dataset.operation){openConfirm(b.dataset.operation);return;}
  switch(b.id){
    case 'refresh':busy=true;b.disabled=true;b.textContent='刷新中…';try{await load();lastReceipt='';busy=false;render();}catch(err){busy=false;gate('刷新失败','请重新登录或检查数据库。'+errorText(err));}break;
    case 'reset-filter':filter={keyword:'',category:'',location:'',batch:''};selected.clear();page=1;render();break;
    case 'select-page':pick(filtered().slice((page-1)*PAGE_SIZE,page*PAGE_SIZE).map(r=>r.id));break;
    case 'select-filter':pick(filtered().map(r=>r.id));break;
    case 'clear-selection':selected.clear();drawRows();break;
    case 'prev':page--;drawRows();break;
    case 'next':page++;drawRows();break;
    case 'export':exportFiltered();break;
  }
});
start();
