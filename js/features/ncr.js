'use strict';
/* BU1 Weekly Plan · NCR (Non-Conformance Report): opened when a plan ends "ไม่เสร็จ", followed until it is closed
   collection "ncr": {ncrNo (NCR-YY-MMNNN), taskId, planNo, date, jobTypeName, customer, location, staffIds,
     category, issue, cause, correction, action, owner, due, state (open | progress | closed), result,
     createdAt/By, updatedAt/By, closedAt/By}. A plan with an NCR keeps its id in task.ncrId. */
const NCR_CATS=['เครื่องมือ / อุปกรณ์','อะไหล่ / วัสดุ','หน้างานลูกค้าไม่พร้อม','เอกสาร / ใบอนุญาต (Work Permit)','บุคลากร / ทักษะ','วิธีการทำงาน / ขั้นตอน','สภาพอากาศ / เหตุภายนอก','อื่นๆ'];
const NCR_STATES=[{id:'open',th:'เปิด',color:'var(--crit)'},{id:'progress',th:'กำลังแก้ไข',color:'var(--warn)'},{id:'closed',th:'ปิดแล้ว',color:'var(--good)'}];
const NCR_STATE=Object.fromEntries(NCR_STATES.map(s=>[s.id,s]));
S.ncr=[];S.ncrF={state:'',q:''};
const ncrOfTask=t=>t&&(S.ncr.find(n=>n.id===t.ncrId)||S.ncr.find(n=>n.taskId===t.id))||null;
const ncrOverdue=n=>n.state!=='closed'&&!!n.due&&n.due<ymd(new Date());
const ncrStateOf=n=>NCR_STATE[n.state]||NCR_STATE.open;
function nextNcrNo(date){
  const d=parseD(date||ymd(new Date()));const pre=`NCR-${String(d.getFullYear()).slice(-2)}-${pad(d.getMonth()+1)}`;
  const max=S.ncr.map(n=>String(n.ncrNo||'')).filter(x=>x.startsWith(pre)).map(x=>Number(x.slice(pre.length))||0).reduce((a,b)=>Math.max(a,b),0);
  return pre+String(max+1).padStart(3,'0');
}
/* ไม่เสร็จ · งานต่อเนื่อง (user, 28 Oct 2026: "สถานะงานไม่เสร็จ ให้เลือกได้ว่า จะเปิด ncr หรือ ไม่ต้องเปิดเพราะเป็นงานต่อเนื่อง";
   chose reason + the day it goes on, anyone who may set the status, counted apart): task.cont (no NCR) + task.contNext 'YYYY-MM-DD'
   (optional) ↔ data.bu1wp.cont / contNext; the status stays notdone (the old app's "issue"). Any other status — or opening an NCR — clears it. */
const isCont=t=>!!t&&t.status==='notdone'&&!!t.cont;
const contText=t=>isCont(t)?`งานต่อเนื่อง${t.contNext?` → ทำต่อ ${fmtDay(t.contNext)}`:''}`:'';
/* the choice shown under ไม่เสร็จ (plan view: pre 'v', edit form: pre 'f') */
const ncrPickHtml=(pre,cont,next,date,show)=>`<div class="nc-pick" id="${pre}-ncPick"${show?'':' hidden'}><span class="lbl">งานไม่เสร็จ · ต้องเปิด NCR ไหม</span>
  <div class="seg" role="radiogroup" aria-label="เปิด NCR หรือไม่"><label><input type="radio" name="${pre}-nc" value="ncr"${cont?'':' checked'}><span>⚠ เปิด NCR (มีปัญหา)</span></label><label><input type="radio" name="${pre}-nc" value="cont"${cont?' checked':''}><span>↻ งานต่อเนื่อง · ไม่เปิด NCR</span></label></div>
  <label class="nc-next" id="${pre}-contWrap"${cont?'':' hidden'}>ทำต่อวันที่ <small>(ไม่บังคับ)</small> <input type="date" id="${pre}-contNext" value="${esc(next||'')}"${date?` min="${esc(ymd(addDays(parseD(date),1)))}"`:''}></label></div>`;
