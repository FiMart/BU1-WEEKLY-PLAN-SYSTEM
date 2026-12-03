'use strict';
/* BU1 Weekly Plan · เลือกหลายแผน (user, 9 Oct 2026: "Select ติ๊กเลือกแผนงาน … ย้ายแผนงาน หรือลบแผนงานได้เลยตามที่ติ๊กเลือก")
   "เลือกหลายแผน" in the page actions turns the Weekly Plan cards into tick boxes (a click picks instead of opening);
   the bar at the bottom works on the picked plans.
   Move: the earliest picked plan goes to the chosen date and the others keep their distance from it (same day → all to
   that day); the period stays. Needs edit rights; delete needs can('del') and always asks first. Clashes after a move
   show on the board as usual.
   v4.81.0 (user, 3 Dec 2026: "ในปุ่มเลือกหลายแผน … เพิ่มฟีเจอร์อะไรได้อีกไหม" → all four groups): the bar has tabs (PK.tab)
   ย้าย / ก๊อป (copy to the date or +7 days, originals stay) · สถานะ / ช่วงเวลา (เลื่อน / ยกเลิก with one reason; never
   เสร็จแล้ว, which needs a summary per plan) · ทีม / รถ (add / take off one person, set / clear รถแผนก; clashes are
   counted before writing and shown in the confirm) · สี · ส่งต่อ (LINE / print / Excel of the picked plans only);
   a day head picks the whole day (pkDayBtn) and "เลขเดียวกัน" picks every shown plan with a picked Plan No. */
S.pickMode=false;S.picked=new Set();
const canPick=()=>S.canWrite||can('del');
/* the bar's own state, so a redraw (realtime, auto refresh) keeps what was chosen / typed */
const PK={tab:'move',date:'',st:'postponed',why:'',per:'am',who:'',car:'',busy:false};
function setPickMode(on){
  S.pickMode=!!on&&canPick();if(!S.pickMode)S.picked.clear();
  document.body.classList.toggle('pick-mode',S.pickMode);S.anim=null;render();
}
/* the picked plans that still exist in the open week (a week change or a delete drops the rest) */
const pickedTasks=()=>[...S.picked].map(id=>S.tasks.find(t=>t.id===id)).filter(Boolean);
/* what "เลือกทั้งหมด" / a day / a Plan No. may pick: plans the board shows, not cancelled */
const pkPool=()=>S.tasks.filter(planMatch).filter(isWorking);
function togglePick(id,el){
  if(S.picked.has(id))S.picked.delete(id);else S.picked.add(id);
  if(el)el.classList.toggle('picked',S.picked.has(id));
  renderPickBar();pkDaySync();
}
/* floating "เลือกหลายแผน" (user, 9 Oct 2026: "ให้ปุ่มเลือกหลายแผน สามารถกดได้เวลาเลื่อนดูแผนงานโดยที่ไม่ต้อง scroll ไปกด"):
   #pickFab shows while the page-head button is out of view; in pick mode the bar at the bottom takes over (its "เสร็จ") */
function syncPickFab(){
  const f=$('#pickFab'),b=$('#btnPick');if(!f)return;
  const off=!!b&&!b.hidden&&!S.pickMode&&S.view==='plan'&&(r=>r.bottom<=0||r.top>=window.innerHeight)(b.getBoundingClientRect());
  if(f.hidden===off)f.hidden=!off;
}
window.addEventListener('scroll',syncPickFab,{passive:true});window.addEventListener('resize',syncPickFab);/* one rect read; the button changes only when it crosses */

/* ---------- pick a whole day / every plan of a Plan No. ---------- */
const pkDayList=k=>pkPool().filter(t=>t.date===k);
/* the button in a day head (week table th and the daily view's head); '' when the day has nothing to pick */
function pkDayBtn(k){
  if(!S.pickMode)return '';const l=pkDayList(k);if(!l.length)return '';const all=l.every(t=>S.picked.has(t.id));
  return `<button type="button" class="pk-day${all?' on':''}" data-pick-day="${esc(k)}" aria-pressed="${all}" title="${all?'เอาแผนของวันนี้ออกจากที่เลือก':'เลือกทุกแผนของวันนี้'}">${all?'✓ เลือกทั้งวันแล้ว':`☐ เลือกทั้งวัน (${l.length})`}</button>`;
}
function pkDaySync(){document.querySelectorAll('#view [data-pick-day]').forEach(b=>{const h=pkDayBtn(b.dataset.pickDay);if(!h){b.remove();return}const x=document.createElement('div');x.innerHTML=h;b.replaceWith(x.firstElementChild)})}
function pickDay(k){const l=pkDayList(k);if(!l.length)return;const all=l.every(t=>S.picked.has(t.id));l.forEach(t=>all?S.picked.delete(t.id):S.picked.add(t.id));render()}
/* plans of the open week (board filters on) whose Plan No. is one of the picked ones, not picked yet */
function pkSamePn(){const pns=new Set(pickedTasks().map(t=>cleanPlan(t.planNo)).filter(Boolean));return pns.size?pkPool().filter(t=>!S.picked.has(t.id)&&pns.has(cleanPlan(t.planNo))):[]}

