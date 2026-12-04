'use strict';
/* BU1 Weekly Plan · Safety Training pages (after the Safety pages inside BU2's Weekly Plan; central Supabase only)
   Tabs: Dashboard พื้นที่ · คำขอของฉัน · บันทึกย้อนหลัง · เอกสาร / ใบรับรอง, plus the "ขออบรม" form (js/features/safety-forms.js).
   Queries follow the old BU1 / BU2 app (v2.8.0 bundle) and handoff/CLAUDE-HANDOFF.md §4:
   - people come from the HR roster core.employees (dept_code = BU1, status active)
   - card status: js/features/cert-status.js (same rules as BU2)
   - request status, 5 steps (migration 0042): requested เตรียมเอกสาร → booking_sent ส่งคำขอจองอบรม → scheduled นัดอบรม
     → awaiting_card รอรับบัตร → completed เสร็จสิ้น (+ draft, cancelled). The planner never moves the status: the officer does it in the Safety app.
   - Safety data is supporting information: if it fails to load the plan keeps working
   - files: names through safeFileName() (Thai names fail with "Invalid key"); the real name is kept in attachments.note;
     downloads fetch a blob and name it here (never ?download=, Thai names break)
   Writes (requests, people, certificates, files) go to the production database: they are refused while BU1_CONFIG.readOnly is on. */
S.sf={tab:'dash',area:'',filter:'all',q:'',dq:'',dtype:'',dk:'',rqf:'',rq:'',ap:false,allRenew:false,allPlans:false};
const SF={emps:null,reqs:null,docs:null,at:{},busy:{},err:{},again:{}};
const sfDb=()=>sb.schema('safety'),coreDb=()=>sb.schema('core');
const sfCanWrite=()=>S.backend==='supabase'&&!isReadOnly()&&!!S.perm.edit;
const SF_RO_MSG='ตอนนี้เป็นโหมดอ่านอย่างเดียว ยังส่งหรือแก้ข้อมูล Safety ไม่ได้ (รออนุมัติเปิดการบันทึก)';
function sfGuard(){if(sfCanWrite())return true;toast(isReadOnly()?SF_RO_MSG:'บัญชีนี้ไม่มีสิทธิ์แก้ไข');return false}

/* ---------- shared helpers ---------- */
const reqCode=(no,at,id)=>no==null?String(id||'').slice(0,8):`FLS-${new Date(at).getFullYear()}-Safety-${String(no).padStart(4,'0')}`;
const sfDate=s=>s?fmtDayY(String(s).slice(0,10)):'—';
const sfPill=(kind,label)=>`<span class="sf-pill k-${kind}">${esc(label)}</span>`;
const sfDot=kind=>`<i class="sf-dot k-${kind}" aria-hidden="true"></i>`;
/* storage keys: ASCII only (BU2 safeFileName) */
function safeFileName(name){
  const i=name.lastIndexOf('.');
  const base=(i>0?name.slice(0,i):name).replace(/[^A-Za-z0-9._-]+/g,'_').replace(/^_+|_+$/g,'')||'file';
  const ext=i>0?name.slice(i).replace(/[^A-Za-z0-9.]+/g,''):'';
  return base.slice(0,80)+ext;
}
const uuid=()=>(crypto.randomUUID?crypto.randomUUID():newId('u'));
async function sfChunkIn(ids,mk){const out=[];for(let i=0;i<ids.length;i+=200)out.push(...await safePages(()=>mk(ids.slice(i,i+200)),'id'));return out}
const empName=code=>((SF.emps||[]).find(e=>e.emp_code===code)||{}).full_name||code;
const KIND_LABEL={ok:CERT_LABEL.ok,warn:CERT_LABEL.warn,bad:CERT_LABEL.bad,none:CERT_LABEL.none};
const RQ_STATUS={draft:['none','Draft'],requested:['info','เตรียมเอกสาร'],booking_sent:['info','ส่งคำขอจองอบรม'],scheduled:['warn','นัดอบรม'],
  awaiting_card:['warn','รอรับบัตร'],completed:['ok','เสร็จสิ้น'],cancelled:['none','ยกเลิก'],
  returned:['bad','ส่งกลับให้แก้ไข']/* v4.88.0: set by the Safety app (asked for in docs/REQUEST-SAFETY-TRAINING.md) */};
const RQ_STEPS=['requested','booking_sent','scheduled','awaiting_card','completed'];
const RQ_RESULT={pending:['none','รอผล'],passed:['ok','ผ่าน'],failed:['bad','ไม่ผ่าน'],no_show:['none','ไม่มา']};
const RQ_EVENT={people_updated:'แก้ไขรายชื่อ',cancelled:'ยกเลิกคำขอ',reopened:'เปิดคำขอใหม่',
  attendance_updated:'บันทึกอบรม / สอบ',files_updated:'แนบไฟล์ / ลบไฟล์',details_updated:'แก้ไขรายละเอียดคำขอ',returned:'ส่งกลับให้แก้ไข',resubmitted:'ส่งคำขอใหม่หลังแก้ไข'};
const RQ_TYPE={new:'อบรมบัตรใหม่',renewal:'ต่ออายุบัตร',add_area:'เพิ่มพื้นที่'};
const RQ_SESSION={morning:'รอบเช้า',afternoon:'รอบบ่าย',full:'เต็มวัน'};
const rqPill=s=>{const x=RQ_STATUS[s]||['none',s||'—'];return sfPill(x[0],x[1])};

/* cached loads: drawn at once from cache, refreshed when older than ~1 minute (other apps change these tables) */
/* the central database is usable only once connected and logged in: before that (library loading, login screen) a read
   would fail with "Cannot read properties of null (reading 'schema')" — and that error used to stay on the page after login */
const sfReady=()=>S.backend==='supabase'&&!!sb&&!!(S.auth&&S.auth.user)&&S.mode==='live';
/* called once the login is done: forget errors from before and read everything */
function sfOnline(){SF.err={};SF.at={};SAFE.err='';if(S.view==='safety')fillSafety()}
async function sfLoad(key,fn,force){
  if(!sfReady())return;/* drawn as "loading" until sfOnline() */
  if(SF.busy[key]){if(force)SF.again[key]=fn;return}
  /* a failed read waits too: the redraw after a failure used to start the same read again at once, which failed again —
     an endless loop that froze the page and hammered the database (user, 7 Oct 2026: "โหลดข้อมูลค้าง") */
  if(!force&&(SF[key]||SF.err[key])&&Date.now()-(SF.at[key]||0)<55000)return;
  SF.busy[key]=true;
  try{SF[key]=await sfTimeout(fn());SF.err[key]=''}catch(e){SF.err[key]=String((e&&e.message)||e||'โหลดไม่สำเร็จ');if(!SF[key])SF[key]=null}
  finally{SF.busy[key]=false;SF.at[key]=Date.now();sfRedraw();const again=SF.again[key];if(again){delete SF.again[key];setTimeout(()=>sfLoad(key,again,true),0)}}
}
/* "ลองใหม่" on an error: everything is read again */
function sfRetry(){if(!sfReady()){toast('ยังเชื่อมต่อฐานข้อมูลกลางไม่สำเร็จ รอสักครู่ หรือโหลดหน้าใหม่');return}SF.err={};SF.at={};SAFE.err='';SAFE.at=0;loadSafety(true);fillSafety()}
const loadEmps=()=>safePages(()=>coreDb().from('employees').select('emp_code,full_name,email,dept_code,position_code,status').eq('dept_code',DEPT()).eq('status','active'),'emp_code')
  .then(l=>l.sort((a,b)=>a.full_name.localeCompare(b.full_name,'th')));
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S.view==='safety')sfRedraw()});
setInterval(()=>{if(!document.hidden&&S.view==='safety')sfRedraw()},60000);

/* ---------- page shell (v4.86.0 redesign, user 4 Dec 2026: "แก้ไข Design หน้า safety training ใหม่หมดจด"; chose every tab + the
   ขออบรม form · area picker + one card per person · requests as cards with the 5-step road · a "ต้องต่ออายุเร็ว ๆ นี้" box and
   "แผนที่จะเข้าพื้นที่แต่บัตรมีปัญหา"). Same look as Master Plan / Lab / ใบรับคำร้อง: one bar (.jbl-bar) = tabs (.mpr-tabs) + #sfHead
   (each tab's counters / tools), then #sfBody. Reads and writes are unchanged. ---------- */