/* link shown in a plan's drawer */
function ncrLinkHtml(t){
  const n=ncrOfTask(t);
  if(!n&&isCont(t))return `<div class="ncr-link cont"><b>↻ ไม่เสร็จ · งานต่อเนื่อง (ไม่เปิด NCR)</b><span>${t.contNext?`ทำต่อ ${esc(fmtDayY(t.contNext))}`:'ยังไม่ได้ระบุวันที่ทำต่อ'}${t.statusNote?` · ${esc(t.statusNote)}`:''}</span>${canWork()?`<button type="button" class="btn sm" data-ncr-new="${esc(t.id)}" title="ถ้าเป็นปัญหาที่ต้องแก้ไข">เปิด NCR แทน</button>`:''}</div>`;
  if(!n)return canWork()?`<div class="ncr-link warn"><b>⚠ งานไม่เสร็จ · ยังไม่มี NCR</b><span>บันทึก NCR เพื่อติดตามการแก้ไข</span><button type="button" class="btn sm" data-ncr-new="${esc(t.id)}">เปิด NCR</button></div>`:'';
  const st=ncrStateOf(n);
  return `<div class="ncr-link" style="--c:${st.color}"><b>${esc(n.ncrNo)} · ${esc(st.th)}${ncrOverdue(n)?' · เกินกำหนด':''}</b><span>${esc(n.category||'')}${n.owner?` · ผู้รับผิดชอบ ${esc(n.owner)}`:''}${n.due?` · กำหนด ${esc(thDate(n.due))}`:''}</span><button type="button" class="btn sm" data-ncr-open="${esc(n.id)}">เปิด NCR</button></div>`;
}