/* ---------- the bar ---------- */
const PK_TABS=[['move','📅','ย้าย / ก๊อป',()=>S.canWrite],['status','🔁','สถานะ / ช่วงเวลา',()=>S.canWrite||can('status')],['team','👷','ทีม / รถ',()=>S.canWrite],['color','🎨','สี',()=>S.canWrite],['send','📤','ส่งต่อ',()=>true]];
const pkTabs=()=>PK_TABS.filter(x=>x[3]());
function renderPickBar(){
  syncPickFab();
  const bar=$('#pickBar');if(!bar)return;
  const show=S.pickMode&&S.view==='plan';bar.hidden=!show;document.body.classList.toggle('has-pickbar',show);if(!show)return;
  const list=pickedTasks();S.picked=new Set(list.map(t=>t.id));const n=list.length;
  /* someone is typing in the bar (the reason): only the count changes, the fields stay */
  const ae=document.activeElement;if(ae&&bar.contains(ae)&&isTyping(ae)&&bar.querySelector('.pk-count b')){bar.querySelector('.pk-count b').textContent=n;return}
  const days=[...new Set(list.map(t=>t.date))].sort();const shown=pkPool();const same=pkSamePn();
  const tabs=pkTabs();if(!tabs.some(x=>x[0]===PK.tab))PK.tab=(tabs[0]||[''])[0];
  bar.innerHTML=`<div class="pk-row"><div class="pk-count"><b>${n}</b> แผนที่เลือก${days.length>1?`<small>${days.length} วัน</small>`:''}</div>
    <button type="button" class="btn sm ghost" data-action="pick-all">เลือกทั้งหมดที่แสดง (${shown.length})</button>
    ${same.length?`<button type="button" class="btn sm ghost" data-action="pick-pn" title="เลือกแผนอื่นในสัปดาห์นี้ที่มี Plan No. เดียวกับแผนที่เลือก">+ Plan No. เดียวกัน (${same.length})</button>`:''}
    ${n?'<button type="button" class="btn sm ghost" data-action="pick-none">ล้าง</button>':''}
    <span class="pk-sep" aria-hidden="true"></span>
    ${can('del')?`<button type="button" class="btn sm danger" data-action="pick-del"${n?'':' disabled'}>ลบ ${n||''} แผน</button>`:''}
    <button type="button" class="btn sm" data-action="pick-mode">เสร็จ</button></div>
    ${n?'':'<p class="pk-hint">แตะการ์ดเพื่อติ๊กเลือก · กด “เลือกทั้งวัน” ที่หัววันเพื่อเลือกทั้งวัน</p>'}
    <div class="pk-tabs" role="tablist" aria-label="ทำอะไรกับแผนที่เลือก">${tabs.map(([id,ic,lb])=>`<button type="button" role="tab" class="pk-tab${PK.tab===id?' on':''}" data-pk-tab="${id}" aria-selected="${PK.tab===id}"><span aria-hidden="true">${ic}</span>${lb}</button>`).join('')}</div>
    <div class="pk-panel${n?'':' off'}" role="tabpanel">${pkPanel(PK.tab,list,days)}</div>`;
}
function pkPanel(tab,list,days){
  const n=list.length;const dis=n&&!PK.busy?'':' disabled';
  if(tab==='move'){const v=PK.date||days[0]||'';
    return `<label class="pk-move"><span>วันที่</span><input type="date" id="pkDate" data-pk="date" value="${esc(v)}"${n?'':' disabled'} aria-label="วันที่จะย้ายหรือก๊อปแผนที่เลือกไป"></label>
      <button type="button" class="btn sm primary" data-action="pick-move"${dis}>ย้ายไปวันนี้</button>
      <button type="button" class="btn sm" data-action="pick-copy"${dis} title="สร้างแผนใหม่ที่วันนี้ แผนเดิมอยู่ที่เดิม">ก๊อปไปวันนี้</button>
      <button type="button" class="btn sm" data-action="pick-copy7"${dis} title="สร้างแผนใหม่วันเดียวกันของสัปดาห์หน้า">ก๊อปไปสัปดาห์หน้า</button>
      <p class="pk-hint">${days.length>1?'หลายวัน: แผนแรกไปวันที่เลือก แผนอื่นเลื่อนตามจำนวนวันเท่ากัน · ':''}ก๊อป = แผนใหม่สถานะวางแผน ไม่มีสรุปงาน เอกสาร ไฟล์แนบ และรายการเครื่อง</p>`}
  if(tab==='status'){const st=can('status')||S.canWrite;
    return `${st?`<div class="pk-grp"><span class="pk-lb">สถานะ</span><div class="pk-seg" role="radiogroup" aria-label="สถานะใหม่">${[['postponed','🔁 เลื่อน'],['cancelled','⛔ ยกเลิก']].map(([s,l])=>`<label><input type="radio" name="pk-st" data-pk="st" value="${s}"${PK.st===s?' checked':''}><span>${l}</span></label>`).join('')}</div>
      <input type="text" id="pkWhy" data-pk="why" maxlength="600" value="${esc(PK.why)}" placeholder="เหตุผล (ใช้กับทุกแผน) เช่น ลูกค้าขอเลื่อน · ไลน์ผลิตยังไม่หยุด" aria-label="เหตุผล"${n?'':' disabled'}>
      <button type="button" class="btn sm primary" data-action="pick-status"${dis}>บันทึกสถานะ</button></div>`:''}
      ${S.canWrite?`<div class="pk-grp"><span class="pk-lb">ช่วงเวลา</span><select id="pkPer" data-pk="per" aria-label="ช่วงเวลาใหม่"${n?'':' disabled'}>${PERIODS.map(p=>`<option value="${p.id}"${PK.per===p.id?' selected':''}>${esc(p.name)}</option>`).join('')}</select>
      <button type="button" class="btn sm" data-action="pick-period"${dis}>เปลี่ยนช่วงเวลา</button></div>`:''}
      <p class="pk-hint">“เสร็จแล้ว” ต้องสรุปงานทีละแผนในหน้าแผนงาน · แผนลา / ประเภทระบบ / เสร็จแล้ว ไม่ถูกเปลี่ยนสถานะ</p>`}
  if(tab==='team'){
    const staff=S.staff.filter(s=>s.active!==false).sort((a,b)=>teamRank(a)-teamRank(b)||roleRank(a)-roleRank(b)||sortPeople(a,b));
    const grp=TEAMS.map(t=>t.id).concat(['']).map(id=>({id,l:staff.filter(s=>teamOf(s)===id)})).filter(g=>g.l.length);
    const cars=vehicles().filter(r=>r.active!==false);
    return `<div class="pk-grp"><span class="pk-lb">Team Service</span><select id="pkWho" data-pk="who" aria-label="พนักงาน"${n?'':' disabled'}><option value="">— เลือกพนักงาน —</option>${grp.map(g=>`<optgroup label="${esc(teamName(g.id)||'ยังไม่ตั้งทีม')}">${g.l.map(s=>`<option value="${esc(s.id)}"${PK.who===s.id?' selected':''}>${esc(s.name)}${s.role?' · '+esc(s.role):''}</option>`).join('')}</optgroup>`).join('')}</select>
      <button type="button" class="btn sm primary" data-action="pick-addp"${dis}>+ เพิ่มเข้าทุกแผน</button><button type="button" class="btn sm" data-action="pick-delp"${dis}>− เอาออกจากทุกแผน</button></div>
      <div class="pk-grp"><span class="pk-lb">รถแผนก</span><select id="pkCar" data-pk="car" aria-label="รถแผนก"${n?'':' disabled'}><option value="">— ไม่ใช้รถแผนก (ล้างรถ) —</option>${cars.map(r=>`<option value="${esc(r.name)}"${PK.car===r.name?' selected':''}>${esc(r.name)}${r.code?' · '+esc(r.code):''}</option>`).join('')}</select>
      <button type="button" class="btn sm" data-action="pick-car"${dis}>ใช้กับทุกแผน</button></div>
      <p class="pk-hint">ไม่รวมแผนลา · ถ้าคนหรือรถชนกับแผนอื่น ระบบจะบอกก่อนบันทึก · คำขอรถ GA ของแผนยังอยู่เหมือนเดิม</p>`}
  if(tab==='color')return `<div class="pk-color"><span>สีของแผนที่เลือก</span><div class="pc-pick${n?'':' off'}">${colorPickHtml(pickColorNow(list),'','data-pkc')}</div></div>`;
  if(tab==='send')return `<button type="button" class="btn sm primary" data-action="pick-line"${n?'':' disabled'}>คัดลอกส่ง LINE</button>
    <button type="button" class="btn sm" data-action="pick-print"${n?'':' disabled'}>พิมพ์ / PDF</button>
    <button type="button" class="btn sm" data-action="pick-xlsx"${n?'':' disabled'}>Excel</button>
    <p class="pk-hint">เฉพาะ ${n} แผนที่เลือก (A3 แนวนอน · Excel มีสรุปรายคนของแผนที่เลือก)</p>`;
  return '';
}
/* the colour the picked plans share ('' = all ตาม Plan No.), or null when they differ / none is picked */
function pickColorNow(list){const l=list.filter(t=>!isLeave(t));if(!l.length)return null;const c=ownColor(l[0]);return l.every(t=>ownColor(t)===c)?c:null}
/* เปลี่ยนสีหลายแผน (user, 9 Oct 2026): the colour goes to every picked plan at once ('' = back to ตาม Plan No.);
   leave stays grey; the selection is kept so the change shows on the ticked cards */
