'use strict';
/* BU1 Weekly Plan · render loop, sidebar, filter bar, banners, week bar, shared UI bits */
/* ---------- render ---------- */
let pendingRender=false;
const PAGES={
  plan:['Weekly Plan Onsite',''],/* renamed (user, 1 Dec 2026) */
  my:['งานของฉัน','สิ่งที่ต้องทำตอนนี้ แผนงาน ใบรับคำร้องขอรับบริการสอบเทียบ Check Sheet และการแจ้งเตือนของคุณ ตามสิทธิ์ของบัญชีนี้'],
  safety:['Safety Training','บัตรเข้าพื้นที่ของทีม คำขออบรม บันทึกอบรมย้อนหลัง และเอกสาร · ข้อมูลจากระบบ Safety ของบริษัท'],
  jobs:['ใบรับคำร้องขอรับบริการสอบเทียบ','FLS-F-018 · Sale ส่งคำร้อง (ออก PN-YY-NNNN + ส่งเข้า Master Plan ทันที) → Planner รับงาน → ลงแผนรายวัน · ทุกขั้นตอนบันทึกวัน-เวลา และบอกสถานะ Delay / On Process / Timely'],
  checks:['Check Sheet','QC LAB · Data Flow Meter · Remove-Reinstall · Service Report — ทำทีละหัวข้อ (ลงชื่อและเวลาให้เอง) → ยืนยันเสร็จ'],
  lab:['Lab','บอร์ดเครื่องใน Lab ราย JOB No. · กำหนดส่ง Report / Certificate · ทะเบียนเครื่องมือมาตรฐาน (ISO/IEC 17025)'],
  booking:['Booking Plan','ภาพรวมแผนงานทุกสัปดาห์ในตารางเดียว · กรองด้วย drop down · กดแถวเพื่อเปิดแผน (ส่งคำร้องที่หน้าใบรับคำร้องขอรับบริการสอบเทียบ แก้แผนที่ Weekly Plan)'],
  odoc:['ติดตามเอกสาร Onsite','Status Update เอกสาร Onsite · งานหน้างานจาก Weekly Plan · กำหนดส่ง (Final Date) นับเป็นวันทำงาน จ.–ศ. · Service Report · ส่ง QC · Config Flow com · Draft + Report · Back up · ส่งใบรับงาน'],
  gareq:['จัดรถรายวัน','คำขอรถส่วนกลาง GA ของวันที่เลือก เรียงตามเวลารถออก · คัดลอกส่ง LINE · พิมพ์ใบจ่ายรถ · จัดรถในแอป GA Fleet'],
  gasum:['สรุปการใช้รถ','คำขอรถ GA ของสัปดาห์ / เดือน · รถแต่ละทะเบียน คนขับ รูปแบบ ปลายทาง และรายวัน'],
  mrep:['รายงานแผนตอนเช้า','ใครรายงานแผนของวันแล้ว ใครช้า ใครไม่รายงาน ใครไม่เข้าประชุมเช้า แยกตามทีม · สรุปรายเดือนรายคน / รายทีมสำหรับประเมินวินัย (เห็นเฉพาะผู้ดูแลระบบและผู้วางแผน)'],
  mplan:['Master Plan','แผนรายเดือน Flow Meter และ Instrument ในตารางเดียว · ใบรับคำร้องที่ Sale ส่งเข้ามาเองตาม PN · กรอกและแก้ที่นี่ · นำเข้า / ส่งออก Excel และ PDF'],
  mplanins:['Master Plan','แผนรายเดือน Flow Meter และ Instrument ในตารางเดียว'],
  wsheet:['Weekly Cal / Ins','เครื่อง Flow Meter / Instrument ของสัปดาห์ จากแผนงาน + Master Plan (ใบรับคำร้อง) · กรองได้ · แก้ JOB No. / Location Cal / Lab / ผล ในตารางได้ทันที · เปลี่ยนสัปดาห์ที่แถบด้านบน'],
  people:['สรุปรายคนรายวัน','ช่วงเวลาของงานแรกและงานสุดท้าย จำนวนงาน และใครว่างในแต่ละวัน ติ๊กชื่อเพื่อลงแผนให้หลายคนพร้อมกัน'],
  projects:['แผนกำลังคนโปรเจกต์ยาว','ใส่ชื่องาน จำนวนคน และช่วงวันที่ ระบบรวมจำนวนคนที่ต้องใช้ต่อวันทั้งเดือน แล้วเทียบกับคนที่มี'],
  search:['ค้นหางานย้อนหลัง','ค้นด้วย Plan No. ชื่อลูกค้า หรือชื่อพนักงาน จากแผนทุกสัปดาห์'],
  ncr:['NCR · งานไม่สำเร็จ','บันทึกงานที่ไม่สำเร็จ (Non-Conformance Report) สาเหตุ การแก้ไข และติดตามจนปิด NCR'],
  dash:['Dashboard','รายงานผลการปฏิบัติงาน รายสัปดาห์ รายเดือน รายไตรมาส และรายปี'],
  settings:['ข้อมูลหลัก (Master Data)','แก้ที่นี่ที่เดียว ตัวเลือกในแผนงานทุกสัปดาห์จะเปลี่ยนตามทันที'],
  help:['วิธีใช้งาน','คู่มือสั้นสำหรับทีม BU1 Lab'],
};
const VIEW_FN=()=>({plan:renderPlan,my:renderMy,jobs:renderJobs,checks:renderChecks,lab:renderLab,booking:renderBooking,odoc:renderOdoc,mrep:renderMrep,gareq:renderGareq,gasum:renderGasum,mplan:renderMp,mplanins:renderMp,wsheet:renderWsheet,safety:renderSafety,people:renderPeople,projects:renderProjects,search:renderSearch,dash:renderDash,ncr:renderNcr,settings:renderSettings,help:renderHelp});
function render(){
  if(typeof labsSync==='function')labsSync();/* Lab list from ข้อมูลหลัก › Lab (v4.94.0) */
  /* GA level (user, 30 Oct 2026; redone 2 Nov 2026): only GA_VIEWS, first page จัดรถรายวัน (js/features/ga-requests.js) */
  {const ga=typeof isGA==='function'&&isGA();document.body.classList.toggle('role-ga',ga);if(ga){gqPfOnce();if(!GA_VIEWS.has(S.view))S.view='gareq'}else if(S.level&&GA_ONLY.has(S.view)){S.view='plan';rememberView('plan')}}/* จัดรถรายวัน / สรุปการใช้รถ are GA's pages only */
  /* one Master Plan page for both kinds (v4.83.0): the older Instrument page id (links, notices, a remembered view) opens it filtered to Instrument */
  if(S.view==='mplanins'){S.view='mplan';if(typeof rememberView==='function')rememberView('mplan')}
  const sv=S.view;
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.view===sv)));
  document.body.dataset.page=S.view;document.body.classList.toggle('is-planner',typeof isPlanner==='function'&&isPlanner());/* รายงานแผนตอนเช้า: menu for admin / Planner only *//* page-specific phone layout (css/compact.css, "Weekly Plan on phones") */
  {const mb=document.querySelector('.bn-more');if(mb)mb.classList.toggle('on',!!document.querySelector(`#bnSheet [data-view="${sv}"]`))}
  const pg=PAGES[S.view];$('#pageTitle').textContent=pg[0];$('#pageSub').textContent=pg[1];renderPageTip();
  renderSync();renderBanners();renderLineBar();renderWeekbar();renderPlanbar();renderChips();renderActions();renderAccountCard();moveInd();
  updateSelbar();
  if($('#dlg').open)renderTrGrid();/* vehicle list may have changed (e.g. a car just added) */
  const main=$('#view');const ae=document.activeElement;
  if(ae&&main.contains(ae)&&isTyping(ae)){pendingRender=true;return}
  pendingRender=false;
  const ready=!notReady();const anim=ready&&!reduceMotion()?S.anim:null;
  const sc=main.querySelector('.scroll-x');const sl=sc?sc.scrollLeft:0;const st=sc?sc.scrollTop:0;
  main.className=anim?'anim-'+anim:'';
  main.innerHTML=VIEW_FN()[S.view]();
  if(S.view==='plan')planStick();
  renderDateDock();
  const sc2=main.querySelector('.scroll-x');if(sc2&&!anim){sc2.scrollLeft=sl;sc2.scrollTop=st}
  if(S.view==='search')fillSearch();
  if(S.view==='booking')fillBooking();
  if(S.view==='safety')fillSafety();
  if(S.view==='settings'){filterMd();const on=main.querySelector('.md-list .md-item[aria-selected="true"]');if(on&&window.innerWidth<=760){const p=on.parentElement;p.scrollLeft=on.offsetLeft-(p.clientWidth-on.offsetWidth)/2}}/* phones: the topics are one sliding row */
  if(S.view==='people')syncRowPicks();
  if(S.view==='ncr')fillNcrTable();
  if(S.view==='jobs')fillJobs();
  if(S.view==='checks')fillChecks();
  csBadge();/* Check Sheet waiting for this approver */
  jbBadge();/* ใบรับคำร้องขอรับบริการสอบเทียบ waiting for the Planner */
  if(typeof mpInBadge==='function')mpInBadge();/* Master Plan: ใบรับคำร้องเข้ามาใหม่ waiting for รับทราบ (js/features/mp-jobs.js) */
  if(typeof labBadge==='function')labBadge();/* Lab: Report เลยกำหนด + เครื่องมือมาตรฐานหมดอายุ (js/features/lab.js) */
  if(typeof gqBadge==='function')gqBadge();/* GA: requests still waiting for a car today / tomorrow */
  if(S.view==='mplan')fillMp();else if(S.mpKey)mpStop();/* the Master Plan month is read live only while it is open */
  {const b=$('#ncrBadge');if(b){const n=S.ncr.filter(x=>x.state!=='closed').length;b.hidden=!n;b.textContent=n}}
  ntfBadges();ntfSoon();/* การแจ้งเตือน: look again shortly after the data changed (js/features/notify.js) */
  {const on=main.querySelector('.pd-strip.scroll .pd-day.on');if(on){const p=on.parentElement;p.scrollLeft=on.offsetLeft-(p.clientWidth-on.offsetWidth)/2}}
  if(ready){if(anim&&(S.view==='dash'||S.view==='plan'))countUp(main);S.anim=null;flashIds.clear()}
  if(typeof deepLinkTry==='function')deepLinkTry();/* a scanned QR link (?cs= / ?job= / ?pn=) opens its document once ready (js/features/qr.js) */
  if(typeof aaSync==='function')aaSync();/* ถาม AI panel (js/features/ai-ask.js; off unless BU1_CONFIG.aiAskUrl) */
  if(typeof qaSync==='function')qaSync();/* ⚡ ถามด่วน floating button (js/features/quick-ask.js) */
}
/* sidebar: one highlight that glides to the active page */
function moveInd(){
  const ind=$('#sbInd');if(!ind)return;
  const b=document.querySelector('.sb-nav button[aria-selected="true"]');
  if(!b||!b.offsetHeight){ind.style.opacity='0';return}
  ind.style.opacity='1';ind.style.height=b.offsetHeight+'px';ind.style.transform=`translateY(${b.offsetTop}px)`;
}
/* the menu items share the sidebar height, so they move when it changes (the company logo loading, the window height) */
if(window.ResizeObserver){const nav=document.querySelector('.side>.sb-nav');if(nav)new ResizeObserver(()=>moveInd()).observe(nav)}
window.addEventListener('resize',moveInd);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(moveInd);
function countUp(root){
  root.querySelectorAll('[data-n]').forEach(el=>{
    const to=Number(el.dataset.n);if(!(to>0))return;const t0=performance.now();
    const step=now=>{const p=Math.max(0,Math.min(1,(now-t0)/750));/* a frame can be stamped before t0 */const e=1-Math.pow(1-p,3);el.textContent=Math.round(to*e).toLocaleString('th-TH');if(p<1)requestAnimationFrame(step)};
    requestAnimationFrame(step);
  });
}
function isTyping(el){return el.tagName==='TEXTAREA'||el.tagName==='SELECT'||(el.tagName==='INPUT'&&!/^(checkbox|radio|button|submit|color)$/.test(el.type))}
/* a held-back redraw runs after the mouse / finger is released, so a button pressed right after typing is not swapped out mid-click */
let ptrDown=false;
document.addEventListener('pointerdown',()=>{ptrDown=true},true);
['pointerup','pointercancel'].forEach(k=>document.addEventListener(k,()=>setTimeout(()=>{ptrDown=false},0),true));
function afterPointer(fn){const go=()=>{if(ptrDown){setTimeout(go,120);return}fn()};setTimeout(go,0)}
document.addEventListener('focusout',()=>{if(pendingRender)afterPointer(()=>{const ae=document.activeElement;if(pendingRender&&(!ae||!$('#view').contains(ae)||!isTyping(ae)))render()})});
/* redraw a part of the page without losing what is being typed there (user, 21 Oct 2026: "กล่องข้อความ … ไม่ให้เด้งออกเวลาพิมพ์หรือแก้ไข"):
   text fields (by id) that differ from what was drawn keep their text, the focused one keeps focus + caret, scroll boxes keep their place.
   keep=false (a different record) just draws. */