/* ---------- NCR form (dialog) ---------- */
let ncrEdit=null;
function openNcr(id,task){
  const n=id?S.ncr.find(x=>x.id===id):null;
  const t=task||(n&&n.taskId?findTask(n.taskId):null);
  const v=n||{ncrNo:'',taskId:t?t.id:'',planNo:t?t.planNo||'':'',date:t?t.date:ymd(new Date()),jobTypeName:t?typeLabel(t):'',customer:t?t.customer||'':'',location:t?t.location||'':'',staffIds:t?(t.staffIds||[]).slice():[],
    category:'',issue:t&&NEEDS_REASON.has(t.status)?t.statusNote||'':'',cause:'',correction:'',action:'',owner:'',due:'',state:'open',result:''};
  ncrEdit={id:n?n.id:null,task:t,saved:false};
  const w=t?canWork():can('status');const dis=w?'':' disabled';/* ดูอย่างเดียว: only the NCR of a plan (ไม่เสร็จ) */
  const st=ncrStateOf(v);
  $('#ncrTitle').textContent=n?`${n.ncrNo}`:'เปิด NCR ใหม่';
  $('#ncrSub').textContent=n?`${st.th}${ncrOverdue(n)?' · เกินกำหนด':''} · รายงานงานที่ไม่สำเร็จ (Non-Conformance Report)`:'รายงานงานที่ไม่สำเร็จ (Non-Conformance Report) · เลขที่ NCR จะออกให้อัตโนมัติเมื่อบันทึก';
  const team=(v.staffIds||[]).map(staffName).join(', ');
  const ta=(name,label,ph,req)=>`<div class="field wide"><label for="ncr-${name}">${label}${req?' <b class="req">*</b>':''}</label><textarea id="ncr-${name}" name="${name}" rows="3" maxlength="1500" placeholder="${esc(ph)}"${dis}>${esc(v[name]||'')}</textarea></div>`;
  $('#ncrBody').innerHTML=`
    ${t?`<div class="ncr-plan"><b>${esc(v.jobTypeName||typeLabel(t))}${v.planNo?` · <span class="mono">${esc(v.planNo)}</span>`:''}</b><span>${esc(fmtDayY(t.date))} · ${esc(pName(t))}${t.customer?` · ${esc(t.customer)}`:''}${t.location?` · ${esc(t.location)}`:''}</span>${team?`<span>ทีม: ${esc(team)}</span>`:''}${!n?'<em>บันทึก NCR แล้ว สถานะงานจะเปลี่ยนเป็น "ไม่เสร็จ"</em>':''}</div>`:''}
    <div class="ncr-grid">
      <div class="field"><label for="ncr-date">วันที่พบปัญหา</label><input type="date" id="ncr-date" name="date" value="${esc(v.date||'')}" required${dis}></div>
      <div class="field"><label for="ncr-category">หมวดปัญหา</label><select id="ncr-category" name="category"${dis}><option value="">— เลือกหมวด —</option>${NCR_CATS.concat(v.category&&!NCR_CATS.includes(v.category)?[v.category]:[]).map(c=>`<option${c===v.category?' selected':''}>${esc(c)}</option>`).join('')}</select></div>
      ${t?'':`<div class="field"><label for="ncr-planNo">Plan No.</label><input id="ncr-planNo" name="planNo" maxlength="40" value="${esc(v.planNo||'')}" placeholder="PN-YY-MMNNN"${dis}></div>
      <div class="field"><label for="ncr-customer">ลูกค้า</label><input id="ncr-customer" name="customer" maxlength="120" value="${esc(v.customer||'')}"${dis}></div>
      <div class="field wide"><label for="ncr-location">สถานที่</label><input id="ncr-location" name="location" maxlength="120" value="${esc(v.location||'')}"${dis}></div>`}
      ${ta('issue','รายละเอียดปัญหา / สิ่งที่ไม่เป็นไปตามแผน','เช่น สอบเทียบไม่ผ่าน 2 จุด เพราะ Standard ไม่พร้อม · ลูกค้าไม่ปิดไลน์ ทำงานได้แค่ครึ่งเดียว',true)}
      ${ta('cause','สาเหตุ (Root cause)','เช่น ไม่ได้ตรวจสอบเครื่องมือก่อนออกงาน')}
      ${ta('correction','การแก้ไขเฉพาะหน้า (Correction)','เช่น นัดลูกค้าเข้าทำต่อวันที่ … · ยืมเครื่องมือสำรอง')}
      ${ta('action','การแก้ไขและป้องกันไม่ให้เกิดซ้ำ (Corrective / Preventive action)','เช่น เพิ่ม Checklist ตรวจเครื่องมือก่อนออกงาน')}
      <div class="field"><label for="ncr-owner">ผู้รับผิดชอบ</label><input id="ncr-owner" name="owner" list="dl-ncr-owner" maxlength="80" value="${esc(v.owner||'')}" placeholder="ชื่อผู้รับผิดชอบการแก้ไข"${dis}><datalist id="dl-ncr-owner">${S.staff.filter(s=>s.active!==false).sort(sortPeople).map(s=>`<option value="${esc(s.name)}">`).join('')}</datalist></div>
      <div class="field"><label for="ncr-due">กำหนดแก้ไขเสร็จ</label><input type="date" id="ncr-due" name="due" value="${esc(v.due||'')}"${dis}></div>
      <div class="field wide"><span class="lbl">สถานะ NCR</span><div class="seg ncr-state" role="radiogroup" aria-label="สถานะ NCR">${NCR_STATES.map(s=>`<label><input type="radio" name="state" value="${s.id}"${v.state===s.id||(!v.state&&s.id==='open')?' checked':''}${dis}><span>${esc(s.th)}</span></label>`).join('')}</div></div>
      ${ta('result','ผลการตรวจติดตาม / การปิด NCR','เช่น ทำงานต่อเสร็จวันที่ … ลูกค้ารับงานแล้ว · ปรับ Checklist แล้ว')}
    </div>
    ${n?`<p class="hint ncr-meta">เปิดเมื่อ ${esc(n.createdAt?thDate(ymd(new Date(n.createdAt))):'—')}${n.closedAt?` · ปิดเมื่อ ${esc(thDate(ymd(new Date(n.closedAt))))}`:''}</p>${isoHistoryHtml(n)}`:''}
    <p class="form-err" id="ncrErr" hidden></p>`;
  $('#ncrSave').hidden=!w;$('#ncrDel').hidden=!n||!can('del');$('#ncrPrint').hidden=!n||!downloads;
  const d=$('#ncrDlg');if(!d.open)d.showModal();
  setTimeout(()=>{const f=$('#ncr-issue');if(f&&w&&!n)f.focus()},40);
}
function ncrErr(m){const e=$('#ncrErr');e.textContent=m||'';e.hidden=!m}
async function saveNcr(){
  if(!ncrEdit||!(ncrEdit.task?canWork():can('status')))return;
  const fd=new FormData($('#ncrForm'));const g=k=>String(fd.get(k)||'').trim();
  if(!g('issue')){ncrErr('ใส่รายละเอียดปัญหา');$('#ncr-issue').focus();return}
  if(!g('date')){ncrErr('เลือกวันที่พบปัญหา');return}
  const state=g('state')||'open';if(state==='closed'&&!g('result')){ncrErr('ก่อนปิด NCR ใส่ผลการตรวจติดตาม / การปิด NCR');$('#ncr-result').focus();return}
  const id=ncrEdit.id||newId('ncr');const old=S.ncr.find(x=>x.id===id)||{};const t=ncrEdit.task;const now=new Date().toISOString();
  const data=Object.assign({},old,{
    date:g('date'),category:g('category'),issue:g('issue'),cause:g('cause'),correction:g('correction'),action:g('action'),owner:g('owner'),due:g('due'),state,result:g('result'),
    taskId:t?t.id:(old.taskId||''),planNo:t?(t.planNo||''):(fd.has('planNo')?g('planNo'):old.planNo||''),jobTypeName:t?typeLabel(t):(old.jobTypeName||''),
    customer:t?(t.customer||''):(fd.has('customer')?g('customer'):old.customer||''),location:t?(t.location||''):(fd.has('location')?g('location'):old.location||''),staffIds:t?(t.staffIds||[]).slice():(old.staffIds||[]),
    ncrNo:old.ncrNo||nextNcrNo(g('date')),updatedAt:now,updatedBy:S.me||null});
  if(!old.createdAt){data.createdAt=now;data.createdBy=S.me||null}
  if(state==='closed'&&old.state!=='closed'){data.closedAt=now;data.closedBy=S.me||null}
  if(state!=='closed'){data.closedAt='';data.closedBy=''}
  delete data.id;
  const btn=$('#ncrSave');btn.disabled=true;
  try{
    await Store.set('ncr',id,data);
    const att=t&&t._att||{};/* คนเข้างานจริง + เวลา ticked in the plan view before the NCR opened (js/app/events.js save-vreason) */
    if(t&&(t.status!=='notdone'||t.ncrId!==id||t.statusNote!==data.issue||Object.keys(att).length)){
      await Store.update('tasks',t.id,Object.assign({status:'notdone',statusNote:data.issue,ncrId:id,cont:false,contNext:''},att,meta()));/* an NCR = not a งานต่อเนื่อง any more */
      if(editing&&editing.id===t.id){editing=Object.assign({},editing,{status:'notdone',statusNote:data.issue,ncrId:id,cont:false,contNext:''},att);const r=$('#f-st-notdone');if(r)r.checked=true;$('#f-reason').value=data.issue;syncReason()}
    }
    ncrEdit.saved=true;$('#ncrDlg').close();
    toast(`${old.ncrNo?'บันทึก':'เปิด'} ${data.ncrNo} แล้ว${state==='closed'&&old.state!=='closed'?' · ปิด NCR':''}`);
  }catch(err){ncrErr(errText(err));noteWriteError(err)}
  finally{btn.disabled=false}
}
async function deleteNcr(btn){
  if(!can('del')||!ncrEdit||!ncrEdit.id)return;const n=S.ncr.find(x=>x.id===ncrEdit.id);if(!n)return;
  if(!arm(btn,'ncr:'+n.id,'ลบ NCR','กดอีกครั้งเพื่อลบ NCR'))return;
  try{await Store.del('ncr',n.id);const t=n.taskId?findTask(n.taskId):null;if(t&&t.ncrId===n.id)await Store.update('tasks',t.id,Object.assign({ncrId:''},meta()));ncrEdit.saved=true;$('#ncrDlg').close();toast(`ลบ ${n.ncrNo} แล้ว`)}
  catch(err){ncrErr(errText(err));noteWriteError(err)}
}
/* redraw the open plan: shows the new NCR box after saving, or puts the status back after closing without saving */
document.addEventListener('close',e=>{if(e.target&&e.target.id==='ncrDlg'){if(ncrEdit&&editing&&dlg.open)refreshDrawerView();render()}},true);