async function recolorPicked(c){
  if(!S.canWrite)return;const color=/^#[0-9a-f]{6}$/i.test(c||'')?String(c).toLowerCase():'';
  const all=pickedTasks();if(!all.length){toast('ติ๊กเลือกแผนก่อน');return}
  const list=all.filter(t=>!isLeave(t)&&ownColor(t)!==color);if(!list.length)return;
  const r=await pkWrite(list,()=>({color}));if(r.ok)noteRecentColor(color);
  toast(`${color?'เปลี่ยนสี':'ใช้สีตาม Plan No.'} ${r.ok} แผนแล้ว${all.some(isLeave)?' · แผนลาใช้สีเทาเสมอ':''}`);
}
document.addEventListener('click',e=>{const s=e.target.closest('#pickBar [data-pkc]');if(s)recolorPicked(s.dataset.pkc)});
document.addEventListener('change',e=>{if(e.target.matches&&e.target.matches('#pickBar [data-pkc-custom]'))recolorPicked(e.target.value)});
/* the bar's fields keep their values in PK */
['input','change'].forEach(ev=>document.addEventListener(ev,e=>{const f=e.target.closest&&e.target.closest('#pickBar [data-pk]');if(!f)return;if(f.type==='radio'&&!f.checked)return;PK[f.dataset.pk]=f.value}));