function keepTyping(root,draw,keep){
  if(!root||keep===false){draw();return}
  const ae=document.activeElement;const vals=[];
  root.querySelectorAll('textarea[id],input[id]').forEach(el=>{if((el.tagName==='TEXTAREA'||isTyping(el))&&el.value!==el.defaultValue)vals.push([el.id,el.value])});
  const foc=ae&&root.contains(ae)&&ae.id&&isTyping(ae)&&ae.tagName!=='SELECT'?{id:ae.id,s:ae.selectionStart,e:ae.selectionEnd,t:ae.scrollTop}:null;
  const scr=[];for(let p=root;p&&p!==document.documentElement;p=p.parentElement)if(p.scrollTop)scr.push([p,p.scrollTop]);
  draw();
  vals.forEach(([id,v])=>{const el=document.getElementById(id);if(el&&root.contains(el)&&el.value!==v)el.value=v});
  scr.forEach(([p,t])=>{p.scrollTop=t});
  if(foc){const el=document.getElementById(foc.id);if(el&&root.contains(el)){el.focus({preventScroll:true});try{el.setSelectionRange(foc.s,foc.e)}catch(e){}el.scrollTop=foc.t}}
}
const notReady=()=>S.mode==='connecting'||(S.mode==='live'&&(!S.staffReady||!S.resReady||!S.tasksReady||!S.cfgReady));