/* ---------- NCR page ---------- */
function ncrRow(n){const st=ncrStateOf(n);const od=ncrOverdue(n);
  return `<tr data-ncr-open="${esc(n.id)}"><td class="mono">${esc(n.ncrNo||'—')}</td><td class="num">${esc(n.date?fmtDay(n.date):'—')}</td>
    <td>${esc(n.jobTypeName||'—')}${n.planNo?`<span class="sub mono">${esc(n.planNo)}</span>`:''}</td><td>${esc(n.customer||'—')}${n.location?`<span class="sub">${esc(n.location)}</span>`:''}</td>
    <td class="why">${esc(n.issue||'')}${n.category?`<span class="sub">${esc(n.category)}</span>`:''}</td><td>${esc(n.owner||'—')}</td>
    <td class="num${od?' bad':''}">${n.due?esc(thDate(n.due))+(od?' ⚠':''):'—'}</td><td><span class="ncr-st" style="--c:${st.color}">${esc(st.th)}</span></td></tr>`}
function ncrFiltered(){
  const q=norm(S.ncrF.q);const f=S.ncrF.state;
  return S.ncr.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||String(b.ncrNo||'').localeCompare(String(a.ncrNo||'')))
    .filter(n=>(!f||(f==='overdue'?ncrOverdue(n):n.state===f))&&(!q||norm([n.ncrNo,n.planNo,n.jobTypeName,n.customer,n.location,n.issue,n.cause,n.owner,n.category].join(' ')).includes(q)));
}
function fillNcrTable(){
  const list=ncrFiltered();const tb=$('#ncrRows');if(!tb)return;
  tb.innerHTML=list.map(ncrRow).join('')||`<tr><td colspan="8" class="hint">${S.ncr.length?'ไม่พบ NCR ที่ตรงกับตัวกรอง':'ยังไม่มี NCR · เมื่อตั้งสถานะแผนงานเป็น "ไม่เสร็จ" ระบบจะให้บันทึก NCR'}</td></tr>`;
  const c=$('#ncrCount');if(c)c.textContent=`${list.length} รายการ`;
}
function renderNcr(){
  if(notReady()||(S.mode==='live'&&!S.ncrReady))return loading();
  const all=S.ncr;const cnt=s=>all.filter(n=>n.state===s).length;const od=all.filter(ncrOverdue).length;
  const tile=(id,lbl,n,cls)=>`<button type="button" class="tile ncr-tile${cls?' '+cls:''}" data-ncr-filter="${id}" aria-pressed="${S.ncrF.state===id}"><span class="lbl">${lbl}</span><span class="val">${n}<small>รายการ</small></span></button>`;
  const cats=NCR_CATS.map(c=>({label:c,n:all.filter(x=>x.category===c).length})).filter(x=>x.n);const noCat=all.filter(x=>!x.category).length;if(noCat)cats.push({label:'ยังไม่ระบุหมวด',n:noCat});
  return `<div class="sum">
    <div class="tiles">${tile('','ทั้งหมด',all.length)}${tile('open','เปิด',cnt('open'),cnt('open')?'alert':'')}${tile('progress','กำลังแก้ไข',cnt('progress'),cnt('progress')?'warnt':'')}${tile('closed','ปิดแล้ว',cnt('closed'))}${tile('overdue','เกินกำหนด',od,od?'alert':'')}</div>
    <section class="panel span-8"><header><h2>รายการ NCR <span class="md-count" id="ncrCount"></span></h2><p>งานที่ไม่สำเร็จ บันทึกปัญหา สาเหตุ การแก้ไข และติดตามจนปิด NCR · กดที่แถวเพื่อเปิด</p></header>
      <div class="ncr-tools"><input type="search" id="ncr-q" placeholder="ค้นหา NCR No. Plan No. ลูกค้า ปัญหา ผู้รับผิดชอบ" value="${esc(S.ncrF.q)}" autocomplete="off" aria-label="ค้นหา NCR">${can('status')?'<button type="button" class="btn primary" data-ncr-new="">+ เปิด NCR</button>':''}</div>
      <div class="scroll-x plain"><table class="mini ftab ncr-tab"><thead><tr><th>NCR No.</th><th>วันที่</th><th>งาน</th><th>ลูกค้า</th><th>ปัญหา</th><th>ผู้รับผิดชอบ</th><th>กำหนดเสร็จ</th><th>สถานะ</th></tr></thead><tbody id="ncrRows"></tbody></table></div></section>
    <section class="panel span-4"><header><h2>ปัญหาตามหมวด</h2><p>NCR ทั้งหมด ${all.length} รายการ แยกตามหมวดปัญหา ใช้หาจุดที่ควรปรับปรุง</p></header>${hbars(cats,'รายการ')}</section>
  </div>`;
}