/* one write per plan (fn(t) → changes, or null to leave it); the board redraws once at the end */
async function pkWrite(list,fn){
  let ok=0,fail=0;PK.busy=true;S.bulk=true;
  try{for(const t of list){const ch=fn(t);if(!ch)continue;
    try{await Store.update('tasks',t.id,Object.assign({},ch,meta()));ok++;flashIds.add(t.id)}catch(err){fail++;toast(errText(err));noteWriteError(err);break}}}
  finally{PK.busy=false;S.bulk=false;invalidate();if(!db)localPublish();else render()}
  return {ok,fail};
}
/* "· 3 แผน: · 2 ธ.ค. PN-… · …" for confirms */
const pkNames=(l,max)=>l.slice(0,max||6).map(t=>`· ${fmtShort(parseD(t.date))} ${t.planNo||typeLabel(t)}${t.customer?' · '+t.customer:''}`).join('\n')+(l.length>(max||6)?`\n… และอีก ${l.length-(max||6)} แผน`:'');
/* clashes the changed plans would have (pool = the week with the changes in), as lines for the confirm */
function pkClashLines(changed,pool){
  const m=new Map(changed.map(t=>[t.id,t]));const all=pool.map(t=>m.get(t.id)||t).concat(changed.filter(t=>!pool.some(p=>p.id===t.id)));
  const out=[];changed.forEach(t=>{const c=conflictsFor(t,all);if(c.length)out.push(`⚠ ${fmtShort(parseD(t.date))} ${t.planNo||typeLabel(t)} → ${confLabel(c)}`)});
  return out;
}