let pfTypeHtml='',pfStaffHtml='';
function renderPlanbar(){
  const bar=$('#planbar');const show=(S.view==='plan'||S.view==='people')&&!notReady();bar.hidden=!show;if(!show)return;
  const isPlan=S.view==='plan';
  $('#pf-type').hidden=true;$('#pf-availWrap').hidden=!isPlan;$('#pf-avail').checked=S.showAvail;$('#pf-by').hidden=!isPlan;$('#pf-mode').hidden=!(isPlan||S.view==='people')||isPhoneW();$('#pf-mode-'+(planDayMode()?'day':'week')).checked=true;{const r=$('#pf-by-'+S.pf.by);if(r)r.checked=true}$('#pf-staff').hidden=!isPlan;$('#pf-busyWrap').hidden=isPlan;
  $('#pf-q').placeholder=isPlan?'ค้นหาในแผน: Plan No. ลูกค้า สถานที่ รายละเอียด':'ค้นหาชื่อ หรือตำแหน่ง';
  if(document.activeElement!==$('#pf-q'))$('#pf-q').value=S.pf.q;
  if(isPlan){
    const th=`<option value="">ทุกหัวข้องาน</option>`+jobTypes().map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
    if(th!==pfTypeHtml){$('#pf-type').innerHTML=th;pfTypeHtml=th}$('#pf-type').value=S.pf.type;
    const sh=`<option value="">ทุกคน</option>`+S.staff.slice().sort(sortPeople).map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
    if(sh!==pfStaffHtml){$('#pf-staff').innerHTML=sh;pfStaffHtml=sh}$('#pf-staff').value=S.pf.staff;
  }else $('#pf-busy').checked=S.pf.busy;
}
function updateSelbar(){
  const bar=$('#selbar');const ids=[...S.sel].filter(id=>staffById(id));
  if(ids.length!==S.sel.size)S.sel=new Set(ids);
  const show=ids.length>0&&S.view==='people'&&S.canWrite;bar.hidden=!show;if(!show)return;
  $('#selN').textContent=ids.length;$('#selNames').textContent=ids.map(staffName).join(', ');
}
function syncRowPicks(){
  /* the week table has a row per person; the daily list (phone / tablet) a .pp-row card */
  document.querySelectorAll('#view [data-row-pick]').forEach(cb=>{const on=S.sel.has(cb.dataset.rowPick);cb.checked=on;const r=cb.closest('tr,.pp-row');if(r)r.classList.toggle('picked',on)});
  document.querySelectorAll('#view [data-team-pick]').forEach(cb=>{const ids=cb.dataset.teamPick.split(',').filter(Boolean);const n=ids.filter(i=>S.sel.has(i)).length;cb.checked=n>0&&n===ids.length;cb.indeterminate=n>0&&n<ids.length});
  updateSelbar();
}
function renderSync(){
  const el=$('#sync');const m=S.mode;
  el.className='sync'+(m==='live'?' live':m==='error'?' err':'');
  el.title=m==='live'&&S.syncAt?`ข้อมูลอัปเดตเองทุก 20 วินาที และทันทีเมื่อกลับมาที่หน้านี้ · ตรวจล่าสุด ${S.syncAt.toLocaleTimeString('th-TH')}`:'';
  el.querySelector('span').textContent=m==='live'?'ออนไลน์ · อัปเดตอัตโนมัติ':m==='local'?'ออฟไลน์ · ไม่บันทึก':m==='error'?'การเชื่อมต่อขาด':'กำลังเชื่อมต่อ…';
}
function renderBanners(){
  const b=[];
  if(S.mode==='local')b.push(`<div class="banner warn"><b>โหมดตัวอย่างในเครื่อง</b> ข้อมูลที่แก้ในหน้านี้จะหายเมื่อปิดหน้า และไม่แชร์ให้ทีม เปิดหน้านี้ผ่านลิงก์ claude.ai เพื่อใช้ฐานข้อมูลร่วมกัน</div>`);
  if(S.mode==='error')b.push(`<div class="banner err"><b>การเชื่อมต่อฐานข้อมูลขาด</b> ${S.backend==='supabase'?'ระบบกำลังลองเชื่อมต่อใหม่อัตโนมัติ':'โหลดหน้าใหม่เพื่อเชื่อมต่ออีกครั้ง'} ข้อมูลที่แสดงอยู่อาจไม่เป็นปัจจุบัน</div>`);
  if(S.writeFail)b.push(`<div class="banner err"><b>บันทึกล่าสุดไม่สำเร็จ</b> ข้อมูลที่เพิ่งแก้ยังไม่ถึงฐานข้อมูลกลาง (${esc(String(S.writeFail.msg||'').slice(0,160))}) · ตรวจการเชื่อมต่อแล้วบันทึกอีกครั้ง แถบนี้จะหายเมื่อบันทึกสำเร็จ</div>`);
  if(S.backend==='supabase'&&S.mode==='live'&&isReadOnly())b.push(`<div class="banner warn"><b>โหมดอ่านอย่างเดียว · ทดสอบเทียบข้อมูล</b> แสดงข้อมูล BU1 จริงจากฐานข้อมูลกลาง (ชุดเดียวกับแอป BU1 ตัวเก่า) แต่ยังไม่บันทึกอะไรลงไป เปิดสัปดาห์เดียวกันในแอปเก่าแล้วเทียบจำนวนงาน คน และรถ</div>`);
  else if(!S.canWrite&&!(typeof isGA==='function'&&isGA())){/* GA's pages are its own: no "ดูได้อย่างเดียว" banner (user, 30 Oct 2026) */
    if(S.backend==='supabase'){const L=levelOf(S.level)||levelOf('viewer');
      b.push(`<div class="banner"><b>${esc(L.th)} (${L.en})</b> ${esc(L.desc)}${L.perm.edit?' · ตอนนี้ฐานข้อมูลปฏิเสธการบันทึก ติดต่อผู้ดูแลระบบ':' · ต้องการสิทธิ์เพิ่ม ติดต่อผู้ดูแลระบบของแผนก'}</div>`)}
    else b.push(`<div class="banner"><b>ดูได้อย่างเดียว</b> บัญชีนี้ยังไม่มีสิทธิ์แก้ไข ขอสิทธิ์ Contributor หรือ Editor จากเจ้าของหน้านี้</div>`);
  }
  const hasSample=S.staff.some(x=>x.sample)||S.resources.some(x=>x.sample)||S.tasks.some(x=>x.sample)||S.projects.some(x=>x.sample);
  if(hasSample&&S.mode==='live'&&S.view!=='help')b.push(`<div class="banner"><b>มีข้อมูลตัวอย่างอยู่ในระบบ</b> ใส่รายชื่อพนักงาน รถ และ Sale จริงที่หน้าข้อมูลหลัก แล้วลบข้อมูลตัวอย่างออก <button type="button" class="lnk" data-go="settings">ไปที่ข้อมูลหลัก</button> <button type="button" class="lnk" data-go="help">อ่านวิธีใช้</button></div>`);
  $('#banners').innerHTML=b.join('');
}
let wkExportHtml=null;
function renderWeekbar(){
  const show=S.view==='people'||(S.view==='odoc'/* wsheet has its own week ‹ › in its bar since v4.73.0 */&&odTab()==='week')||(S.view==='dash'&&S.dash.mode==='week');
  $('#weekbar').hidden=!show;$('#btnAddTop').hidden=!S.canWrite||S.view==='safety'||S.view==='jobs';/* Safety has its own "+ ขออบรม", ใบรับคำร้องขอรับบริการสอบเทียบ its "+ ใบรับคำร้องใหม่" */
  if(!show)return;
  const last=addDays(S.week,6);
  $('#wkTitle').textContent=weekName(S.week);
  $('#wkRange').textContent=`จันทร์ ${fmtShort(S.week)} – อาทิตย์ ${fmtShort(last)} ${be(last)}`;
  const jump=$('#wkJump');if(document.activeElement!==jump)jump.value=ymd(S.week);
  $('#optSun').checked=S.showSun;
  const sunKey=ymd(last);const sunN=S.showSun?0:S.tasks.filter(t=>t.date===sunKey).length;
  $('#sunHint').textContent=sunN?`มีแผนวันอาทิตย์ ${sunN} แผน ซ่อนอยู่ (เปิดวันอาทิตย์เพื่อดู)`:'';
  const st=$('#wkStats');
  if(notReady())st.innerHTML='';
  else{
    const tasks=shownTasks().filter(isWorking);const jobs=tasks.filter(t=>!isLeave(t));const conf=allConflicts();
    const confN=tasks.filter(t=>conf.has(t.id)).length;
    const leaveN=new Set(tasks.filter(isLeave).flatMap(t=>(t.staffIds||[]).map(id=>id+'|'+t.date))).size;
    const overN=weekDays().filter(d=>S.tasks.filter(t=>t.date===ymd(d)).length>MAX_CARDS).length;
    st.innerHTML=`<span class="stat"><b>${jobs.length}</b> แผนงาน</span>`+(leaveN?`<span class="stat"><b>${leaveN}</b> คน-วันลา</span>`:'')
      +(confN?`<span class="stat alert">⚠ <b>${confN}</b> แผนชน</span>`:'<span class="stat"><span class="s-done">●</span> ไม่มีการจัดชน</span>')
      +(overN?`<span class="stat late">⚠ <b>${overN}</b> วันเกิน 20 แผน</span>`:'');
  }
  const ex='';
  if(ex!==wkExportHtml){$('#wkExport').innerHTML=ex;wkExportHtml=ex}
}