/* ---------- print one NCR (A4 form with signatures) ---------- */
async function ncrPrint(){
  const n=ncrEdit&&ncrEdit.id&&S.ncr.find(x=>x.id===ncrEdit.id);if(!n)return;const st=ncrStateOf(n);const now=new Date();
  const r=(k,v)=>`<tr><th>${k}</th><td>${esc(v||'—')}</td></tr>`;
  const html=`<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(n.ncrNo)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600;700&family=IBM+Plex+Mono:wght@600&display=swap">
<style>@page{size:A4 portrait;margin:14mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font:12px/1.55 "IBM Plex Sans Thai","Leelawadee UI",Tahoma,sans-serif;color:#0b1b33;margin:16px;max-width:182mm}
.bar{display:flex;gap:10px;align-items:center;margin-bottom:12px;padding:10px 12px;background:#eef3fa;border-radius:8px;font-size:13px}.bar button{font:inherit;font-weight:600;padding:6px 14px;border-radius:6px;border:0;background:#1462d0;color:#fff;cursor:pointer}
.st{display:inline-block;padding:0 10px;border-radius:999px;border:1px solid #b42323;color:#b42323;font-weight:600;font-size:.9em}
table.pk-kv th{width:24%}.pk-kv td.big{min-height:40px;height:44px}
@media print{.bar{display:none}body{margin:0;max-width:none}}${isoPageCss('ncr')}</style>${sheetHead('a4p',14,'#b42323')}</head><body>
<div class="bar">${printBackHtml()}<button type="button" onclick="window.print()">พิมพ์ / บันทึกเป็น PDF</button><span>A4 แนวตั้ง</span></div>
<div class="sheet">${pkHead({org:esc(DASH_ORG),title:'รายงานงานที่ไม่สำเร็จ (NCR)',sub:'Nonconformity Report',logo:44,box:{label:'NCR No.',no:esc(n.ncrNo),rows:[['สถานะ',`<span class="st">${esc(st.th)}</span>`],['พิมพ์เมื่อ',esc(thDate(ymd(now)))]]}})}${isoHeadHtml('ncr')}
<div class="pk-sec"><div class="pk-sh"><span>1 · ข้อมูลงาน</span></div><table class="pk-kv">
 <tr><th>วันที่พบปัญหา</th><td>${esc(n.date?fmtDayY(n.date):'—')}</td><th>Plan No.</th><td>${esc(n.planNo||'—')}</td></tr>
 <tr><th>หัวข้องาน</th><td>${esc(n.jobTypeName||'—')}</td><th>ลูกค้า</th><td>${esc(n.customer||'—')}</td></tr>
 <tr><th>สถานที่</th><td colspan="3">${esc(n.location||'—')}</td></tr>
 <tr><th>ทีมผู้ปฏิบัติงาน</th><td colspan="3">${esc((n.staffIds||[]).map(staffName).join(', ')||'—')}</td></tr></table></div>
<div class="pk-sec"><div class="pk-sh"><span>2 · ปัญหาและการแก้ไข</span><small>${esc(n.category||'ยังไม่ระบุหมวด')}</small></div><table class="pk-kv">
 <tr><th>รายละเอียดปัญหา</th><td colspan="3" class="big">${esc(n.issue||'—')}</td></tr>
 <tr><th>สาเหตุ (Root cause)</th><td colspan="3" class="big">${esc(n.cause||'—')}</td></tr>
 <tr><th>การแก้ไขเฉพาะหน้า</th><td colspan="3" class="big">${esc(n.correction||'—')}</td></tr>
 <tr><th>การแก้ไขและป้องกันการเกิดซ้ำ</th><td colspan="3" class="big">${esc(n.action||'—')}</td></tr>
 <tr><th>ผู้รับผิดชอบ</th><td>${esc(n.owner||'—')}</td><th>กำหนดแก้ไขเสร็จ</th><td>${esc(n.due?thDate(n.due):'—')}</td></tr></table></div>
<div class="pk-sec"><div class="pk-sh"><span>3 · การตรวจติดตาม / ปิด NCR</span></div><table class="pk-kv">
 <tr><th>ผลการตรวจติดตาม</th><td colspan="3" class="big">${esc(n.result||'—')}</td></tr>
 <tr><th>สถานะ</th><td colspan="3">${esc(st.th+(n.closedAt?' · ปิดเมื่อ '+thDate(ymd(new Date(n.closedAt))):''))}</td></tr></table></div>
${pkSig(['ผู้รายงาน','หัวหน้างาน / ผู้ตรวจสอบ','ผู้อนุมัติปิด NCR'])}
<div class="pk-ft"><span>${esc(ORG_NAME)}</span><span>พิมพ์จากระบบ ${esc(jbWhen(now))}</span></div></div></body></html>`;
  await saveFile(`${n.ncrNo}.html`,html,'ดาวน์โหลดใบ NCR แล้ว เปิดไฟล์แล้วกด "พิมพ์ / บันทึกเป็น PDF"');
}

document.addEventListener('click',e=>{
  const nw=e.target.closest('[data-ncr-new]');if(nw){const t=nw.dataset.ncrNew?findTask(nw.dataset.ncrNew):null;openNcr(null,t);return}
  const op=e.target.closest('[data-ncr-open]');if(op){openNcr(op.dataset.ncrOpen);return}
  const fl=e.target.closest('[data-ncr-filter]');if(fl){S.ncrF.state=S.ncrF.state===fl.dataset.ncrFilter?'':fl.dataset.ncrFilter;render();return}
  if(e.target.closest('#ncrSave')){saveNcr();return}
  if(e.target.closest('#ncrPrint')){ncrPrint();return}
  const dl=e.target.closest('#ncrDel');if(dl){deleteNcr(dl);return}
  if(e.target.closest('[data-ncr-close]'))$('#ncrDlg').close();
});
document.addEventListener('input',e=>{if(e.target.id==='ncr-q'){S.ncrF.q=e.target.value;fillNcrTable()}});
document.addEventListener('submit',e=>{if(e.target.id==='ncrForm'){e.preventDefault();saveNcr()}});