/* ---------- ย้าย / ก๊อป ---------- */
const pkShift=to=>{const base=pickedTasks().map(t=>t.date).sort()[0];return Math.round((parseD(to)-parseD(base))/864e5)};
async function movePicked(){
  if(!S.canWrite)return;const list=pickedTasks();const to=($('#pkDate')||{}).value;
  if(!list.length)return;if(!to){toast('เลือกวันที่จะย้ายไป');return}
  const shift=pkShift(to);
  if(!shift){toast('แผนที่เลือกอยู่วันนั้นแล้ว');return}
  const many=new Set(list.map(t=>t.date)).size>1;
  if(!await askConfirm('ย้ายแผนงาน?',`ย้าย ${list.length} แผน${many?` เลื่อน${shift>0?'ไป':'ย้อน'} ${Math.abs(shift)} วัน (คงระยะห่างเดิม)`:` ไปวัน${TH_DAY_FULL[parseD(to).getDay()]} ${fmtShort(parseD(to))} ${be(parseD(to))}`}\nช่วงเวลา ทีม และรายละเอียดเหมือนเดิม`,'ย้าย'))return;
  let ok=0;const moved=[];
  for(const t of list){const date=ymd(addDays(parseD(t.date),shift));
    try{await Store.update('tasks',t.id,Object.assign({date},meta()));ok++;moved.push(t.id);flashIds.add(t.id)}catch(err){toast(errText(err));noteWriteError(err);break}}
  S.picked.clear();
  const wk=mondayOf(parseD(to));if(ymd(wk)!==ymd(S.week)){S.week=wk;if(typeof subscribeWeek==='function')subscribeWeek()}
  S.anim='view';render();
  const conf=allConflicts();const clash=moved.filter(id=>conf.has(id)).length;
  toast(`ย้าย ${ok} แผนแล้ว${ok<list.length?` (ไม่สำเร็จ ${list.length-ok})`:''}${clash?` · ⚠ จัดชน ${clash} แผน ตรวจที่การ์ด`:''}`);
}
/* a copy = a new plan (user, 3 Dec 2026: "คัดลอก / ทำซ้ำ … แผนเดิมยังอยู่"), reset like the form's ก๊อป (copyTo in task-form.js);
   attachments are left out — a copy sharing the original's photo / file ids would delete them with it */
const PK_DROP=['id','start','end','type','history','ncrId','gaCar','gaMore','gaCancel','gaRequestedAt','gaPlate','updatedBy'];
function pkCopyOf(t,date,now){
  const c=Object.assign({},t);PK_DROP.forEach(k=>delete c[k]);Object.keys(c).forEach(k=>{if(k[0]==='_')delete c[k]});
  return Object.assign(c,{date,status:'planned',statusNote:'',doneSum:'',doneBy:null,doneAt:'',doneTeam:[],doneGuests:[],doneIn:'',doneOut:'',doneAway:{},
    prep:(t.prep||[]).map(p=>({text:p.text,done:false})),calItems:[],insItems:[],reports:[],docNA:[],docTrack:{},cont:false,contNext:'',
    photoIds:[],fileIds:[],files:[],sample:false,createdAt:now,createdBy:S.me||null},meta());
}
async function copyPicked(next){
  if(!S.canWrite)return;const list=pickedTasks();if(!list.length)return;
  let shift=7;if(!next){const to=($('#pkDate')||{}).value;if(!to){toast('เลือกวันที่จะก๊อปไป');return}shift=pkShift(to);if(!shift){toast('เลือกวันอื่นที่ไม่ใช่วันเดิมของแผน');return}}
  const now=new Date().toISOString();const copies=list.slice().sort(byTime).map(t=>Object.assign(pkCopyOf(t,ymd(addDays(parseD(t.date),shift)),now),{id:newId('t')}));
  const ds=copies.map(c=>c.date).sort();let pool=S.tasks;
  try{pool=await Store.range('tasks',ds[0],ds[ds.length-1])}catch(e){}
  const cl=pkClashLines(copies,pool);const many=new Set(list.map(t=>t.date)).size>1;const to=parseD(ds[0]);
  if(!await askConfirm(`ก๊อป ${list.length} แผน?`,`${next?'ไปวันเดียวกันของสัปดาห์หน้า':many?`ไป${shift>0?'ข้างหน้า':'ย้อนหลัง'} ${Math.abs(shift)} วัน (คงระยะห่างเดิม)`:`ไปวัน${TH_DAY_FULL[to.getDay()]} ${fmtShort(to)} ${be(to)}`}\nแผนเดิมอยู่ที่เดิม · แผนใหม่เป็นสถานะวางแผน ไม่มีสรุปงาน เอกสาร ไฟล์แนบ และรายการเครื่อง${cl.length?`\n\n${cl.slice(0,6).join('\n')}${cl.length>6?`\n… และอีก ${cl.length-6} แผน`:''}\nบันทึกได้ แต่ควรปรับคนหรือรถก่อนแจกแผน`:''}`,cl.length?`ก๊อป (มีจัดชน ${cl.length})`:'ก๊อป'))return;
  let ok=0;PK.busy=true;S.bulk=true;
  try{for(const c of copies){const id=c.id;const d=Object.assign({},c);delete d.id;
    try{await Store.set('tasks',id,d);ok++;flashIds.add(id)}catch(err){toast(errText(err));noteWriteError(err);break}}}
  finally{PK.busy=false;S.bulk=false;invalidate()}
  S.picked.clear();
  const wk=mondayOf(to);if(ymd(wk)!==ymd(S.week)){S.week=wk;if(typeof subscribeWeek==='function')subscribeWeek()}
  if(!db)localPublish();S.anim='view';render();
  toast(`ก๊อป ${ok} แผนแล้ว${ok<copies.length?` (ไม่สำเร็จ ${copies.length-ok})`:''}${cl.length?` · ⚠ จัดชน ${cl.length} แผน ตรวจที่การ์ด`:''}`);
}