const SF_TABS=[['dash','Dashboard พื้นที่'],['link','จับคู่พนักงาน'],['req','คำขอของฉัน'],['back','บันทึกย้อนหลัง'],['docs','เอกสาร / ใบรับรอง']];
const SF_ICO={dash:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 5 6v5.5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
  link:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  req:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 4.5v-1h6v1M8.5 10h7M8.5 13.5h7M8.5 17h4"/></svg>',
  back:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4M12 8v4l3 2"/></svg>',
  docs:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z"/><path d="M14 3.5V8h4M10 13h5M10 16.5h3"/></svg>'};
/* the number on a tab: people to renew · requests in progress · Team Service people not linked (admin / Planner) */
function sfTabBadge(id){
  let n=0,cls='';
  if(id==='dash'&&SAFE.ready&&SF.emps){const r=sfRenew();n=r.people;cls=r.bad?'bad':'warn'}
  else if(id==='req'&&SF.reqs)n=SF.reqs.filter(x=>!['completed','cancelled','draft'].includes(x.status)).length;
  else if(id==='link'&&SAFE.ready&&S.perm.master)n=S.staff.filter(p=>p.active!==false&&!SAFE.empOf.get(p.id)).length;
  return n?` <b class="lb-n sfr-n ${cls}">${n}</b>`:'';
}
/* ดูอย่างเดียว: only the คำขออบรม tab (v4.89.1) */
const sfTabs=()=>sfViewer()?SF_TABS.filter(([id])=>id==='req'):SF_TABS;
function sfTabFix(){if(sfViewer()&&S.sf.tab!=='req')S.sf.tab='req'}
const sfTabsHtml=()=>sfTabs().map(([id,l])=>`<button type="button" role="tab" class="mpr-tab${S.sf.tab===id?' on':''}" data-sf-tab="${id}" aria-selected="${S.sf.tab===id}">${SF_ICO[id]}<span>${l}</span>${sfTabBadge(id)}</button>`).join('');
function renderSafety(){
  if(S.backend!=='supabase')return emptyState('Safety Training ใช้ได้เมื่อเชื่อมฐานข้อมูลกลาง','ข้อมูลบัตรและคำขออบรมอยู่ในระบบ Safety ของบริษัท เปิดผ่านเว็บที่ต่อ Supabase กลางแล้วล็อกอินด้วยบัญชี BU1','','!');
  sfTabFix();
  return `<div class="sfr"><section class="jbl-bar sfr-bar">
      <div class="sfr-top"><div class="mpr-tabs sfr-tabs" role="tablist" aria-label="หน้า Safety">${sfTabsHtml()}</div><span class="grow"></span>
        ${sfViewer()?'':`<button type="button" class="btn primary" data-sf="request"${sfCanWrite()?'':` title="${esc(isReadOnly()?SF_RO_MSG:'ไม่มีสิทธิ์')}"`}>+ ขออบรม</button>`}</div>
      <div id="sfHead" class="sfr-head"></div></section>
    <div id="sfBody" class="sfr-body">${loading()}</div></div>`;
}
/* #sfHead + #sfBody of the open tab */
function sfPut(head,body){const h=$('#sfHead');if(h)h.innerHTML=head||'';const b=$('#sfBody');if(b)b.innerHTML=body}
function fillSafety(){
  if(!$('#sfBody'))return;sfTabFix();
  const tb=$('.sfr-tabs');if(tb){const h=sfTabsHtml();if(tb._h!==h){tb.innerHTML=h;tb._h=h}}
  ({dash:drawDash,link:drawLink,req:drawReqs,back:drawBacklog,docs:drawDocs}[S.sf.tab]||drawDash)();
}
const sfError=msg=>`<div class="banner err"><b>โหลดข้อมูล Safety ไม่สำเร็จ</b> ${esc(msg)} · การจัดแผนงานยังใช้ได้ตามปกติ <button type="button" class="btn sm" data-sf-retry>ลองใหม่</button></div>`;
document.addEventListener('click',e=>{if(e.target.closest('[data-sf-retry]'))sfRetry()});
/* a counter in #sfHead: [key, label, value, note, tone] (same look as the Lab page) */
const sfSt=(attr,cur,[k,l,v,note,tone])=>`<button type="button" class="jbl-st sfr-st s-${k||'all'}${tone?' '+tone:''}" ${attr}="${k}"${cur==null?'':` aria-pressed="${cur===k}"`}><b>${v}</b><span>${l}</span>${note?`<small>${note}</small>`:''}</button>`;
const sfQ=(id,ph,v)=>`<label class="jbl-q"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg><input type="search" id="${id}" placeholder="${esc(ph)}" value="${esc(v||'')}" autocomplete="off" aria-label="${esc(ph)}"></label>`;

/* ---------- card state helpers ---------- */
const SF_ORD={bad:0,warn:1,none:2,ok:3};
const sfLeft=(exp,day)=>exp?Math.round((parseD(String(exp).slice(0,10)).getTime()-parseD(day||sfToday()).getTime())/864e5):null;
/* card state on a given day (the plan's date), same thresholds as certStatus */
function sfKOn(exp,day,warn){const l=sfLeft(exp,day);return l==null?'none':l<0?'bad':l<=warn?'warn':'ok'}
const daysLeft=exp=>{if(!exp)return '';const d=sfLeft(exp);return d<0?`เลยมา ${-d} วัน`:d===0?'หมดวันนี้':`อีก ${d} วัน`};
/* one area: every BU1 person with their card state, most urgent first (expired → soon → none → fine) */
function teamStatus(areaId){
  const rule=areaRule(SAFE,areaId);
  const rows=(SF.emps||[]).map(e=>{if(!rule)return {e,k:'none',exp:null};const exp=latestExpiry(SAFE,e.emp_code,rule,areaId);return {e,k:certStatus(exp,rule.warn_days_before),exp}});
  rows.sort((a,b)=>SF_ORD[a.k]-SF_ORD[b.k]||String(a.exp||'').localeCompare(String(b.exp||''))||a.e.full_name.localeCompare(b.e.full_name,'th'));
  const n={ok:0,warn:0,bad:0,none:0};rows.forEach(r=>n[r.k]++);
  return {rule,rows,n};
}
const sfDashRows=()=>teamStatus(S.sf.area);
/* areas in order: each main area followed by its sub-areas */
function dashAreas(){
  const areas=SAFE.areas.filter(a=>a.active!==false);const byName=(x,y)=>x.name.localeCompare(y.name,'th');const ids=new Set(areas.map(a=>a.id));
  const out=[];areas.filter(a=>!a.parent_id||!ids.has(a.parent_id)).sort(byName).forEach(m=>{out.push(m);areas.filter(a=>a.parent_id===m.id).sort(byName).forEach(s=>out.push(s))});
  return out;
}
const sfTypeName=id=>SAFE.types.get(id)||id||'—';
const sfValidity=(rule)=>Number(rule&&rule.validity_months)||Number(((SAFE.typeRows||[]).find(t=>rule&&t.id===rule.cert_type_id)||{}).validity_months)||12;
const SFC={};/* per-load caches */
const sfKey=()=>`${SAFE.at}|${SF.at.emps||0}|${sfToday()}`;

/* "ต้องต่ออายุเร็ว ๆ นี้": the latest card of each person × card type × area that ends within the area rule's warning days
   (30 when the area has no rule) or ended in the last SF_RENEW_PAST days; a newer card of the same type for the area, or a
   general one, hides an older one. Grouped by card type × area so one request covers everyone of a group. */
const SF_RENEW_PAST=60;
function sfRenew(){
  const key=sfKey();if(SFC.rk===key)return SFC.renew;
  const emps=new Map((SF.emps||[]).map(e=>[e.emp_code,e]));const best=new Map();
  (SAFE.certs||[]).forEach(c=>{if(!emps.has(c.emp_code)||!c.expiry_date)return;const k=`${c.emp_code}|${c.cert_type_id}|${c.area_id||''}`;const b=best.get(k);if(!b||c.expiry_date>b.expiry_date)best.set(k,c)});
  const groups=new Map();const who=new Set();let bad=0;
  best.forEach(c=>{
    const gen=c.area_id?best.get(`${c.emp_code}|${c.cert_type_id}|`):null;if(gen&&gen.expiry_date>=c.expiry_date)return;
    const rule=c.area_id?SAFE.rules.find(r=>r.area_id===c.area_id&&r.cert_type_id===c.cert_type_id&&r.active!==false):null;
    const warn=rule?Number(rule.warn_days_before)||30:30;const left=sfLeft(c.expiry_date);
    if(left>warn||left< -SF_RENEW_PAST)return;
    const gk=`${c.cert_type_id}|${c.area_id||''}`;if(!groups.has(gk))groups.set(gk,{type:c.cert_type_id,area:c.area_id||'',list:[]});
    groups.get(gk).list.push({e:emps.get(c.emp_code),exp:c.expiry_date,left,k:left<0?'bad':'warn'});
    if(!who.has(c.emp_code)){who.add(c.emp_code);if(left<0)bad++}
  });
  const list=[...groups.values()].map(g=>{g.list.sort((a,b)=>a.left-b.left);g.min=g.list[0].left;return g}).sort((a,b)=>a.min-b.min);
  SFC.rk=key;SFC.renew={groups:list,people:who.size,bad};return SFC.renew;
}
/* "แผนที่จะเข้าพื้นที่แต่บัตรมีปัญหา": plans from today to 14 days ahead with a Safety area and someone whose card is missing,
   ends before the plan's date or is within the warning days on it. People not linked to HR are counted apart. */
const SF_PLAN_DAYS=14;
function sfPlanIssues(){
  const today=sfToday();const end=ymd(new Date(Date.now()+SF_PLAN_DAYS*864e5));
  const src=typeof ntfTasks==='function'?ntfTasks():S.tasks;const seen=new Set();
  return src.filter(t=>{if(seen.has(t.id))return false;seen.add(t.id);return t.areaId&&t.date>=today&&t.date<=end&&!isLeave(t)&&holdsTeam(t)}).map(t=>{
    const rule=areaRule(SAFE,t.areaId);if(!rule)return null;const bad=[];let unk=0;
    (t.staffIds||[]).forEach(id=>{const emp=SAFE.empOf.get(id);if(!emp){unk++;return}const exp=latestExpiry(SAFE,emp,rule,t.areaId);
      const k=sfKOn(exp,t.date,Number(rule.warn_days_before)||30);if(k!=='ok')bad.push({id,emp,k,exp})});
    bad.sort((a,b)=>SF_ORD[a.k]-SF_ORD[b.k]);
    return bad.length?{t,rule,bad,unk}:null}).filter(Boolean).sort((a,b)=>a.t.date.localeCompare(b.t.date)||SF_ORD[a.bad[0].k]-SF_ORD[b.bad[0].k]);
}
/* areas with plans in the next 14 days (quick picks above the area) */
function sfPlanAreas(){
  const today=sfToday();const end=ymd(new Date(Date.now()+SF_PLAN_DAYS*864e5));const m=new Map();
  const src=typeof ntfTasks==='function'?ntfTasks():S.tasks;const seen=new Set();
  src.forEach(t=>{if(seen.has(t.id)||!t.areaId||t.date<today||t.date>end||isLeave(t)||!holdsTeam(t))return;seen.add(t.id);m.set(t.areaId,(m.get(t.areaId)||0)+1)});
  return m;
}
const SF_KTXT={bad:'หมดอายุ',warn:'ใกล้หมด',none:'ไม่มีบัตร'};
/* a "ขออบรม" button that opens the form filled in (area, card type, request type, people) */
const sfAskBtn=(o,label,cls)=>sfCanWrite()?`<button type="button" class="btn sm ${cls||''}" data-sf-ask="${esc(o.area||'')}" data-sf-cert="${esc(o.cert||'')}" data-sf-type="${esc(o.type||'new')}" data-sf-emps="${esc((o.emps||[]).join(','))}">${esc(label)}</button>`:'';

/* ---------- Dashboard พื้นที่ ---------- */
function drawDash(){
  sfLoad('emps',loadEmps);loadSafety();
  if(SF.err.emps&&!SF.emps){sfPut('',sfError(SF.err.emps));return}
  if(!SAFE.ready||!SF.emps){sfPut('',SAFE.err?sfError(SAFE.err):loading());return}
  const areas=dashAreas();
  if(!areas.length){sfPut('',emptyState('ยังไม่มีพื้นที่ในระบบ Safety','เจ้าหน้าที่ความปลอดภัยเป็นผู้เพิ่มพื้นที่และกำหนดบัตรที่ต้องใช้ในแอป Safety','','!'));return}
  if(!areas.some(a=>a.id===S.sf.area)){const pa=sfPlanAreas();S.sf.area=([...pa.keys()].find(id=>areas.some(a=>a.id===id)))||areas[0].id}
  const rn=sfRenew();const pl=sfPlanIssues();const warnP=rn.people-rn.bad;
  const unl=S.staff.filter(p=>p.active!==false&&!SAFE.empOf.get(p.id)).length;
  const head=`<div class="jbl-stats sfr-stats" role="group" aria-label="สรุป Safety ของแผนก">
      ${sfSt('data-sf-jump',null,['sfArea','พนักงาน '+DEPT(),SF.emps.length,'ในทะเบียน HR'])}
      ${sfSt('data-sf-jump',null,['sfRenew','บัตรใกล้หมดอายุ',warnP,'',warnP?'warnt':''])}
      ${sfSt('data-sf-jump',null,['sfRenew','บัตรหมดอายุแล้ว',rn.bad,`ไม่เกิน ${SF_RENEW_PAST} วัน`,rn.bad?'alert':''])}
      ${sfSt('data-sf-jump',null,['sfPlans','แผน 14 วันที่บัตรมีปัญหา',pl.length,'',pl.length?'alert':''])}
      ${sfSt('data-sf-jump',null,['link','ยังไม่จับคู่กับ HR',unl,unl?'เช็คบัตรไม่ได้':'',unl?'warnt':''])}</div>`;
  sfPut(head,`${sfAttHtml(rn,pl)}<section class="sfr-area" id="sfArea">${sfAreaHtml(areas)}</section>`);
  drawDashTable();
}
function sfAttHtml(rn,pl){
  if(!rn.groups.length&&!pl.length)return `<div class="sfr-allok"><b>✓ ไม่มีบัตรที่ต้องต่ออายุ</b><span>และแผน ${SF_PLAN_DAYS} วันข้างหน้าที่ระบุพื้นที่ ทีมมีบัตรครบทุกคน</span></div>`;
  const gShow=S.sf.allRenew?rn.groups:rn.groups.slice(0,4);const pShow=S.sf.allPlans?pl:pl.slice(0,4);
  const chip=x=>`<button type="button" class="sfr-chip k-${x.k}" data-sf-emp="${esc(x.code)}" title="${esc(x.tip||'')}"><span>${esc(x.name)}</span><small>${esc(x.txt)}</small></button>`;
  const renew=`<section class="sfr-box" id="sfRenew"><header><span class="sfr-bi is-warn" aria-hidden="true">!</span><div><h3>ต้องต่ออายุเร็ว ๆ นี้</h3><p>${rn.people?`${rn.people} คน · ${rn.groups.length} กลุ่มบัตร · ใกล้หมดตามวันเตือนของพื้นที่ หรือหมดไม่เกิน ${SF_RENEW_PAST} วัน`:'ไม่มีบัตรที่ใกล้หมดหรือเพิ่งหมด'}</p></div></header>
    ${rn.groups.length?`<ul class="sfr-gl">${gShow.map(g=>{const codes=g.list.map(x=>x.e.emp_code);const exp=g.list.filter(x=>x.k==='bad').length;
      return `<li class="sfr-g"><div class="sfr-gh"><div><b>${esc(sfTypeName(g.type))}</b><span>${g.area?esc(areaName(g.area)):'บัตรทั่วไป'} · ${g.list.length} คน${exp?` · <em class="bad">หมดแล้ว ${exp}</em>`:''}</span></div>
        ${sfAskBtn({area:g.area,cert:g.type,type:'renewal',emps:codes},`ขอต่ออายุ ${g.list.length} คน`,'primary')}</div>
        <div class="sfr-chips">${g.list.map(x=>chip({code:x.e.emp_code,name:x.e.full_name,k:x.k,txt:x.left<0?`หมดมา ${-x.left} วัน`:x.left===0?'หมดวันนี้':`อีก ${x.left} วัน`,tip:`หมดอายุ ${sfDate(x.exp)}`})).join('')}</div></li>`}).join('')}</ul>
      ${rn.groups.length>4?`<button type="button" class="lnk sfr-more" data-sf-more="renew">${S.sf.allRenew?'แสดงน้อยลง':`แสดงทั้งหมด (${rn.groups.length} กลุ่ม)`}</button>`:''}`:''}</section>`;
  const plans=`<section class="sfr-box" id="sfPlans"><header>${pl.length?'<span class="sfr-bi is-bad" aria-hidden="true">✕</span>':'<span class="sfr-bi is-ok" aria-hidden="true">✓</span>'}<div><h3>แผนที่จะเข้าพื้นที่แต่บัตรมีปัญหา</h3><p>${pl.length?`${pl.length} แผน · ${SF_PLAN_DAYS} วันข้างหน้า · เทียบกับวันที่ของแผน · กดแผนเพื่อเปิด`:`แผน ${SF_PLAN_DAYS} วันข้างหน้าที่ระบุพื้นที่ ทีมมีบัตรครบ`}</p></div></header>
    ${pl.length?`<ul class="sfr-gl">${pShow.map(x=>{const t=x.t;const need=x.bad.map(b=>b.emp);
      return `<li class="sfr-g sfr-plan"><div class="sfr-gh"><button type="button" class="sfr-pl" data-edit="${esc(t.id)}"><span class="sfr-pd"><b>${esc(fmtDay(t.date))}</b><small>${esc(sfLeft(t.date)===0?'วันนี้':sfLeft(t.date)===1?'พรุ่งนี้':`อีก ${sfLeft(t.date)} วัน`)}</small></span>
          <span class="sfr-pt"><b>${esc(t.planNo||'—')} · ${esc(t.customer||'—')}</b><small>${esc(areaName(t.areaId))} · ${esc(sfTypeName(x.rule.cert_type_id))}</small></span></button>
        ${sfAskBtn({area:t.areaId,cert:x.rule.cert_type_id,type:x.bad.every(b=>b.exp)?'renewal':'new',emps:need},`ขออบรม ${need.length} คน`)}</div>
        <div class="sfr-chips">${x.bad.map(b=>chip({code:b.emp,name:staffName(b.id),k:b.k,txt:b.k==='none'?'ไม่มีบัตร':b.k==='bad'?'หมดก่อนวันงาน':`ใกล้หมด · ${sfDate(b.exp)}`,tip:b.exp?`หมดอายุ ${sfDate(b.exp)}`:'ยังไม่เคยอบรมบัตรนี้'})).join('')}${x.unk?`<span class="sfr-chip k-none is-unk">ยังไม่จับคู่ HR ${x.unk} คน</span>`:''}</div></li>`}).join('')}</ul>
      ${pl.length>4?`<button type="button" class="lnk sfr-more" data-sf-more="plans">${S.sf.allPlans?'แสดงน้อยลง':`แสดงทั้งหมด (${pl.length} แผน)`}</button>`:''}`:''}</section>`;
  return `<div class="sfr-att">${renew}${plans}</div>`;
}
function sfAreaHtml(areas){
  const cur=areas.find(a=>a.id===S.sf.area);const parent=cur.parent_id&&SAFE.areas.find(a=>a.id===cur.parent_id);
  const {rule,rows,n}=sfDashRows();const tn=rule?sfTypeName(rule.cert_type_id):'';const pa=sfPlanAreas();
  const pct=x=>rows.length?x/rows.length*100:0;
  const quick=[...pa.entries()].filter(([id])=>areas.some(a=>a.id===id)).sort((a,b)=>b[1]-a[1]).slice(0,8);
  const list=areas.map(a=>{const s=teamStatus(a.id);const on=a.id===S.sf.area;const p=pa.get(a.id);
    return `<button type="button" class="sfr-ai${a.parent_id?' sub':''}${on?' on':''}" data-sf-area="${esc(a.id)}" data-q="${esc(norm(a.name+' '+a.id+' '+(a.client||'')))}" aria-pressed="${on}"><span><b>${esc(a.name)}</b><small>${esc(a.client&&a.client!==a.id?a.client+' · '+a.id:a.id)}${p?` · มีแผน ${p}`:''}</small></span>${s.rule?`<em class="${s.n.bad+s.n.none?'part':''}" title="เข้าได้ตอนนี้">${s.n.ok}/${s.rows.length}</em>`:'<em class="none" title="ยังไม่ได้กำหนดบัตร">—</em>'}</button>`}).join('');
  const tile=(k,label)=>sfSt('data-sf-filter',S.sf.filter,[k,label,k==='all'?rows.length:n[k],'',k==='bad'&&n.bad?'alert':k==='warn'&&n.warn?'warnt':'']);
  return `<div class="sfr-ahd">
      <div class="sfr-ap${S.sf.ap?' open':''}"><button type="button" class="sfr-apb" data-sf-ap aria-expanded="${S.sf.ap}" aria-haspopup="true"><small>พื้นที่ (${areas.length})</small><b>${esc(cur.name)}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button>
        <div class="sfr-app" role="dialog" aria-label="เลือกพื้นที่"${S.sf.ap?'':' hidden'}>${sfQ('sf-aq','ค้นหาพื้นที่ / ลูกค้า','')}<div class="sfr-al" id="sfAl">${list}</div></div></div>
      ${quick.length?`<div class="sfr-qa" role="group" aria-label="พื้นที่ที่มีแผน ${SF_PLAN_DAYS} วันข้างหน้า"><span>มีแผน ${SF_PLAN_DAYS} วัน:</span>${quick.map(([id,c])=>`<button type="button" class="sfr-qc${id===S.sf.area?' on':''}" data-sf-area="${esc(id)}" aria-pressed="${id===S.sf.area}">${esc((SAFE.areas.find(a=>a.id===id)||{}).name||id)} <b>${c}</b></button>`).join('')}</div>`:''}</div>
    <div class="sfr-hero${rule&&n.warn+n.bad+n.none?' has-ask':''}">
      <div class="sfr-ht"><small>${parent?`พื้นที่รองของ ${esc(parent.name)}`:'พื้นที่หลัก'}${cur.client&&cur.client!==cur.id?` · ลูกค้า ${esc(cur.client)}`:''} · <span class="mono">${esc(cur.id)}</span></small><h2>${esc(cur.name)}</h2>
        <p>${rule?`<b>${esc(tn)}</b> · อายุบัตร ${esc(rule.validity_months??'—')} เดือน · เตือนล่วงหน้า ${esc(rule.warn_days_before)} วัน`:'ยังไม่ได้ตั้งค่าประเภทใบรับรองของพื้นที่นี้ ทุกคนจึงแสดงเป็น "ยังไม่เคยอบรม"'}</p></div>
      <div class="sfr-hn"><span>เข้าได้ตอนนี้</span><b>${n.ok}<small> / ${rows.length} คน</small></b>
        <div class="sf-bar" role="img" aria-label="เข้าได้ ${n.ok} · ใกล้หมด ${n.warn} · หมดอายุ ${n.bad} · ไม่มีบัตร ${n.none}"><i class="k-ok" style="width:${pct(n.ok)}%"></i><i class="k-warn" style="width:${pct(n.warn)}%"></i><i class="k-bad" style="width:${pct(n.bad)}%"></i></div>
        ${rule&&n.warn+n.bad+n.none?sfAskBtn({area:cur.id,cert:rule.cert_type_id,type:'new',emps:rows.filter(r=>r.k!=='ok').map(r=>r.e.emp_code)},`ขออบรมคนที่ยังเข้าไม่ได้ (${n.warn+n.bad+n.none})`):''}</div>
    </div>
    <div class="sfr-ftools"><div class="jbl-stats sfr-kpis" role="group" aria-label="กรองตามสถานะ">${tile('all','ทั้งหมด')}${tile('ok',KIND_LABEL.ok)}${tile('warn',KIND_LABEL.warn)}${tile('bad',KIND_LABEL.bad)}${tile('none',KIND_LABEL.none)}</div>
      ${sfQ('sf-q','ค้นหาชื่อหรือรหัสพนักงาน',S.sf.q)}</div>
    <p class="jbl-meta sfr-meta" id="sfShown"></p>
    <div class="sfr-pg" id="sfDashBody"></div>`;
}
function sfPersonCard(r,rule){
  const v=sfValidity(rule);const l=sfLeft(r.exp);const life=l==null?0:Math.max(0,Math.min(100,l/(v*30.44)*100));
  return `<article class="sfr-pc k-${r.k}" data-sf-emp="${esc(r.e.emp_code)}" tabindex="0" role="button" aria-label="${esc(`${r.e.full_name} ${KIND_LABEL[r.k]} ดูใบรับรองทั้งหมด`)}">
    <header><span class="avatar sm" aria-hidden="true">${esc(initialOf(r.e.full_name))}</span><div><b>${esc(r.e.full_name)}</b><small>${esc(r.e.emp_code)} · ${esc(r.e.position_code||'—')}</small></div>${sfPill(r.k,KIND_LABEL[r.k])}</header>
    <div class="sfr-pe"><span>บัตรหมดอายุ</span><b>${r.exp?esc(sfDate(r.exp)):'—'}</b>${r.exp?`<small class="k-${r.k}">${esc(daysLeft(r.exp))}</small>`:'<small>ยังไม่เคยอบรมบัตรนี้</small>'}</div>
    ${rule?`<div class="sfr-life" aria-hidden="true"><i style="width:${life.toFixed(1)}%"></i></div>`:''}
    ${rule&&r.k!=='ok'?`<footer>${sfAskBtn({area:S.sf.area,cert:rule.cert_type_id,type:r.exp?'renewal':'new',emps:[r.e.emp_code]},r.exp?'ขอต่ออายุให้คนนี้':'ขออบรมให้คนนี้','ghost')}</footer>`:''}</article>`;
}
function drawDashTable(){
  const body=$('#sfDashBody');if(!body)return;
  const {rows,rule}=sfDashRows();const q=norm(S.sf.q);
  const list=rows.filter(r=>(S.sf.filter==='all'||r.k===S.sf.filter)&&(!q||norm(r.e.full_name+' '+r.e.emp_code).includes(q)));
  body.innerHTML=list.map(r=>sfPersonCard(r,rule)).join('')
    ||`<div class="jbl-empty"><b>${rows.length?'ไม่มีคนที่ตรงกับตัวกรอง':'ยังไม่มีข้อมูลทีมงาน'}</b><span>${rows.length?'ลองเลือกสถานะอื่น หรือล้างคำค้น':`ทะเบียน HR ของแผนก ${esc(DEPT())} ยังว่าง`}</span></div>`;
  const s=$('#sfShown');if(s)s.innerHTML=`<b>${list.length} คน</b><span>จาก ${rows.length} คน · เรียงหมดก่อนขึ้นก่อน · กดการ์ดเพื่อดูใบรับรองและรูปหน้าบัตรทั้งหมด</span>`;
  document.querySelectorAll('[data-sf-filter]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.sfFilter===S.sf.filter));
}
/* the area picker: open / close, search inside it without a redraw */
function sfApSet(on){S.sf.ap=on;const w=$('.sfr-ap');if(!w)return;w.classList.toggle('open',on);const p=w.querySelector('.sfr-app');if(p)p.hidden=!on;const b=w.querySelector('[data-sf-ap]');if(b)b.setAttribute('aria-expanded',on);
  if(on)setTimeout(()=>{const i=$('#sf-aq');if(i)i.focus();const c=w.querySelector('.sfr-ai.on');if(c)c.scrollIntoView({block:'nearest'})},20)}
document.addEventListener('click',e=>{if(S.sf.ap&&S.view==='safety'&&!e.target.closest('.sfr-ap'))sfApSet(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.sf.ap){sfApSet(false);const b=$('[data-sf-ap]');if(b)b.focus()}});

/* ---------- one person: every certificate + ID-card photos ---------- */
function sfOpen(title,sub,body,foot,wide){
  $('#sfDlgTitle').textContent=title;$('#sfDlgSub').textContent=sub||'';$('#sfDlgBody').innerHTML=body;$('#sfDlgFoot').innerHTML=foot||'<span class="grow"></span><button type="button" class="btn" data-sf-close>ปิด</button>';
  const d=$('#sfDlg');d.classList.toggle('wide',!!wide);d.classList.remove('rf');if(!d.open)d.showModal();
}
async function openPerson(code){
  const e=(SF.emps||[]).find(x=>x.emp_code===code)||{emp_code:code,full_name:code};
  sfOpen(e.full_name,`${e.emp_code} · ${e.position_code||'—'}`,loading());
  try{
    const [cr,ph]=await sfTimeout(Promise.all([
      sfDb().from('certificates').select('*, cert_types(name), areas(name)').eq('emp_code',code).order('issued_date',{ascending:false}),
      sfDb().from('attachments').select('*').eq('emp_code',code).eq('kind','id_card_photo').order('uploaded_at',{ascending:false})]));
    if(cr.error||ph.error)throw cr.error||ph.error;
    const warn=new Map(SAFE.rules.map(r=>[`${r.area_id}|${r.cert_type_id}`,r.warn_days_before]));
    const photos=ph.data||[];
    if(!$('#sfDlg').open)return;
    sfPhFree();const tok=++SFPH.tok;SFPH.list=photos;
    const certs=cr.data||[];
    $('#sfDlgBody').innerHTML=`<h4 class="sf-h">ใบรับรองทั้งหมด (${certs.length})</h4>
      ${certs.map(c=>{const k=certStatus(c.expiry_date,warn.get(`${c.area_id}|${c.cert_type_id}`)??30);
        return `<div class="sf-cert"><div><b>${esc((c.cert_types||{}).name||c.cert_type_id)}</b><span>${esc((c.areas||{}).name||c.area_id||'ทั่วไป')}</span>
          <small>ออก ${esc(sfDate(c.issued_date))} · หมดอายุ ${esc(sfDate(c.expiry_date))}${c.cert_number?` · เลขที่ ${esc(c.cert_number)}`:''}</small>${c.card_issued?'<small class="ok">✓ ออกบัตรแล้ว</small>':''}</div>
          <div>${sfDot(k)} ${sfPill(k,KIND_LABEL[k])}</div></div>`}).join('')||'<p class="hint">ยังไม่มีใบรับรอง</p>'}
      <h4 class="sf-h">รูปหน้าบัตรที่แนบไว้ (${photos.length})</h4>
      ${photos.length?`<div class="sf-photos">${photos.map((p,i)=>`<figure class="sfr-ph is-load" data-sf-ph="${i}"><div class="sfr-phb"><span class="sfr-phmsg">กำลังโหลดรูป…</span></div><figcaption>${esc(sfDate(p.uploaded_at))}</figcaption></figure>`).join('')}</div>`:'<p class="hint">ยังไม่มีรูปแนบ</p>'}`;
    photos.forEach((p,i)=>sfPhLoad(p,i,tok));
  }catch(err){$('#sfDlgBody').innerHTML=sfError((err&&err.message)||String(err))}
}
/* ID-card photos: the bytes come through sb.storage.download (the same signed-in read as the ดาวน์โหลด button — a signed
   link drew broken pictures), the type is read from the first bytes, then shown from a blob: URL freed when the dialog changes.
   Pictures (JPEG / PNG / GIF / WebP, or a data:image text) show as a thumbnail that opens large; PDF opens in a new tab;
   anything else (HEIC from iPhones, SVG, unknown) = a tile with ดาวน์โหลด (SVG is never opened: it could run script). */
const SFPH={urls:[],tok:0,list:[],items:[]};
function sfPhFree(){SFPH.urls.forEach(u=>URL.revokeObjectURL(u));SFPH.urls=[];SFPH.items=[]}
async function sfPhBlob(path){
  const {data,error}=await sfTimeout(sb.storage.from('safety-docs').download(path));if(error)throw error;
  const h=new Uint8Array(await data.slice(0,16).arrayBuffer());const s=String.fromCharCode(...h);
  if(s.startsWith('data:image/')&&!s.startsWith('data:image/svg')){const t=(await data.text()).trim();return {kind:'img',url:t,blob:data}}
  const type=h[0]===0xFF&&h[1]===0xD8?'image/jpeg':s.startsWith('\x89PNG')?'image/png':s.startsWith('GIF8')?'image/gif':s.startsWith('RIFF')&&s.slice(8,12)==='WEBP'?'image/webp'
    :s.startsWith('%PDF')?'application/pdf':s.slice(4,8)==='ftyp'&&/^(hei|hev|mif|msf|avi)/.test(s.slice(8,11))?(s.slice(8,11)==='avi'?'image/avif':'image/heic'):'';
  if(!type||type==='image/heic')return {kind:type?'heic':'other',blob:data};
  const url=URL.createObjectURL(new Blob([data],{type}));SFPH.urls.push(url);
  return {kind:type==='application/pdf'?'pdf':'img',url,blob:data,type};
}
async function sfPhLoad(p,i,tok){
  let r;try{r=await sfPhBlob(p.storage_path)}catch(err){r={kind:'err',msg:String((err&&err.message)||err)}}
  if(tok!==SFPH.tok)return;SFPH.items[i]=r;
  const f=document.querySelector(`#sfDlgBody [data-sf-ph="${i}"]`);if(!f)return;f.classList.remove('is-load');
  const box=f.querySelector('.sfr-phb');
  if(r.kind==='img'){box.innerHTML=`<button type="button" class="sfr-phi" data-sf-phopen="${i}" title="ดูรูปใหญ่"><img src="${esc(r.url)}" alt="รูปหน้าบัตร ${esc(sfDate(p.uploaded_at))}"></button>`;
    const im=box.querySelector('img');im.onerror=()=>{f.classList.add('is-bad');box.innerHTML=`<span class="sfr-phmsg">เปิดรูปนี้ไม่ได้</span><button type="button" class="btn sm" data-sf-phdl="${i}">ดาวน์โหลด</button>`}}
  else if(r.kind==='pdf')box.innerHTML=`<a class="sfr-phi pdf" href="${esc(r.url)}" target="_blank" rel="noopener"><b>PDF</b><span class="sfr-phmsg">กดเพื่อเปิด</span></a>`;
  else if(r.kind==='err'){f.classList.add('is-bad');box.innerHTML=`<span class="sfr-phmsg">${/not.?found|denied|403|400|404/i.test(r.msg)?'ไม่มีสิทธิ์ หรือไม่พบไฟล์':'โหลดไม่สำเร็จ'}</span>`}
  else box.innerHTML=`<span class="sfr-phmsg">${r.kind==='heic'?'รูป HEIC (iPhone) · เบราว์เซอร์แสดงไม่ได้':'ไฟล์ชนิดนี้แสดงตัวอย่างไม่ได้'}</span><button type="button" class="btn sm" data-sf-phdl="${i}">ดาวน์โหลด</button>`;
}
function sfPhName(i){const p=SFPH.list[i]||{};const r=SFPH.items[i]||{};const base=String(p.note||p.storage_path||'รูปหน้าบัตร').split('/').pop();
  const ext=r.type==='image/png'?'.png':r.type==='image/jpeg'?'.jpg':r.type==='application/pdf'?'.pdf':r.kind==='heic'?'.heic':'';return /\.[a-z0-9]{2,5}$/i.test(base)?base:base+ext}
async function sfPhDownload(i){const r=SFPH.items[i];if(!r||!r.blob)return;await (downloads||browserDownloads).save({filename:sfPhName(i),data:r.blob})}
function sfPhOpen(i){const r=SFPH.items[i];if(!r||r.kind!=='img')return;
  let d=$('#sfPhDlg');if(!d){d=document.createElement('dialog');d.id='sfPhDlg';d.className='sfr-phdlg';d.setAttribute('aria-label','รูปหน้าบัตร');document.body.appendChild(d);
    d.addEventListener('click',e=>{if(e.target===d||e.target.closest('[data-sfph-close]'))d.close();const b=e.target.closest('[data-sfph-dl]');if(b)sfPhDownload(+b.dataset.sfphDl)})}
  const p=SFPH.list[i]||{};
  d.innerHTML=`<figure><img src="${esc(r.url)}" alt="รูปหน้าบัตร ${esc(sfDate(p.uploaded_at))}"><figcaption><span>อัปโหลด ${esc(sfDate(p.uploaded_at))}</span><span class="grow"></span><button type="button" class="btn sm" data-sfph-dl="${i}">ดาวน์โหลด</button><button type="button" class="btn sm primary" data-sfph-close>ปิด</button></figcaption></figure>`;
  if(!d.open)d.showModal();
}
$('#sfDlg')&&$('#sfDlg').addEventListener('close',()=>{delete $('#sfDlg').dataset.rq;SFPH.tok++;const p=$('#sfPhDlg');if(p&&p.open)p.close();sfPhFree()});

/* ---------- คำขอของฉัน: every request this department sent ---------- */
async function loadReqs(){
  const reqs=await safePages(()=>sfDb().from('training_requests').select('*, areas(name), cert_types(name)').eq('dept_id',DEPT()),'requested_at');
  const ids=reqs.map(r=>r.id);
  const people=await sfChunkIn(ids,part=>sfDb().from('request_people').select('request_id,emp_code').in('request_id',part)).catch(()=>[]);
  const n=new Map();people.forEach(p=>{if(!n.has(p.request_id))n.set(p.request_id,[]);n.get(p.request_id).push(p.emp_code)});
  /* อบรมแล้ว / ทำข้อสอบแล้ว kept in this app (app_settings bu1wp_sftr:<request id>, v4.88.0) */
  const att=new Map();try{(await Store.all('sftr')).forEach(a=>att.set(a.id,a))}catch(e){}
  /* emps = HR codes in the request (notices for the people in it, js/features/safety-notify.js) */
  return reqs.map(r=>Object.assign({},r,{areaName:(r.areas||{}).name||r.requested_area_name||null,certName:(r.cert_types||{}).name||null,peopleCount:(n.get(r.id)||[]).length,emps:n.get(r.id)||[],att:att.get(r.id)||null}))
    .sort((a,b)=>String(b.requested_at).localeCompare(String(a.requested_at)));
}
const RQ_C={ok:'var(--good)',warn:'var(--warn)',info:'var(--accent)',none:'var(--muted)',bad:'var(--crit)'};
/* the 5-step road of a request (same look as the road on ใบรับคำร้อง cards) */
function rqRoad(s,cls){
  if(s==='returned')return `<p class="sfr-rqoff is-ret">แอป Safety ส่งกลับให้แก้ไข · Planner แก้รายชื่อ / รายละเอียด แล้วกด "ส่งใหม่"</p>`;
  if(s==='cancelled'||s==='draft')return `<p class="sfr-rqoff">${s==='draft'?'Draft · เคยขอพื้นที่นี้มาแล้ว เจ้าหน้าที่ความปลอดภัยจะตัดสินว่าจะรับคำขอนี้หรือไม่':'ยกเลิกคำขอแล้ว'}</p>`;
  const i=RQ_STEPS.indexOf(s);
  return `<ol class="jb-path sfr-road ${cls||''}" aria-label="ขั้นตอน ${esc((RQ_STATUS[s]||[])[1]||s)}">${RQ_STEPS.map((x,j)=>`<li class="${j<i||s==='completed'?'done':j===i?'now':'todo'}" title="${esc(RQ_STATUS[x][1])}"><i aria-hidden="true"></i><span>${esc(RQ_STATUS[x][1])}</span></li>`).join('')}</ol>`;
}
const rqOpen=x=>!['completed','cancelled','draft'].includes(x.status);
function drawReqs(){
  sfLoad('reqs',loadReqs);sfLoad('emps',loadEmps);
  if(SF.err.reqs&&!SF.reqs){sfPut('',sfError(SF.err.reqs));return}
  if(!SF.reqs){sfPut('',loading());return}
  const all=SF.reqs;const f=S.sf.rqf||'';const q=norm(S.sf.rq);
  const cnt=s=>all.filter(x=>x.status===s).length;
  const st=[['','ทั้งหมด',all.length],['open','กำลังดำเนินการ',all.filter(rqOpen).length]].concat(RQ_STEPS.map((s,i)=>[s,`${i+1} · ${RQ_STATUS[s][1]}`,cnt(s)]));
  if(cnt('returned'))st.splice(2,0,['returned','ส่งกลับให้แก้ไข',cnt('returned'),'',isPlanner()?'alert':'']);
  if(cnt('draft'))st.push(['draft','Draft',cnt('draft')]);if(cnt('cancelled'))st.push(['cancelled','ยกเลิก',cnt('cancelled')]);
  const list=all.filter(x=>(!f||(f==='open'?rqOpen(x):x.status===f))&&(!q||norm([reqCode(x.request_no,x.requested_at,x.id),x.areaName,x.certName,x.course_name,x.requested_by,RQ_TYPE[x.request_type]].join(' ')).includes(q)));
  const head=`<div class="jbl-stats sfr-stats" role="group" aria-label="กรองตามขั้นตอน">${st.map(x=>sfSt('data-sf-rqf',f,x)).join('')}</div>
    <div class="jbl-tools">${sfQ('sf-rq','ค้นหารหัสคำขอ · พื้นที่ · ใบรับรอง · ผู้จอง',S.sf.rq)}</div>`;
  const vw=sfViewer();
  sfPut(head,`<p class="jbl-meta"><b>${list.length} คำขอ</b><span>คำขออบรมที่ ${esc(DEPT())} ส่ง · สถานะเปลี่ยนโดยเจ้าหน้าที่ความปลอดภัยในแอป Safety · ${vw?'กดการ์ดเพื่อดูรายละเอียด และติ๊ก อบรมแล้ว / ทำข้อสอบแล้ว ของตัวเองหลังวันอบรม':'กดการ์ดเพื่อดูรายละเอียด แก้รายชื่อ หรือยกเลิก'}</span></p>
    <div class="jbl-grid sfr-rqg" id="sfRqList">${list.map(rqCard).join('')||`<div class="jbl-empty"><b>${all.length?'ไม่มีคำขอที่ตรงกับตัวกรอง':'ยังไม่เคยส่งคำขออบรม'}</b><span>${all.length?'ลองเลือกขั้นตอนอื่น หรือล้างคำค้น':vw?'เมื่อ Planner ส่งคำขออบรม จะแสดงที่นี่':'กด "+ ขออบรม" มุมขวาบนเพื่อส่งคำขอแรก'}</span></div>`}</div>`);
}
function rqCard(x){
  const k=(RQ_STATUS[x.status]||['none'])[0];const sess=RQ_SESSION[x.session];
  return `<article class="jbl-card sfr-rq st-${esc(x.status)}" data-sf-req="${esc(x.id)}" tabindex="0" role="button" style="--c:${RQ_C[k]||RQ_C.none}" aria-label="${esc(`${reqCode(x.request_no,x.requested_at,x.id)} ${x.areaName||''} ${(RQ_STATUS[x.status]||[])[1]||''}`)}">
    <header><b class="jbl-pn mono">${esc(reqCode(x.request_no,x.requested_at,x.id))}</b>${rqPill(x.status)}</header>
    <div class="jbl-cust"><b>${esc(x.areaName||'—')}</b><span>${esc(x.certName||'ยังไม่ระบุใบรับรอง')}${x.course_name?' · '+esc(x.course_name):''}</span></div>
    <dl class="jbl-info"><div><dt>ส่งคำขอ</dt><dd>${esc(sfDate(x.requested_at))}</dd></div><div><dt>วันอบรม</dt><dd>${x.training_date?`${esc(sfDate(x.training_date))}${sess?`<small>${esc(sess)}</small>`:''}`:'<span class="hint">ยังไม่นัด</span>'}</dd></div><div><dt>ผู้เข้าอบรม</dt><dd>${x.peopleCount} คน</dd></div></dl>
    ${sftrChip(x)}${rqRoad(x.status)}
    <footer class="sfr-rqby"><span>ผู้จอง ${esc(String(x.requested_by||'—').split('@')[0])}${x.work_date?` · วันปฏิบัติงาน ${esc(sfDate(x.work_date))}`:''}</span><span class="sfr-tp">${esc(RQ_TYPE[x.request_type]||'')}</span></footer></article>`;
}
const RQ={id:null,people:null,events:[],editing:false,sel:new Set(),q:'',cancel:false,detail:false,err:'',busy:false};
const rqOf=id=>(SF.reqs||[]).find(x=>x.id===id)||null;
async function openRequest(id){
  RQ.id=id;RQ.files=null;RQ.filesErr='';RQ.th=new Map();if(typeof sfxFree==='function'){sfxFree(RQX.items);RQX.items=[];RQX.busy=false;sfxLoad(id)}RQ.people=null;RQ.events=[];RQ.editing=false;RQ.q='';RQ.cancel=false;RQ.detail=false;RQ.err='';RQ.busy=false;RQA.draft.clear();drawRequest();
  /* the latest อบรมแล้ว / ทำข้อสอบแล้ว (someone else may have ticked since the list was read) */
  Store.get('sftr',id).then(a=>{const r=rqOf(id);if(r&&a){r.att=a;if(RQ.id===id&&!RQA.draft.size&&!RQ.detail&&!RQ.cancel)drawRequest()}}).catch(()=>{});
  try{
    const [p,ev]=await sfTimeout(Promise.all([sfDb().from('request_people').select('emp_code,result,note').eq('request_id',id),
      sfDb().from('training_request_events').select('*').eq('request_id',id).order('created_at',{ascending:false})]));
    if(p.error)throw p.error;
    const codes=(p.data||[]).map(x=>x.emp_code);const known=new Set((SF.emps||[]).map(e=>e.emp_code));
    const missing=codes.filter(c=>!known.has(c));let extra=[];
    if(missing.length){const r=await coreDb().from('employees').select('emp_code,full_name,position_code').in('emp_code',missing);extra=r.data||[]}
    const names=new Map((SF.emps||[]).concat(extra).map(e=>[e.emp_code,e.full_name]));
    if(RQ.id!==id)return;
    RQ.people=(p.data||[]).map(x=>Object.assign({name:names.get(x.emp_code)||x.emp_code},x));RQ.events=ev.data||[];drawRequest();
  }catch(err){if(RQ.id===id){$('#sfDlgBody').innerHTML=sfError((err&&err.message)||String(err))}}
}
function drawRequest(){
  const r=rqOf(RQ.id);if(!r)return;
  /* people may be changed while the request is being prepared, or by the Planner when the Safety app sent it back (v4.88.0) */
  const open=sfCanWrite()&&(r.status==='requested'||r.status==='draft'||(r.status==='returned'&&isPlanner()));const step=RQ_STEPS.indexOf(r.status);
  const top=$('#sfDlgBody')&&$('#sfDlg').open&&$('#sfDlg').dataset.rq===r.id?$('#sfDlgBody').scrollTop:0;
  const f=(k,v)=>v?`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`:'';
  /* links open in a new tab (http / https only), phone numbers dial (telLinks) */
  const fl=(k,v)=>{v=String(v||'').trim();if(!v)return '';const u=/^https?:\/\/\S+$/i.test(v)?v:/^(www\.|teams\.|meet\.|zoom\.|[\w-]+\.zoom\.us)\S*$/i.test(v)?'https://'+v:'';
    return u?`<div><dt>${k}</dt><dd class="sfr-link"><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a><button type="button" class="btn sm" data-sf-copy="${esc(v)}">คัดลอก</button></dd></div>`:f(k,v)};
  const ft=(k,v)=>v?`<div><dt>${k}</dt><dd>${telLinks(v)}</dd></div>`:'';
  const ppl=RQ.people;const passed=ppl?ppl.filter(x=>x.result==='passed').length:0;const showRes=r.status==='completed'||r.status==='awaiting_card';
  let body=`<div class="sf-status sfr-rqst"><div>${rqPill(r.status)} <span class="sfr-tp">${esc(RQ_TYPE[r.request_type]||'')}</span>${step>=0?` <small class="hint">ขั้นที่ ${step+1} จาก ${RQ_STEPS.length}</small>`:''}</div>${rqRoad(r.status)}</div>
    ${rqBanners(r)}${RQ.cancel?rqCancelBox(r):''}${RQ.detail?rqDetailForm(r):''}
    <h4 class="sf-h">รายละเอียดการนัดอบรม${r.status==='returned'&&isPlanner()&&sfCanWrite()&&!RQ.detail&&!RQ.cancel?' <button type="button" class="lnk" data-sf="rq-detail">แก้ไขรายละเอียด</button>':''}</h4>
    <dl class="sf-dl">${f('วันที่ส่งคำขอ',sfDate(r.requested_at))}${f('ผู้จอง',r.requested_by)}${f('ประเภทคำขอ',RQ_TYPE[r.request_type])}${f('ใบรับรอง',r.certName)}
      ${f('หลักสูตร',r.course_name)}${f('วันที่อบรม',r.training_date&&sfDate(r.training_date))}${f('รอบ',RQ_SESSION[r.session])}${f('เวลาอบรม',r.training_time)}${f('เวลารถออก',r.bus_time)}
      ${f('สถานที่',r.place)}${fl('ลิงก์ประชุม',r.meeting_link)}${ft('ผู้ประสานงาน',r.coordinator_name?r.coordinator_name+(r.coordinator_phone?' · '+r.coordinator_phone:''):'')}
      ${f('วันตรวจสุขภาพ',r.health_check_date&&sfDate(r.health_check_date))}${f('วันปฏิบัติงาน',r.work_date&&sfDate(r.work_date))}
      ${ft('ผู้ติดต่อเจ้าของงาน',[r.client_contact_name,r.client_contact_phone,r.client_contact_email].filter(Boolean).join(' · '))}${f('ข้อความถึงผู้วางแผน',r.message_to_planer)}${f('หมายเหตุ',r.note)}</dl>
    ${r.prep_note?`<p class="sf-note">เอกสารที่ต้องเตรียม: ${esc(r.prep_note)}</p>`:''}
    ${!r.course_name&&!r.training_date&&!r.place&&!r.prep_note?'<p class="hint">เจ้าหน้าที่ความปลอดภัยยังไม่ได้กรอกรายละเอียดนัดอบรม</p>':''}
    <h4 class="sf-h">รายชื่อ (${ppl?ppl.length:'…'} คน)${open&&!RQ.editing&&ppl?' <button type="button" class="lnk" data-sf="rq-edit">แก้ไขรายชื่อ</button>':''}</h4>`;
  if(!ppl)body+=loading();
  else if(RQ.editing){
    const q=norm(RQ.q);const list=(SF.emps||[]).filter(e=>!q||norm(e.full_name+' '+e.emp_code).includes(q));
    body+=`<input type="search" id="rq-q" placeholder="ค้นหาชื่อหรือรหัสพนักงาน" value="${esc(RQ.q)}" autocomplete="off">
      <div class="sf-pick" id="rqPick">${list.map(e=>`<label class="check"><input type="checkbox" data-rq-emp="${esc(e.emp_code)}"${RQ.sel.has(e.emp_code)?' checked':''}> ${esc(e.full_name)} <small class="hint">${esc(e.emp_code)}</small></label>`).join('')||'<p class="hint">ไม่พบพนักงาน</p>'}</div>`;
  }else{const A=sftrState(r);
    body+=`${showRes?`<p class="${passed===ppl.length?'ok':'warn'}"><b>ผ่าน ${passed}/${ppl.length} คน</b></p>`:''}${A.show?sftrHead(r,ppl,A):''}
      <ul class="sf-people${A.show?' sfr-att':''}">${ppl.map(p=>`<li><span>${esc(p.name)}${p.note?`<small>${esc(p.note)}</small>`:''}</span>${A.show?sftrTicks(r,p,A):''}${showRes?sfPill(...(RQ_RESULT[p.result]||RQ_RESULT.pending)):''}</li>`).join('')||'<li class="hint">ไม่มีรายชื่อ</li>'}</ul>`}
  if(typeof sfxFilesHtml==='function'&&!RQ.editing&&!RQ.cancel&&!RQ.detail)body+=sfxFilesHtml(r);/* หนังสือยินยอม / ไฟล์แนบ (v4.89.0) */
  if(RQ.events.length)body+=`<h4 class="sf-h">ประวัติการแก้ไข</h4><ul class="sf-events">${RQ.events.map(e=>`<li><b>${esc(RQ_EVENT[e.action]||e.action)}</b> — ${esc(e.actor||'')}${e.detail?`<span>${esc(e.detail)}</span>`:''}<small>${esc(sfDate(e.created_at))}</small></li>`).join('')}</ul>`;
  const bz=RQ.busy?' disabled':'';const nd=sftrChanges(r).length;
  const foot=RQ.editing?`<span class="grow"></span><button type="button" class="btn" data-sf="rq-edit-cancel">ยกเลิก</button><button type="button" class="btn primary" data-sf="rq-edit-save">บันทึกรายชื่อ</button>`
    :RQ.cancel?`<span class="grow"></span><button type="button" class="btn" data-sf="rq-cancel-back"${bz}>กลับ</button><button type="button" class="btn danger" data-sf="rq-cancel-go"${bz}>${RQ.busy?'กำลังยกเลิก…':'ยืนยันยกเลิกคำขอ'}</button>`
    :RQ.detail?`<span class="grow"></span><button type="button" class="btn" data-sf="rq-detail-back"${bz}>กลับ</button><button type="button" class="btn primary" data-sf="rq-detail-save"${bz}>${RQ.busy?'กำลังบันทึก…':'บันทึกรายละเอียด'}</button>`
    :`${sfCanWrite()?'<button type="button" class="btn danger" data-sf="rq-delete" title="ลบคำขอออกจากระบบถาวร">ลบถาวร</button>':''}${rqCanCancel(r)?'<button type="button" class="btn" data-sf="rq-cancel">ยกเลิกคำขอ</button>':''}<span class="grow"></span>
      ${nd?`<button type="button" class="btn" data-sf="att-undo"${bz}>ล้างที่ติ๊ก</button><button type="button" class="btn primary" data-sf="att-save"${bz} title="บันทึกในระบบนี้และส่งให้แอป Safety Training">${RQ.busy?'กำลังส่ง…':`บันทึกและส่ง (${nd})`}</button>`
        :r.status==='returned'&&isPlanner()&&sfCanWrite()?`<button type="button" class="btn primary" data-sf="rq-resub"${bz}>${RQ.busy?'กำลังส่ง…':'ส่งใหม่ให้เจ้าหน้าที่'}</button>`:''}
      <button type="button" class="btn${nd||r.status==='returned'&&isPlanner()?'':' primary'}" data-sf-close>ปิด</button>`;
  sfOpen(`${reqCode(r.request_no,r.requested_at,r.id)} · ${r.areaName||'—'}`,'รายละเอียดคำขอ',body,foot);
  $('#sfDlg').dataset.rq=r.id;if(top)$('#sfDlgBody').scrollTop=top;if(RQ.files&&typeof sfxThumbs==='function')sfxThumbs();
}
async function rqSavePeople(){
  if(!sfGuard())return;const r=rqOf(RQ.id);if(!r||!RQ.people)return;
  const before=new Set(RQ.people.map(p=>p.emp_code));const add=[...RQ.sel].filter(c=>!before.has(c));const del=[...before].filter(c=>!RQ.sel.has(c));
  if(!add.length&&!del.length){RQ.editing=false;drawRequest();return}
  try{
    if(del.length){const {error}=await sfDb().from('request_people').delete().eq('request_id',r.id).in('emp_code',del);if(error)throw error}
    if(add.length){const {error}=await sfDb().from('request_people').insert(add.map(c=>({request_id:r.id,emp_code:c})));if(error)throw error}
    const detail=[add.length&&'เพิ่ม: '+add.map(empName).join(', '),del.length&&'ลบ: '+del.map(empName).join(', ')].filter(Boolean).join(' · ');
    await sfDb().from('training_request_events').insert({request_id:r.id,action:'people_updated',detail});
    r.peopleCount=RQ.sel.size;toast('บันทึกรายชื่อแล้ว');openRequest(r.id);sfLoad('reqs',loadReqs,true);
  }catch(err){toast('บันทึกรายชื่อไม่สำเร็จ: '+((err&&err.message)||err))}
}
/* ยกเลิกคำขอ (v4.88.0, user 4 Dec 2026: "เวลา planer จะกดยกเลิกอบรม ให้ planer กดยกเลิกและแจ้งเหตุผล"; chose every step before
   เสร็จสิ้น · Planner only): the reason goes to the Safety app as the "cancelled" history line */
const rqCanCancel=r=>!!r&&sfCanWrite()&&isPlanner()&&!['completed','cancelled'].includes(r.status);
const RQ_WHY=['งานลูกค้ายกเลิก','เลื่อนงาน / ยังไม่ต้องใช้บัตร','เปลี่ยนคนเข้าอบรม','ส่งคำขอซ้ำ'];
function rqCancelBox(r){
  const booked=['booking_sent','scheduled','awaiting_card'].includes(r.status);
  return `<section class="sfr-ban is-can sfr-cbox"><b>ยกเลิกคำขอ ${esc(reqCode(r.request_no,r.requested_at,r.id))}</b>
    ${booked?`<p>เจ้าหน้าที่ความปลอดภัย${r.status==='booking_sent'?'ส่งคำขอจองรอบอบรมไปแล้ว':r.status==='scheduled'?'นัดอบรมไว้แล้ว':'อบรมไปแล้ว กำลังรอออกบัตร'} — เหตุผลจะส่งไปที่แอป Safety ให้เจ้าหน้าที่ยกเลิกรอบต่อ</p>`:''}
    <div class="sfr-why">${RQ_WHY.map(w=>`<button type="button" class="btn sm" data-rq-why="${esc(w)}">${esc(w)}</button>`).join('')}</div>
    <label class="lbl" for="rq-why">เหตุผลที่ยกเลิก <span class="req">*</span></label>
    <textarea id="rq-why" rows="2" maxlength="300" placeholder="เช่น ลูกค้าเลื่อนงานไปปีหน้า">${esc(RQ.why||'')}</textarea>
    ${RQ.err?`<p class="form-err">${esc(RQ.err)}</p>`:''}</section>`;
}
async function rqCancel(){
  if(!sfGuard()||RQ.busy)return;const r=rqOf(RQ.id);if(!rqCanCancel(r))return;
  const why=(($('#rq-why')||{}).value||'').trim();RQ.why=why;
  if(!why){RQ.err='พิมพ์หรือเลือกเหตุผลที่ยกเลิกก่อน';drawRequest();const w=$('#rq-why');if(w)w.focus();return}
  RQ.busy=true;RQ.err='';drawRequest();
  try{const {error}=await sfDb().from('training_requests').update({status:'cancelled'}).eq('id',r.id);if(error)throw error;
    const ok=await sfEvent(r.id,'cancelled','เหตุผล: '+why);
    r.status='cancelled';sfnSelf(r.id,'cancelled');/* not announced back here */
    toast(ok?'ยกเลิกคำขอแล้ว · ส่งเหตุผลให้แอป Safety แล้ว':'ยกเลิกคำขอแล้ว แต่ส่งเหตุผลให้แอป Safety ไม่สำเร็จ — แจ้งเจ้าหน้าที่เอง');
    RQ.why='';RQ.busy=false;openRequest(r.id);sfLoad('reqs',loadReqs,true)}
  catch(err){RQ.busy=false;RQ.err='ยกเลิกไม่สำเร็จ: '+((err&&err.message)||err);drawRequest()}
}
/* a history line for the Safety officer. An action the Safety app does not accept yet (a check on the column) is written as a
   people_updated line with its name in front, so the officer still sees it (docs/REQUEST-SAFETY-TRAINING.md asks for the actions) */
async function sfEvent(rid,action,detail){
  try{const {error}=await sfDb().from('training_request_events').insert({request_id:rid,action,detail:detail||null});if(!error)return true;
    if(action==='people_updated'||action==='cancelled'||!/^(23514|22P02)$/.test(String(error.code||'')))return false;
    const r2=await sfDb().from('training_request_events').insert({request_id:rid,action:'people_updated',detail:`[${RQ_EVENT[action]||action}] ${detail||''}`.trim()});return !r2.error}
  catch(e){return false}
}
const sfnSelf=(id,st)=>{if(typeof SFN==='object')SFN.self.add(id+'|'+st)};
/* the latest history line of an action (newest first in RQ.events) */
const rqLast=a=>RQ.events.find(e=>e.action===a)||null;
/* cancelled: the reason · returned: why the Safety app sent it back + the Planner's way out */
function rqBanners(r){
  if(r.status==='cancelled'){const e=rqLast('cancelled');const why=e&&e.detail?String(e.detail).replace(/^เหตุผล:\s*/,''):'';
    return `<section class="sfr-ban is-can"><b>ยกเลิกคำขอแล้ว</b>${why?`<p>เหตุผล: ${esc(why)}</p>`:'<p class="hint">ไม่ได้ระบุเหตุผล</p>'}${e?`<small>${esc(e.actor||'')} · ${esc(sfDate(e.created_at))}</small>`:''}</section>`}
  if(r.status!=='returned')return '';
  const e=rqLast('returned');const why=r.return_reason||(e&&e.detail)||r.message_to_planer||'';
  const pl=isPlanner()&&sfCanWrite();
  return `<section class="sfr-ban is-ret"><b>แอป Safety ส่งคำขอนี้กลับให้แก้ไข</b>
    ${why?`<p>สิ่งที่ต้องแก้: ${esc(why)}</p>`:'<p class="hint">เจ้าหน้าที่ไม่ได้ระบุสิ่งที่ต้องแก้ — ดูประวัติด้านล่าง หรือสอบถามเจ้าหน้าที่</p>'}
    ${e||r.returned_at?`<small>${esc((e&&e.actor)||r.returned_by||'')} · ${esc(sfDate((e&&e.created_at)||r.returned_at))}</small>`:''}
    ${pl&&!RQ.cancel&&!RQ.detail&&!RQ.editing?`<ol class="sfr-steps"><li>กด "แก้ไขรายชื่อ" หรือ "แก้ไขรายละเอียด" แล้วแก้ตามที่เจ้าหน้าที่แจ้ง</li><li>เขียนบอกเจ้าหน้าที่ว่าแก้อะไร (ถ้ามี)</li><li>กด "ส่งใหม่ให้เจ้าหน้าที่" ด้านล่าง คำขอจะกลับไปขั้นเตรียมเอกสาร</li></ol>
      <label class="lbl" for="rq-resub">ข้อความถึงเจ้าหน้าที่</label><textarea id="rq-resub" rows="2" maxlength="300" placeholder="เช่น เปลี่ยนคนจากนาย ก เป็นนาย ข แล้ว แนบใบรับรองแพทย์ใหม่แล้ว">${esc(RQ.resub||'')}</textarea>`
      :!pl?'<p class="hint">รอ Planner แก้ไขและส่งใหม่</p>':''}
    ${RQ.err&&!RQ.cancel&&!RQ.detail?`<p class="form-err">${esc(RQ.err)}</p>`:''}</section>`;
}
/* ส่งใหม่: back to เตรียมเอกสาร + a "resubmitted" line with the Planner's note */
async function rqResubmit(){
  if(!sfGuard()||RQ.busy)return;const r=rqOf(RQ.id);if(!r||r.status!=='returned'||!isPlanner())return;
  const note=(($('#rq-resub')||{}).value||'').trim();RQ.resub=note;
  if(!confirm(`ส่งคำขอ ${reqCode(r.request_no,r.requested_at,r.id)} กลับไปให้เจ้าหน้าที่ความปลอดภัยใช่ไหม?`))return;
  RQ.busy=true;RQ.err='';drawRequest();
  try{const {error}=await sfDb().from('training_requests').update({status:'requested'}).eq('id',r.id);if(error)throw error;
    const ok=await sfEvent(r.id,'resubmitted',note||'แก้ไขตามที่แจ้งแล้ว');
    r.status='requested';sfnSelf(r.id,'requested');RQ.resub='';RQ.busy=false;
    toast(ok?'ส่งคำขอใหม่ให้เจ้าหน้าที่แล้ว':'ส่งคำขอใหม่แล้ว แต่บันทึกข้อความถึงเจ้าหน้าที่ไม่สำเร็จ');openRequest(r.id);sfLoad('reqs',loadReqs,true)}
  catch(err){RQ.busy=false;RQ.err='ส่งใหม่ไม่สำเร็จ: '+((err&&err.message)||err);drawRequest()}
}
/* แก้ไขรายละเอียด (returned only, Planner): the fields this app wrote when the request was sent */
const RQ_DF=[['training_date','วันที่อยากอบรม','date'],['session','รอบ','session'],['health_check_date','วันตรวจสุขภาพ','date'],['work_date','วันที่ปฏิบัติงาน','date'],
  ['client_contact_name','ผู้ติดต่อเจ้าของงาน · ชื่อ','text'],['client_contact_phone','ผู้ติดต่อ · เบอร์โทร','tel'],['client_contact_email','ผู้ติดต่อ · อีเมล','email'],['note','หมายเหตุ','area']];
function rqDetailForm(r){
  const v=k=>k.endsWith('_date')?String(r[k]||'').slice(0,10):r[k]||'';
  const fld=([k,l,t])=>`<div class="field${t==='area'?' wide':''}"><label class="lbl" for="rqd-${k}">${l}</label>${t==='area'?`<textarea id="rqd-${k}" rows="2">${esc(v(k))}</textarea>`
    :t==='session'?`<select id="rqd-${k}"><option value="">— ไม่ระบุ —</option>${Object.entries(RQ_SESSION).map(([x,n])=>`<option value="${x}"${v(k)===x?' selected':''}>${n}</option>`).join('')}</select>`
    :`<input type="${t}" id="rqd-${k}" value="${esc(v(k))}">`}</div>`;
  return `<section class="sfr-ban sfr-dform"><b>แก้ไขรายละเอียดคำขอ</b><div class="sfr-dgrid">${RQ_DF.map(fld).join('')}</div>${RQ.err?`<p class="form-err">${esc(RQ.err)}</p>`:''}</section>`;
}
async function rqDetailSave(){
  if(!sfGuard()||RQ.busy)return;const r=rqOf(RQ.id);if(!r||r.status!=='returned'||!isPlanner())return;
  const up={},ch=[];
  RQ_DF.forEach(([k,l])=>{const el=$('#rqd-'+k);if(!el)return;const nv=el.value.trim()||null;const ov=(k.endsWith('_date')?String(r[k]||'').slice(0,10):r[k])||null;
    if(nv!==ov){up[k]=nv;ch.push(`${l}: ${ov==null?'—':k.endsWith('_date')?sfDate(ov):k==='session'?RQ_SESSION[ov]||ov:ov} → ${nv==null?'—':k.endsWith('_date')?sfDate(nv):k==='session'?RQ_SESSION[nv]||nv:nv}`)}});
  if(!ch.length){RQ.detail=false;drawRequest();return}
  RQ.busy=true;RQ.err='';drawRequest();
  try{const {error}=await sfDb().from('training_requests').update(up).eq('id',r.id);if(error)throw error;
    Object.assign(r,up);await sfEvent(r.id,'details_updated',ch.join(' · '));
    RQ.busy=false;RQ.detail=false;toast('บันทึกรายละเอียดแล้ว · อย่าลืมกด "ส่งใหม่ให้เจ้าหน้าที่"');openRequest(r.id);sfLoad('reqs',loadReqs,true)}
  catch(err){RQ.busy=false;RQ.err='บันทึกไม่สำเร็จ: '+((err&&err.message)||err);drawRequest()}
}

/* ---------- อบรมแล้ว / ทำข้อสอบแล้ว (v4.88.0, user 4 Dec 2026: "เวลาทีมงานอบรม ถ้าอบรมเสร็จแล้ว มีให้ติ๊กว่า อบรมแล้ว ทำข้อสอบแล้ว และให้ส่งข้อมูล
   ไปที่แอป Safety Training"; chose: kept here + a history line for the Safety app, proper columns asked for · Planner ticks everyone,
   a person ticks only their own line (ฉันคือพนักงาน → HR code)). Stored in app_settings bu1wp_sftr:<request id> =
   {reqId, code, people:{<emp_code>:{att:{at,by}|null, exam:{at,by}|null}}, updatedAt, updatedBy, unsent}. Ticks are staged
   (RQA.draft) and saved with one button; ทำข้อสอบแล้ว ticks อบรมแล้ว too, unticking อบรมแล้ว clears the exam. ---------- */
const RQA={draft:new Map()};
const SFTR_ST=['scheduled','awaiting_card','completed'];
function sftrState(r){
  const show=SFTR_ST.includes(r.status);const d=r.training_date?String(r.training_date).slice(0,10):'';
  const early=show&&r.status==='scheduled'&&!!d&&d>sfToday();
  return {show,early,d,can:show&&!early&&sfCanTick()};
}
/* who may save ticks: every level that may write Safety, plus ดูอย่างเดียว (perm.work, own line only — v4.89.1) */
const sfCanTick=()=>sfCanWrite()||(S.backend==='supabase'&&!isReadOnly()&&!!S.perm.work);
function sfTickGuard(){if(sfCanTick())return true;toast(isReadOnly()?SF_RO_MSG:'บัญชีนี้ไม่มีสิทธิ์บันทึก');return false}
const sftrMine=emp=>isPlanner()||(typeof sfnMyEmp==='function'&&!!sfnMyEmp()&&sfnMyEmp()===emp);
/* stored value of one person, then with the staged ticks on top */
const sftrStored=(r,emp)=>((r.att&&r.att.people)||{})[emp]||{};
function sftrVal(r,emp){const s=sftrStored(r,emp);const d=RQA.draft.get(emp);return {att:d&&'att' in d?d.att:!!s.att,exam:d&&'exam' in d?d.exam:!!s.exam}}
/* [emp, 'att'|'exam', on] that differ from what is stored */
function sftrChanges(r){if(!r||RQ.id!==r.id)return [];const out=[];
  RQA.draft.forEach((d,emp)=>{const s=sftrStored(r,emp);['att','exam'].forEach(k=>{if(k in d&&d[k]!==!!s[k])out.push([emp,k,d[k]])})});return out}
function sftrCount(r,emps){let a=0,x=0;(emps||[]).forEach(e=>{const s=sftrStored(r,e);if(s.att)a++;if(s.exam)x++});return {a,x,n:(emps||[]).length}}
function sftrChip(r){
  if(!SFTR_ST.includes(r.status)||!r.att)return '';const c=sftrCount(r,r.emps);if(!c.a&&!c.x)return '';
  return `<p class="sfr-attc${c.x===c.n?' all':''}"><span>อบรมแล้ว <b>${c.a}/${c.n}</b></span><span>ทำข้อสอบแล้ว <b>${c.x}/${c.n}</b></span>${r.att.unsent?'<em>ยังไม่ได้ส่งให้แอป Safety</em>':''}</p>`;
}
function sftrHead(r,ppl,A){
  const c=sftrCount(r,ppl.map(p=>p.emp_code));
  const pl=isPlanner();const me=typeof sfnMyEmp==='function'?sfnMyEmp():'';
  /* a person: say why nothing can be ticked (account not linked to a staff name / not in this request) */
  const who=pl?'Planner ติ๊กได้ทุกคน':!me?'ติ๊กได้เฉพาะชื่อของคุณ — ระบบยังไม่รู้ว่าบัญชีนี้คือพนักงานคนไหน เลือก "ฉันคือพนักงาน" ในหน้างานของฉันก่อน (ชื่อต้องจับคู่กับรหัส HR แล้ว)'
    :!ppl.some(p=>p.emp_code===me)?'ไม่มีชื่อของคุณในคำขอนี้ · ติ๊กได้เฉพาะชื่อของตัวเอง':'ติ๊กได้เฉพาะชื่อของคุณ';
  const tell=pl||(me&&ppl.some(p=>p.emp_code===me));
  return `<div class="sfr-atth"><b>บันทึกหลังอบรม</b><span>อบรมแล้ว ${c.a}/${c.n} · ทำข้อสอบแล้ว ${c.x}/${c.n}</span>
    ${A.early?`<small class="hint">ติ๊กได้ตั้งแต่วันอบรม ${esc(sfDate(A.d))}</small>`:A.can?`<small class="hint">${esc(who)}${tell?' · กด "บันทึกและส่ง" ด้านล่าง ระบบจะส่งให้แอป Safety ด้วย':''}</small>`:''}
    ${A.can&&pl&&ppl.length>1?`<span class="grow"></span><button type="button" class="btn sm" data-sfa-all="att">ติ๊กอบรมแล้วทุกคน</button><button type="button" class="btn sm" data-sfa-all="exam">ติ๊กทำข้อสอบทุกคน</button>`:''}
    ${r.att&&r.att.unsent&&!sftrChanges(r).length&&A.can?`<button type="button" class="btn sm" data-sf="att-resend">ส่งให้แอป Safety อีกครั้ง</button>`:''}</div>`;
}
function sftrTicks(r,p,A){
  const v=sftrVal(r,p.emp_code);const ed=A.can&&!RQ.busy&&sftrMine(p.emp_code);const s=sftrStored(r,p.emp_code);
  const who=x=>x&&x.at?`${String(x.by||'').split('@')[0]} · ${sfDate(x.at)}`:'';
  const box=(k,l)=>`<label class="sfr-tick${v[k]?' on':''}${ed?'':' ro'}" title="${esc(who(s[k])||l)}"><input type="checkbox" data-sfa="${esc(p.emp_code)}|${k}"${v[k]?' checked':''}${ed?'':' disabled'}><span>${l}</span></label>`;
  const ch=RQA.draft.has(p.emp_code)&&sftrChanges(r).some(x=>x[0]===p.emp_code);
  return `<span class="sfr-tk${ch?' is-ch':''}">${box('att','อบรมแล้ว')}${box('exam','ทำข้อสอบแล้ว')}</span>`;
}
function sftrSet(emp,k,on){
  const d=Object.assign({},RQA.draft.get(emp));d[k]=on;
  if(k==='exam'&&on)d.att=true;if(k==='att'&&!on)d.exam=false;
  RQA.draft.set(emp,d);
}
/* the history line: everyone's state after the change, and what this save changed */
function sftrDetail(r,ppl,ch){
  const nm=e=>{const p=(ppl||[]).find(x=>x.emp_code===e);return p?p.name:empName(e)};const all=(ppl||[]).map(p=>p.emp_code);
  const a=all.filter(e=>sftrStored(r,e).att),x=all.filter(e=>sftrStored(r,e).exam);
  const now=ch?ch.map(([e,k,on])=>`${on?'✓':'✕'} ${k==='att'?'อบรม':'สอบ'} ${nm(e)}`).join(', '):'';
  return [`อบรมแล้ว ${a.length}/${all.length}${a.length?': '+a.map(nm).join(', '):''}`,`ทำข้อสอบแล้ว ${x.length}/${all.length}${x.length?': '+x.map(nm).join(', '):''}`,now&&'ครั้งนี้ '+now].filter(Boolean).join(' · ');
}
async function sftrSave(){
  const r=rqOf(RQ.id);if(!r||RQ.busy||!sfTickGuard())return;const ch=sftrChanges(r).filter(([e])=>sftrMine(e));if(!ch.length)return;
  RQ.busy=true;drawRequest();const now=new Date().toISOString(),me=S.me||'';
  try{
    let rec=null;try{rec=await Store.get('sftr',r.id)}catch(e){}/* read again: someone else may have ticked meanwhile */
    rec=Object.assign({reqId:r.id,code:reqCode(r.request_no,r.requested_at,r.id),people:{}},rec||{});delete rec.id;rec.people=Object.assign({},rec.people);
    ch.forEach(([e,k,on])=>{const p=Object.assign({},rec.people[e]);p[k]=on?{at:now,by:me}:null;rec.people[e]=p});
    rec.updatedAt=now;rec.updatedBy=me;rec.unsent=false;
    await Store.set('sftr',r.id,rec);r.att=Object.assign({id:r.id},rec);RQA.draft.clear();
    const ok=await sfEvent(r.id,'attendance_updated',sftrDetail(r,RQ.people,ch));
    if(!ok){rec.unsent=true;r.att.unsent=true;try{await Store.set('sftr',r.id,rec)}catch(e){}}
    toast(ok?'บันทึกและส่งให้แอป Safety แล้ว':'บันทึกในระบบนี้แล้ว แต่ส่งให้แอป Safety ไม่สำเร็จ — กด "ส่งให้แอป Safety อีกครั้ง" ภายหลัง');
    RQ.busy=false;openRequest(r.id);fillSafety();
  }catch(err){RQ.busy=false;toast('บันทึกไม่สำเร็จ: '+((err&&err.message)||err));drawRequest()}
}
async function sftrResend(){
  const r=rqOf(RQ.id);if(!r||!r.att||RQ.busy||!sfTickGuard())return;RQ.busy=true;drawRequest();
  const ok=await sfEvent(r.id,'attendance_updated',sftrDetail(r,RQ.people,null));
  if(ok){try{await Store.update('sftr',r.id,{unsent:false})}catch(e){}r.att.unsent=false}
  RQ.busy=false;toast(ok?'ส่งให้แอป Safety แล้ว':'ยังส่งไม่สำเร็จ ลองใหม่ภายหลัง');ok?openRequest(r.id):drawRequest();
}
async function rqDelete(){
  if(!sfGuard())return;const r=rqOf(RQ.id);if(!r)return;const code=reqCode(r.request_no,r.requested_at,r.id);
  let files=0;try{files=((await sfDb().from('attachments').select('id').eq('request_id',r.id)).data||[]).length}catch(e){}
  const msg=`ลบคำขอ ${code} ออกจากระบบถาวร?\n\nพื้นที่ ${r.areaName||'—'} · ${r.peopleCount} คน · สถานะ ${(RQ_STATUS[r.status]||[])[1]||r.status}\n\n`
    +(r.status==='completed'?'⚠️ คำขอนี้สถานะ "เสร็จสิ้น" แปลว่าออกใบรับรองไปแล้ว — ลบคำขอแล้ว "ใบรับรองจะยังอยู่" ถ้าต้องการเอาออกด้วยต้องให้เจ้าหน้าที่ความปลอดภัยเพิกถอน\n\n':'')
    +(files?`⚠️ คำขอนี้มีไฟล์แนบ ${files} ไฟล์ — ลบคำขอแล้วไฟล์จะค้างในระบบโดยไม่มีที่ให้เปิดดูอีก ถ้ายังต้องใช้ให้ดาวน์โหลดเก็บไว้ก่อน (เจ้าหน้าที่ความปลอดภัยเท่านั้นที่ลบไฟล์ทิ้งได้)\n\n`:'')
    +'ลบแล้วกู้คืนไม่ได้ (รายชื่อผู้เข้าอบรมและประวัติการแก้ไขจะหายไปด้วย)';
  if(!confirm(msg))return;
  try{const {error}=await sfDb().from('training_requests').delete().eq('id',r.id);if(error)throw error;
    SF.reqs=SF.reqs.filter(x=>x.id!==r.id);$('#sfDlg').close();toast(`ลบคำขอ ${code} แล้ว`);fillSafety()}
  catch(err){toast('ลบไม่สำเร็จ: '+((err&&err.message)||err))}
}

/* ---------- เอกสาร / ใบรับรอง: files of BU1 people, download rights set by the Safety officer (0043) ---------- */
async function loadDocs(){
  const emps=SF.emps||await loadEmps();if(!SF.emps)SF.emps=emps;
  const [types,setting,atts]=await Promise.all([
    sfDb().from('doc_types').select('*').order('sort_order').order('name'),
    sfDb().from('settings').select('key,value').eq('key','planner_id_card_photo').maybeSingle(),
    sfChunkIn(emps.map(e=>e.emp_code),part=>sfDb().from('attachments').select('*').in('emp_code',part))]);
  const t=types.error?[]:types.data||[];
  return {types:new Map(t.map(x=>[x.id,x])),typeList:t,photoOk:!setting.data||setting.data.value!=='false',atts:atts.sort((a,b)=>String(b.uploaded_at).localeCompare(String(a.uploaded_at)))};
}
/* mirrors safety.planner_can_read_file(): own upload, ID-card photo when allowed, or a doc type the officer opened */
function canDownload(a,d){
  if(String(a.uploaded_by||'').toLowerCase()===S.auth.email)return true;
  if(a.kind==='id_card_photo')return d.photoOk;
  const t=d.types.get(a.doc_type_id);return !!(t&&t.planner_download);
}
/* files grouped by person: one card each, newest first; counters filter by what can be downloaded / ID-card photos / expiry */
const SF_DK={ok:(a,d)=>canDownload(a,d),photo:a=>a.kind==='id_card_photo',exp:a=>!!a.expiry_date&&sfLeft(a.expiry_date)<=30};
function drawDocs(){
  sfLoad('docs',loadDocs);
  if(SF.err.docs&&!SF.docs){sfPut('',sfError(SF.err.docs));return}
  if(!SF.docs){sfPut('',loading());return}
  const d=SF.docs;const q=norm(S.sf.dq);const ty=S.sf.dtype;const dk=S.sf.dk||'';
  const typeOf=a=>a.kind==='id_card_photo'?'รูปหน้าบัตร / ใบรับรอง':(d.types.get(a.doc_type_id)||{}).name||(a.kind==='document'?'เอกสาร':'อื่นๆ');
  const base=d.atts.filter(a=>(!ty||(ty==='photo'?a.kind==='id_card_photo':a.doc_type_id===ty))&&(!q||norm([empName(a.emp_code),a.emp_code,a.note,typeOf(a)].join(' ')).includes(q)));
  const list=base.filter(a=>!dk||SF_DK[dk](a,d));
  const n=k=>base.filter(a=>SF_DK[k](a,d)).length;const ne=n('exp');
  const head=`<div class="jbl-stats sfr-stats" role="group" aria-label="กรองเอกสาร">${[['','ไฟล์ทั้งหมด',base.length],['ok','ดาวน์โหลดได้',n('ok')],['photo','รูปหน้าบัตร',n('photo')],['exp','หมด / ใกล้หมดใน 30 วัน',ne,'',ne?'warnt':'']].map(x=>sfSt('data-sf-dk',dk,x)).join('')}</div>
    <div class="jbl-tools">${sfQ('sf-dq','ค้นหาชื่อพนักงาน / ชื่อไฟล์',S.sf.dq)}
      <select id="sf-dtype" class="sfr-sel" aria-label="ชนิดเอกสาร"><option value="">ทุกชนิดเอกสาร</option><option value="photo"${ty==='photo'?' selected':''}>รูปหน้าบัตร / ใบรับรอง</option>${d.typeList.map(t=>`<option value="${esc(t.id)}"${ty===t.id?' selected':''}>${esc(t.name)}</option>`).join('')}</select></div>`;
  const by=new Map();list.slice(0,500).forEach(a=>{const k=a.emp_code||'';if(!by.has(k))by.set(k,[]);by.get(k).push(a)});
  const cards=[...by.entries()].sort((a,b)=>empName(a[0]).localeCompare(empName(b[0]),'th')).map(([code,fs])=>`<article class="sfr-dc">
      <header><span class="avatar sm" aria-hidden="true">${esc(initialOf(empName(code)))}</span><div><b>${esc(code?empName(code):'เอกสารของคำขอ')}</b><small>${esc(code||'ไม่ผูกกับพนักงาน')} · ${fs.length} ไฟล์</small></div>${code?`<button type="button" class="lnk" data-sf-emp="${esc(code)}">ใบรับรอง</button>`:''}</header>
      <ul>${fs.map(a=>{const ok=canDownload(a,d);const l=a.expiry_date?sfLeft(a.expiry_date):null;const k=l==null?'':l<0?'bad':l<=30?'warn':'ok';
        return `<li><span class="sfr-fi${a.kind==='id_card_photo'?' ph':''}" aria-hidden="true"></span><div><b>${esc(a.note||String(a.storage_path).split('/').pop())}</b><small>${esc(typeOf(a))} · อัปโหลด ${esc(sfDate(a.uploaded_at))}${a.expiry_date?` · <span class="k-${k}">หมดอายุ ${esc(sfDate(a.expiry_date))}</span>`:''}</small></div>
          ${ok?`<button type="button" class="btn sm" data-sf-dl="${esc(a.id)}">ดาวน์โหลด</button>`:'<span class="sfr-lock" title="เจ้าหน้าที่ความปลอดภัยไม่ได้เปิดให้ดาวน์โหลดเอกสารชนิดนี้">🔒 ไม่เปิดให้ดาวน์โหลด</span>'}</li>`}).join('')}</ul></article>`).join('');
  sfPut(head,`<p class="jbl-meta"><b>${list.length.toLocaleString('th-TH')} ไฟล์</b><span>${by.size} คน${list.length>500?' · แสดง 500 ไฟล์ล่าสุด':''} · เจ้าหน้าที่ความปลอดภัยเป็นผู้กำหนดว่าเอกสารชนิดไหนดาวน์โหลดได้ · ไฟล์ที่คุณอัปโหลดเองดาวน์โหลดได้เสมอ</span></p>
    <div class="sfr-dg">${cards||'<div class="jbl-empty"><b>ไม่พบเอกสาร</b><span>ลองเปลี่ยนตัวกรองหรือคำค้น</span></div>'}</div>`);
}
async function downloadAtt(id,btn){
  const a=((SF.docs||{}).atts||[]).find(x=>x.id===id);if(!a)return;
  btn.disabled=true;
  try{const {data,error}=await sb.storage.from('safety-docs').download(a.storage_path);if(error)throw error;
    const name=a.note||String(a.storage_path).split('/').pop();await (downloads||browserDownloads).save({filename:name,data})}
  catch(err){toast('ดาวน์โหลดไม่สำเร็จ'+(/not.?found|denied|403|400/i.test(String((err&&err.message)||err))?' (ไม่มีสิทธิ์ หรือไม่พบไฟล์)':''))}
  finally{btn.disabled=false}
}

/* ---------- events ---------- */
document.addEventListener('change',e=>{const t=e.target;
  if(t.id==='sf-dtype'){S.sf.dtype=t.value;fillSafety();return}
  if(t.dataset&&t.dataset.rqEmp){t.checked?RQ.sel.add(t.dataset.rqEmp):RQ.sel.delete(t.dataset.rqEmp)}
  if(t.dataset&&t.dataset.sfa){const [emp,k]=t.dataset.sfa.split('|');if(sftrMine(emp)){sftrSet(emp,k,t.checked);drawRequest()}}
});
/* a search box: redraw after a short pause and keep the caret */
function sfQRedraw(t,fn){const id=t.id;clearTimeout(t._tm);t._tm=setTimeout(()=>{const pos=t.selectionStart;fn();const i=$('#'+id);if(i&&i!==document.activeElement){i.focus();i.setSelectionRange(pos,pos)}},200)}
document.addEventListener('input',e=>{const t=e.target;
  if(t.id==='sf-q'){S.sf.q=t.value;drawDashTable();return}
  if(t.id==='sf-aq'){const q=norm(t.value);document.querySelectorAll('#sfAl .sfr-ai').forEach(b=>{b.hidden=!!q&&!b.dataset.q.includes(q)});return}
  if(t.id==='sf-dq'){S.sf.dq=t.value;sfQRedraw(t,fillSafety);return}
  if(t.id==='sf-rq'){S.sf.rq=t.value;sfQRedraw(t,fillSafety);return}
  if(t.id==='rq-why'){RQ.why=t.value;return}
  if(t.id==='rq-resub'){RQ.resub=t.value;return}
  if(t.id==='rq-q'){RQ.q=t.value;const sel=t.selectionStart;drawRequest();const i=$('#rq-q');if(i){i.focus();i.setSelectionRange(sel,sel)}}
});
document.addEventListener('click',e=>{
  if(e.target.closest('[data-sf-close]')||e.target===$('#sfDlg')){$('#sfDlg').close();return}
  const cp=e.target.closest('[data-sf-copy]');if(cp){copyText(cp.dataset.sfCopy,'คัดลอกลิงก์แล้ว');return}
  const po=e.target.closest('[data-sf-phopen]');if(po){sfPhOpen(+po.dataset.sfPhopen);return}
  const pd=e.target.closest('[data-sf-phdl]');if(pd){sfPhDownload(+pd.dataset.sfPhdl);return}
  const tb=e.target.closest('[data-sf-tab]');if(tb){if(S.sf.tab!==tb.dataset.sfTab){S.sf.tab=tb.dataset.sfTab;S.sf.ap=false;render()}return}
  const ask=e.target.closest('[data-sf-ask]');if(ask){openRequestForm({area:ask.dataset.sfAsk,cert:ask.dataset.sfCert,type:ask.dataset.sfType,people:ask.dataset.sfEmps?ask.dataset.sfEmps.split(','):[]});return}
  const ap=e.target.closest('[data-sf-ap]');if(ap){sfApSet(!S.sf.ap);return}
  const ar=e.target.closest('[data-sf-area]');if(ar){S.sf.area=ar.dataset.sfArea;S.sf.ap=false;S.sf.filter='all';fillSafety();const a=$('#sfArea');if(a&&ar.closest('.sfr-app'))a.scrollIntoView({block:'start'});return}
  const jp=e.target.closest('[data-sf-jump]');if(jp){const k=jp.dataset.sfJump;if(k==='link'){S.sf.tab='link';S.sfl.filter='todo';render();return}const el=$('#'+k);if(el){el.scrollIntoView({behavior:'smooth',block:'start'});el.classList.remove('sfr-flash');void el.offsetWidth;el.classList.add('sfr-flash')}return}
  const mo=e.target.closest('[data-sf-more]');if(mo){if(mo.dataset.sfMore==='renew')S.sf.allRenew=!S.sf.allRenew;else S.sf.allPlans=!S.sf.allPlans;fillSafety();return}
  const fl=e.target.closest('[data-sf-filter]');if(fl){S.sf.filter=fl.dataset.sfFilter;drawDashTable();return}
  const rf=e.target.closest('[data-sf-rqf]');if(rf){S.sf.rqf=rf.dataset.sfRqf;fillSafety();return}
  const dk=e.target.closest('[data-sf-dk]');if(dk){S.sf.dk=dk.dataset.sfDk;fillSafety();return}
  const emp=e.target.closest('[data-sf-emp]');if(emp){openPerson(emp.dataset.sfEmp);return}
  const rq=e.target.closest('[data-sf-req]');if(rq){openRequest(rq.dataset.sfReq);return}
  const dl=e.target.closest('[data-sf-dl]');if(dl){downloadAtt(dl.dataset.sfDl,dl);return}
  const rw=e.target.closest('[data-rq-why]');if(rw){RQ.why=rw.dataset.rqWhy;RQ.err='';drawRequest();const w=$('#rq-why');if(w)w.focus();return}
  const aa=e.target.closest('[data-sfa-all]');if(aa){const k=aa.dataset.sfaAll;(RQ.people||[]).forEach(p=>sftrSet(p.emp_code,k,true));drawRequest();return}
  const a=e.target.closest('[data-sf]');if(!a)return;
  switch(a.dataset.sf){
    case 'rq-edit':RQ.editing=true;RQ.sel=new Set((RQ.people||[]).map(p=>p.emp_code));RQ.q='';drawRequest();break;
    case 'rq-edit-cancel':RQ.editing=false;drawRequest();break;
    case 'rq-edit-save':rqSavePeople();break;
    case 'rq-cancel':RQ.cancel=true;RQ.detail=false;RQ.err='';drawRequest();setTimeout(()=>{const w=$('#rq-why');if(w){w.scrollIntoView({block:'center'});w.focus()}},0);break;
    case 'rq-cancel-back':RQ.cancel=false;RQ.err='';drawRequest();break;
    case 'rq-cancel-go':rqCancel();break;
    case 'rq-detail':RQ.detail=true;RQ.cancel=false;RQ.err='';drawRequest();break;
    case 'rq-detail-back':RQ.detail=false;RQ.err='';drawRequest();break;
    case 'rq-detail-save':rqDetailSave();break;
    case 'rq-resub':rqResubmit();break;
    case 'att-save':sftrSave();break;
    case 'att-undo':RQA.draft.clear();drawRequest();break;
    case 'att-resend':sftrResend();break;
    case 'rq-delete':rqDelete();break;
  }
});
/* cards with role=button: Enter / Space opens them */
document.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;const t=e.target;if(!t.matches||!t.matches('.sfr-pc,.sfr-rq,.sf-row'))return;
  e.preventDefault();if(t.dataset.sfEmp)openPerson(t.dataset.sfEmp);else if(t.dataset.sfReq)openRequest(t.dataset.sfReq)});