function statusIcon(s){const st=STATUS[s]||STATUS.planned;return `<span class="sicon s-${st.id}" title="${st.th}" aria-label="${st.th}">${st.icon}</span>`}
const jr=(k,v,cls)=>v?`<span class="jr"><span class="k">${k}</span><span class="v${cls?' '+cls:''}">${esc(v)}</span></span>`:'';
function card(t,conf,i){
  const ty=typeOf(t);const c=conf.get(t.id);const late=isLate(t);
  return `<button type="button" class="jc st-${esc(t.status||'planned')}${c?' has-conf':''}${isLeave(t)?' is-leave':''}${flashIds.has(t.id)?' flash':''}" style="--c:${planColor(t)};--i:${Math.min(i||0,40)}" data-edit="${esc(t.id)}">
    <span class="jc-band"><i></i><b>${esc(typeLabel(t))}</b><span class="per">${esc(pName(t))}</span>${(t.photoIds||[]).length?`<span class="pcount" title="มีรูป ${t.photoIds.length} รูป">${CAM_ICON}${t.photoIds.length}</span>`:''}${docChip(t)}${prepChip(t)}${noStatus(t)?'':statusIcon(t.status)}</span>
    <span class="jc-body">
      ${t.planNo?`<span class="pn">${esc(t.planNo)}</span>`:''}
      ${t.customer?`<span class="jc-cust">${esc(t.customer)}</span>`:''}
      ${jr('Location',t.location)}${jr('Time',t.timeNote)}${jr('Detail',detailOf(t).trim(),'clamp')}${jr('Request',t.request,'clamp')}${jr('หมายเหตุ',t.remark,'clamp')}
      ${jr('Transport',t.transport||t.needGA?transportText(t):'')}${jr('Sale',t.sale)}${jr('Team',teamNames(t).join(', '))}${teamNeedChip(t)?`<span class="jr"><span class="k">ทีม</span><span class="v">${teamNeedChip(t)}</span></span>`:''}
      ${c?`<span class="chip-flag">⚠ ${esc(confLabel(c))}</span>`:''}
      ${late&&!c?`<span class="chip-flag late">⏱ เลยวันแล้ว ยังไม่ปิดงาน</span>`:''}
    </span>
  </button>`;
}
/* ---------- สายงาน (Flow Meter / Instrument): tabs and card tags ---------- */
/* what each tab would show (leave left out): {'':all, fm, ins} → {n plans, done, meters} — plans without a line count on both */
function lineCounts(list){
  const jobs=list.filter(t=>!isLeave(t));const of=l=>({n:l.length,done:l.filter(t=>t.status==='done').length,meters:l.reduce((a,t)=>a+calOf(t).length,0),ins:l.reduce((a,t)=>a+insOf(t).length,0)});
  /* a plan counts on every tab it shows on: its lines, none ticked, or On-Site */
  const on=(t,id)=>{const l=linesOf(t);const w=l.filter(x=>LINE[x]);return !w.length||l.includes('onsite')||w.includes(id)};
  const out={'':of(jobs)};LINES.forEach(l=>{out[l.id]=of(jobs.filter(t=>on(t,l.id)))});return out;
}
const LINE_ALL={id:'',name:'ทั้งหมด',short:'ทั้งหมด',tag:'ALL',color:'#1d5be0',desc:'ทุกสายงาน',
  icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>'};
/* the สายงาน switch: one card per line (icon, name, what it covers; with counts: plans, done bar, meters).
   v4.54.0 (user, 27 Nov 2026): the lines toggle, several can be on at once (aria-pressed); ทั้งหมด clears them */
function lineTabs(counts,note){
  const sel=lineSel();
  return `<div class="line-tabs${counts?'':' slim'}" role="group" aria-label="สายงาน · เลือกได้หลายสาย"><span class="lf-k" title="กดเลือกได้หลายสาย · ทั้งหมด = ล้าง">สายงาน</span>${[LINE_ALL].concat(LINES).map(l=>{const c=counts&&counts[l.id];const on=l.id?sel.includes(l.id):!sel.length;
    return `<button type="button" class="lt lt-${l.id||'all'}${on?' on':''}" data-line-tab="${l.id}" aria-pressed="${on}" style="--lc:${l.color}"${c?` title="${esc(l.name)} · ${c.n} แผนในสัปดาห์นี้${l.id?' (นับแผนที่ไม่ระบุสาย / On-Site ด้วย)':''}"`:''}>
      <span class="lt-wm" aria-hidden="true">${l.icon}</span><span class="lt-ico">${l.icon}</span>
      <span class="lt-body"><span class="lt-name"><span class="full">${esc(l.name)}</span><span class="short">${esc(l.short)}</span>${l.id?`<span class="lt-chip">${l.tag}</span>`:''}</span><span class="lt-desc">${esc(l.desc)}</span>
        ${c?`<span class="lt-meta"><span><b>${c.n}</b> แผน</span><span>เสร็จ <b>${c.done}</b></span>${l.id!=='ins'&&c.meters?`<span>${CAL_ICON}<b>${c.meters}</b> เครื่อง</span>`:''}${l.id!=='fm'&&c.ins?`<span>${INS_ICON}<b>${c.ins}</b> รายการ</span>`:''}</span>
        <span class="lt-bar" title="เสร็จ ${c.done} จาก ${c.n} แผน"><i style="width:${c.n?Math.round(c.done/c.n*100):0}%"></i></span>`:''}</span>
      ${c?`<b class="lt-n">${c.n}<small> แผน</small></b>`:''}</button>`}).join('')}</div>${note?`<p class="lt-note">${note}</p>`:''}`;
}
/* ทีม switch (user, 8 Oct 2026): ทุกทีม · Lab On-Site · Lab, with the number of active people in each */
function teamTabs(){
  const n=id=>S.staff.filter(s=>s.active!==false&&(!id||inTeamId(s,id))).length;/* All Team people count in both */
  return `<div class="team-tabs" role="tablist" aria-label="ทีม"><span class="tt-k lf-k">ทีม</span>${[{id:'',name:'ทุกทีม',color:'var(--accent)'}].concat(WORK_TEAMS).map(t=>{const on=S.team===t.id;
    return `<button type="button" role="tab" class="tt${on?' on':''}" data-team-tab="${t.id}" aria-selected="${on}" style="--tc:${t.color}" title="${esc(t.name)} · คนในทีม ${n(t.id)} คน${t.id?' (All Team นับในทั้งสองทีม)':''}"><i aria-hidden="true"></i>${esc(t.name)}<b>${n(t.id)}<small> คน</small></b></button>`}).join('')}</div>`;
}
/* the สายงาน switch sits above the filters on Weekly Plan (with the week's counts), Dashboard and Booking; the ทีม switch with it
   (and alone on สรุปรายคน) */
/* v4.80.0 (user, 3 Dec 2026: "แก้ไขตรงในส่วนนี้ของทุกหน้าให้เข้าใจง่ายหน่อย"; chose labels + units + a summary line): what the two switches
   filter now, in words, with ล้างตัวกรอง when one is on */
function lineFilterSum(){
  const sel=lineSel();const ppl=S.view==='people';const tm=S.team?(WORK_TEAMS.find(t=>t.id===S.team)||{name:S.team}).name:'';
  const ln=ppl?'':sel.length?`เฉพาะสาย <b>${esc(sel.map(id=>(LINE[id]||{name:id}).name).join(' + '))}</b> <small>(แผนที่ไม่ระบุสาย / On-Site แสดงด้วย)</small>`:'ทุกสายงาน';
  const te=tm?(ppl?`เฉพาะคนทีม <b>${esc(tm)}</b>`:`เฉพาะแผนที่มีคนทีม <b>${esc(tm)}</b>`):(ppl?'ทุกทีม':'ทุกทีม');
  const on=sel.length||S.team;
  return `<p class="lf-sum${on?' on':''}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/></svg><span>กำลังดู: ${[ln,te].filter(Boolean).join(' · ')}</span>${on?'<button type="button" class="lnk" data-lf-clear>ล้างตัวกรอง ✕</button>':''}</p>`;
}
let lineBarHtml='';
function renderLineBar(){
  const el=$('#lineBar');const show=['plan','dash','booking','people'].includes(S.view)&&S.mode!=='connecting';el.hidden=!show;
  const html=!show?'':S.view==='people'?teamTabs()+lineFilterSum():(S.view==='plan'?(notReady()?lineTabs(null):lineTabs(lineCounts(S.tasks.filter(t=>isWorking(t)&&teamMatch(t))))):
    lineTabs(null,S.view==='dash'&&S.line?'คนที่ว่างและการจัดชนยังนับรวมทุกสาย เพราะใช้ทีมเดียวกัน':''))+teamTabs()+lineFilterSum();
  if(html!==lineBarHtml){el.innerHTML=html;lineBarHtml=html}
}
/* on a card: a tag for every ticked line (FM · INS · OS); none when the one open tab is the plan's only line; "ไม่ระบุสาย" on a line
   tab when the plan has none */
function lineTag(t){
  if(isLeave(t))return '';const l=linesOf(t);const sel=lineSel();
  if(l.length){if(sel.length===1&&l.length===1&&l[0]===sel[0])return '';
    return l.map(x=>{const L=LINE_ANY[x];return `<span class="ln-tag" style="--lc:${L.color}" title="${esc(L.name)}${x==='onsite'?' · แสดงทุกแท็บ':''}">${L.tag}</span>`}).join('')}
  return sel.length?'<span class="ln-tag none" title="แผนนี้ยังไม่ระบุสายงาน จึงแสดงทุกแท็บ">ไม่ระบุสาย</span>':'';
}
function legendStrip(){
  return `<div class="legend-strip"><div class="grp"><span class="lg-title">สถานะ</span>${STATUSES.map(s=>`<span><span class="s-${s.id}">${s.icon}</span> ${s.th}</span>`).join('')}</div></div>`;
}
function emptyState(title,text,btn,ico){return `<div class="empty"><div class="empty-ico" aria-hidden="true">${ico||'+'}</div><h3>${title}</h3><p>${text}</p>${btn||''}</div>`}
/* placeholders while data loads: the shape of the page that is coming (week grid / day list on a phone / cards) */
function loading(kind){
  const sh=(c,s)=>`<i class="sk ${c||''}"${s?` style="${s}"`:''}></i>`;
  const head=`<div class="sk-head">${sh('sk-t')}${sh('sk-s')}<span class="sk-note"><span class="sk-spin" aria-hidden="true"></span>กำลังโหลดข้อมูล…</span></div>`;
  let body;
  if(kind==='plan'&&!isPhoneW()){
    const cols=S.showSun?7:6;
    body=`<div class="sk-week" style="--n:${cols}">${sh('sk-corner')}${Array.from({length:cols},()=>sh('sk-day')).join('')}`
      +[3,2,2,1].map(r=>sh('sk-row')+Array.from({length:cols},(_,c)=>`<span class="sk-cell">${Array.from({length:(r+c)%3?1:Math.min(r,2)},()=>sh('sk-card')).join('')}</span>`).join('')).join('')+`</div>`;
  }else if(kind==='plan'){
    body=`<div class="sk-strip">${Array.from({length:6},()=>sh('sk-chip')).join('')}</div><div class="sk-list">${[0,1,2].map(()=>sh('sk-card big')).join('')}</div>`;
  }else{
    body=`<div class="sk-tiles">${[0,1,2,3].map(()=>sh('sk-tile')).join('')}</div><div class="sk-list">${[100,92,84,96,70].map(w=>sh('sk-line',`width:${w}%`)).join('')}</div>`;
  }
  return `<div class="skeleton sk-page" role="status" aria-label="กำลังโหลดข้อมูล">${head}${body}</div>`;
}
/* ---------- network activity: a thin bar at the top while data loads or saves (desktop and phone)
   background refreshes (realtime, auto refresh) run inside quietly() and stay silent ---------- */
const NET={n:0,quiet:0,timer:null};
function netTrack(p){
  if(NET.quiet)return p;
  NET.n++;netBar();
  return Promise.resolve(p).finally(()=>{NET.n=Math.max(0,NET.n-1);netBar()});
}
function quietly(fn){NET.quiet++;try{return fn()}finally{NET.quiet--}}
function netBar(){
  let el=document.getElementById('netBar');
  if(!el){el=document.createElement('div');el.id='netBar';el.className='net-bar';el.setAttribute('aria-hidden','true');el.innerHTML='<i></i>';document.body.appendChild(el)}
  clearTimeout(NET.timer);
  if(NET.n>0){if(!el.classList.contains('on'))NET.timer=setTimeout(()=>{el.classList.remove('done');el.classList.add('on')},120)}/* quick answers never flash the bar */
  else if(el.classList.contains('on')){el.classList.add('done');NET.timer=setTimeout(()=>el.classList.remove('on','done'),420)}
}
/* a yes / no question in the app's own dialog (#confirmDlg); resolves true only for the confirm button.
   "ยกเลิก" has the focus, so Enter or Esc does not log anyone out by accident */
function askConfirm(title,msg,okLabel){
  const d=$('#confirmDlg');if(!d||!d.showModal)return Promise.resolve(confirm(`${title}\n\n${msg}`));
  $('#confirmTitle').textContent=title;$('#confirmMsg').textContent=msg;$('#confirmOk').textContent=okLabel||'ตกลง';
  return new Promise(res=>{
    const done=v=>{d.removeEventListener('click',onClick);d.removeEventListener('cancel',onCancel);if(d.open)d.close();res(v)};
    const onClick=e=>{const b=e.target.closest('[data-confirm]');if(b)done(b.dataset.confirm==='yes');else if(e.target===d)done(false)};
    const onCancel=e=>{e.preventDefault();done(false)};
    d.addEventListener('click',onClick);d.addEventListener('cancel',onCancel);
    d.showModal();d.querySelector('[data-confirm="no"]').focus();
  });
}
function initialOf(name){const m=String(name||'').match(/[ก-ฮA-Za-z0-9]/);return m?m[0].toUpperCase():'?'}
function dayHead(d,today,meta){const k=ymd(d);const isT=k===today;const hol=holidayOf(k);
  return `<th class="${isT?'is-today':''}${hol?' hol-day':''}"><div class="dh"><span class="dname">${TH_DAY_FULL[d.getDay()]}</span><span class="dnum">${d.getDate()}<small>${TH_MON[d.getMonth()]}</small></span><div class="dmeta">${isT?'<span class="today-pill">วันนี้</span>':''}${hol?`<span class="hol-pill" title="${esc(hol)}">${esc(hol)}</span>`:''}${meta||''}</div></div></th>`}
const searchText=t=>[t.planNo,typeLabel(t),...calOf(t).map(x=>[x.reqNo,x.tag,x.type,x.size].join(' ')),...insOf(t).map(x=>[x.reqNo,x.tag,x.type,x.plant,x.remark,...x.certs.map(c=>c.certNo+' '+c.tagNo)].join(' ')),lineNames(t),t.customer,t.location,detailOf(t),t.request,t.remark,t.doneSum,t.transport,t.timeNote,t.sale,contactOf(t),t.statusNote,teamNames(t).join(' ')].join(' ');