/* ---------- สถานะ / ช่วงเวลา ---------- */
async function statusPicked(){
  if(!(S.canWrite||can('status')))return;const list=pickedTasks();if(!list.length)return;
  const st=PK.st==='cancelled'?'cancelled':'postponed';const why=String(($('#pkWhy')||{}).value||PK.why||'').trim().slice(0,600);
  if(!why){toast('ใส่เหตุผลก่อน (ใช้กับทุกแผนที่เลือก)');const w=$('#pkWhy');if(w)w.focus();return}
  const skip=list.filter(t=>noStatus(t)||isLeave(t)||t.status==='done');const go=list.filter(t=>!skip.includes(t)&&!(t.status===st&&t.statusNote===why));
  if(!go.length){toast(skip.length?'แผนที่เลือกเปลี่ยนสถานะไม่ได้ (ลา / ประเภทระบบ / เสร็จแล้ว)':'แผนที่เลือกเป็นสถานะนี้อยู่แล้ว');return}
  const ga=go.filter(t=>t.needGA&&st==='cancelled').length;
  if(!await askConfirm(`${st==='cancelled'?'ยกเลิก':'เลื่อน'} ${go.length} แผน?`,`${pkNames(go)}\nเหตุผล: ${why}${skip.length?`\n\nไม่เปลี่ยน ${skip.length} แผน (ลา / ประเภทระบบ / เสร็จแล้ว)`:''}${ga?`\nยกเลิกคำขอรถ GA ${ga} แผนด้วย (GA เห็นว่าแผนกยกเลิกขอรถ)`:''}${st==='postponed'?'\nคนในแผนเลื่อนจะว่าง ไปช่วยงานอื่นได้':''}`,st==='cancelled'?'ยกเลิกแผน':'เลื่อนแผน'))return;
  const r=await pkWrite(go,()=>({status:st,statusNote:why,cont:false,contNext:''}));
  PK.why='';renderPickBar();
  toast(`บันทึก “${stTh(st)}” ${r.ok} แผนแล้ว${skip.length?` · ข้าม ${skip.length} แผน`:''}`);
}
async function periodPicked(){
  if(!S.canWrite)return;const list=pickedTasks();if(!list.length)return;const per=PERIOD[PK.per]?PK.per:'full';
  const go=list.filter(t=>periodOf(t)!==per);if(!go.length){toast(`แผนที่เลือกเป็น${PERIOD[per].name}อยู่แล้ว`);return}
  const cl=pkClashLines(go.map(t=>Object.assign({},t,{period:per})),S.tasks);
  if(!await askConfirm(`เปลี่ยนเป็น${PERIOD[per].name} ${go.length} แผน?`,`${pkNames(go)}${cl.length?`\n\n${cl.slice(0,6).join('\n')}`:''}`,cl.length?`เปลี่ยน (มีจัดชน ${cl.length})`:'เปลี่ยนช่วงเวลา'))return;
  const r=await pkWrite(go,()=>({period:per}));
  toast(`เปลี่ยนเป็น${PERIOD[per].name} ${r.ok} แผนแล้ว${cl.length?` · ⚠ จัดชน ${cl.length} แผน`:''}`);
}

/* ---------- ทีม / รถ ---------- */
async function personPicked(add){
  if(!S.canWrite)return;const list=pickedTasks();if(!list.length)return;const id=PK.who;const s=staffById(id);
  if(!s){toast('เลือกพนักงานก่อน');const w=$('#pkWho');if(w)w.focus();return}
  const work=list.filter(t=>!isLeave(t));const go=work.filter(t=>(t.staffIds||[]).includes(id)!==add);
  if(!go.length){toast(add?`${s.name} อยู่ในทุกแผนที่เลือกแล้ว`:`${s.name} ไม่ได้อยู่ในแผนที่เลือก`);return}
  const ch=t=>({staffIds:add?(t.staffIds||[]).concat([id]):(t.staffIds||[]).filter(x=>x!==id)});
  const cl=add?pkClashLines(go.map(t=>Object.assign({},t,ch(t))),S.tasks).filter(l=>l.includes(s.name)):[];
  const lv=list.length-work.length;
  if(!await askConfirm(`${add?'เพิ่ม':'เอา'} ${s.name} ${add?'เข้า':'ออกจาก'} ${go.length} แผน?`,`${pkNames(go)}${lv?`\n\nไม่รวมแผนลา ${lv} แผน`:''}${cl.length?`\n\n${cl.slice(0,6).join('\n')}${cl.length>6?`\n… และอีก ${cl.length-6} แผน`:''}`:''}`,cl.length?`เพิ่ม (มีจัดชน ${cl.length})`:add?'เพิ่มเข้าแผน':'เอาออก'))return;
  const r=await pkWrite(go,ch);
  toast(`${add?'เพิ่ม':'เอา'} ${s.name} ${add?'เข้า':'ออกจาก'} ${r.ok} แผนแล้ว${cl.length?` · ⚠ จัดชน ${cl.length} แผน ตรวจที่การ์ด`:''}`);
}
/* รถแผนก of every picked work plan = the chosen vehicle ('' = none); a GA request stays, an older GA plate kept in transport moves to gaPlate */
async function carPicked(){
  if(!S.canWrite)return;const list=pickedTasks();if(!list.length)return;const car=PK.car&&vehicles().some(r=>r.name===PK.car)?PK.car:'';
  const work=list.filter(t=>!isLeave(t));
  const ch=t=>{const o={transport:car};const lg=legacyGaPlate(t);if(lg)o.gaPlate=lg;if(t.transport===NO_CAR&&!t.selfDrive){o.carReason='';o.carNote=''}return o};
  const go=work.filter(t=>deptCars(t).join(', ')!==car||legacyGaPlate(t));
  if(!go.length){toast(car?`แผนที่เลือกใช้ ${car} อยู่แล้ว`:'แผนที่เลือกไม่มีรถแผนก');return}
  const cl=car?pkClashLines(go.map(t=>Object.assign({},t,ch(t))),S.tasks).filter(l=>l.includes('รถ')):[];
  const repl=go.filter(t=>deptCars(t).length&&deptCars(t).join(', ')!==car).length;
  if(!await askConfirm(car?`ใช้ ${car} กับ ${go.length} แผน?`:`ล้างรถแผนก ${go.length} แผน?`,`${pkNames(go)}${repl&&car?`\n\nแทนรถแผนกเดิม ${repl} แผน`:''}${cl.length?`\n\n${cl.slice(0,6).join('\n')}`:''}`,cl.length?`ใช้รถ (มีจัดชน ${cl.length})`:car?'ใช้รถคันนี้':'ล้างรถ'))return;
  const r=await pkWrite(go,ch);
  toast(`${car?`ใส่ ${car}`:'ล้างรถแผนก'} ${r.ok} แผนแล้ว${cl.length?` · ⚠ รถชน ${cl.length} แผน`:''}`);
}

/* ---------- ส่งต่อเฉพาะที่เลือก ---------- */
function pickLineParts(list){
  const l=list.slice().sort(byTime);const days=[...new Set(l.map(t=>t.date))];const a=parseD(days[0]),b=parseD(days[days.length-1]);
  const jobs=l.filter(t=>!isLeave(t));const lv=l.filter(isLeave);
  const head=[`📋 แผนงานที่เลือก BU1 Lab${scopeName()?' · '+scopeName():''}`,days.length===1?`🗓️ วัน${TH_DAY_FULL[a.getDay()]}ที่ ${fmtShort(a)} ${be(a)} · ${jobs.length} งาน`:`🗓️ ${fmtShort(a)} – ${fmtShort(b)} ${be(b)} · ${days.length} วัน · ${jobs.length} งาน`];
  const blocks=jobs.map((t,i)=>{const d=parseD(t.date);return [`${i+1}) ${days.length>1?`${TH_DAY[d.getDay()]} ${fmtShort(d)} · `:''}${LINE_PERIOD[periodOf(t)]||pName(t)} · ${typeLabel(t)}${t.planNo?' · '+t.planNo:''}`,...jobLines(t,false)].join('\n')});
  if(lv.length)blocks.push(['🏖️ ลา :',...lv.map(t=>`- ${teamNames(t).join(', ')} (${days.length>1?fmtShort(parseD(t.date))+' ':''}${LINE_PERIOD[periodOf(t)]||pName(t)})`)].join('\n'));
  return lineSplit(head,blocks);
}
function linePicked(){
  const list=pickedTasks();if(!list.length)return;const parts=pickLineParts(list);
  if(parts.length===1){copyText(parts[0],`คัดลอก ${list.length} แผนที่เลือกแล้ว วางใน LINE ได้เลย`);return}
  copyPartsAsk(parts,`${list.length} แผนที่เลือก`,p=>{const n=(p.match(/^\d+\) /gm)||[]).length;return n?`${n} งาน · `:''});
}

/* ---------- ลบ ---------- */
async function deletePicked(){
  if(!can('del'))return;const list=pickedTasks();if(!list.length)return;
  if(!await askConfirm(`ลบ ${list.length} แผนงาน?`,`${pkNames(list,8)}\nลบแล้วกู้คืนไม่ได้ (ระบบเก็บบันทึกการลบไว้ตาม ISO 9001)`,`ลบ ${list.length} แผน`))return;
  let ok=0;const pids=[],fids=[];
  for(const t of list){
    try{await Store.del('tasks',t.id);known.delete(t.id);ok++;pids.push(...(t.photoIds||[]));fids.push(...(t.fileIds||[]),...reportsOf(t).map(f=>f.id))}
    catch(err){toast(errText(err));noteWriteError(err);break}}
  S.picked.clear();S.anim='view';render();
  if(pids.length)cleanupPhotos(pids);if(fids.length)cleanupFiles(fids);
  toast(`ลบ ${ok} แผนแล้ว${ok<list.length?` (ไม่สำเร็จ ${list.length-ok})`:''}`);
}
document.addEventListener('click',e=>{
  const tb=e.target.closest('#pickBar [data-pk-tab]');if(tb){PK.tab=tb.dataset.pkTab;renderPickBar();const n=$(`#pickBar [data-pk-tab="${PK.tab}"]`);if(n)n.focus();return}
  const pd=e.target.closest('[data-pick-day]');if(pd){e.preventDefault();e.stopPropagation();pickDay(pd.dataset.pickDay);return}
  const a=e.target.closest('[data-action^="pick-"]');if(!a)return;
  const act=a.dataset.action;
  if(PK.busy&&act!=='pick-mode')return;
  if(act==='pick-mode'){setPickMode(!S.pickMode);return}
  if(act==='pick-all'){pkPool().forEach(t=>S.picked.add(t.id));render();return}
  if(act==='pick-pn'){const l=pkSamePn();l.forEach(t=>S.picked.add(t.id));render();if(l.length)toast(`เลือกเพิ่ม ${l.length} แผนที่มี Plan No. เดียวกัน`);return}
  if(act==='pick-none'){S.picked.clear();render();return}
  if(act==='pick-move'){movePicked();return}
  if(act==='pick-copy'){copyPicked(false);return}
  if(act==='pick-copy7'){copyPicked(true);return}
  if(act==='pick-status'){statusPicked();return}
  if(act==='pick-period'){periodPicked();return}
  if(act==='pick-addp'){personPicked(true);return}
  if(act==='pick-delp'){personPicked(false);return}
  if(act==='pick-car'){carPicked();return}
  if(act==='pick-line'){linePicked();return}
  if(act==='pick-print'){const l=pickedTasks();if(l.length)exportReport(l);return}
  if(act==='pick-xlsx'){const l=pickedTasks();if(l.length)exportXlsx(a,l);return}
  if(act==='pick-del'){deletePicked();return}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.pickMode&&!document.querySelector('dialog[open]')&&!(e.target.closest&&e.target.closest('#pickBar')&&isTyping(e.target)))setPickMode(false)});
