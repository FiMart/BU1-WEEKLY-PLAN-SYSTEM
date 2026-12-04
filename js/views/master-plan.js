'use strict';
/* BU1 Weekly Plan · Master Plan (user, 6 Oct 2026; the team's sheets "Plan Lab 1" and "Plan Lab Ins 2026")
   One page, one month at a time, two tabs:
   - Flow Meter: the team's monthly sheet, entered here (not taken from the Weekly Plan). One row per meter:
     Request No. · Customer · Tag · Size (Inch) · Type · SALE · Flow meter (No.) · Ins · Flowcom · Clamp-on ·
     day 1…31 (work codes D / I / C / W / R / S / C-OS …, combined as "D/C/I") · Remark.
     W and Cal per day above the days, every code's daily count in the legend under the table.
     Entity "mpfm" = {month:'YYYY-MM', order, reqNo, cust, tag, size, type, sale, fm, ins, fc, co, days:{'1':'D/C/I',…}, remark}
     (central DB: public.app_settings id "bu1wp_mpfm:<id>", one row per meter, read one month at a time).
   - Instrument: the team's monthly sheet, entered here too (user, 6 Oct 2026). One row per request:
     Request No. / PN · LAB · Customer · Plant · Tag · Type · Range / Set Point / Nor.Temp (Unit) · Remove · Cal · install (final) ·
     BU (R / I) · รับ/ส่ง · SALE (Contact) · ชื่อลูกค้า · Total Booking · Total cal (= sum of the days) · day 1…31 (count) · Remark.
     Entity "mpins" = {month, order, reqNo, lab, cust, plant, tag, type, range, remove, cal, install, bu, rs, sale, contact,
     booking, days:{'15':'40',…}, remark, src} (app_settings "bu1wp_mpins:<id>"); "ดึงจาก Weekly plan instrument" copies the
     month's task.insItems rows in (src = "<plan id>|<row id>", each copied once). */
S.mp={kind:'',month:'',q:'',svc:'',view:''};S.mpRows=null;S.mpKey='';S.mpFocus=null;S.mpSel=new Set();
/* the sheet's legend (counted per day) and the other codes used in its cells */
const MP_CODES=[['D','Disconnect'],['I','Install'],['C','Cal.'],['W','Cal & Witness'],['Te','internal test'],['TP','cal temp pressure'],
  ['K','Config K-factor'],['L','Loop Test'],['T','Training'],['P','On power (new meter)'],['F','Field Survey']];
const MP_OTHER=[['R','รับมิเตอร์'],['S','ส่งมิเตอร์'],['C-OS','Cal On-Site'],['Check-OS','Check On-Site'],['SWITCH','สลับมิเตอร์'],['Clamp-on','Clamp-on'],['Internal','Internal'],['Sim','Simulate']];
const MP_ALL_CODES=MP_CODES.concat(MP_OTHER);/* v4.83.1: the summary line and the daily code table show every code */
const MP_CANON=Object.fromEntries(MP_CODES.concat(MP_OTHER).map(([c])=>[c.toUpperCase(),c]));
const MP_SIZES=['1/8','1/4','3/8','1/2','3/4','1','1-1/2','2','2-1/2','3','4','6','8','10','12','14','16'];
const MP_TYPES=['CORIOLIS','MAGNETIC','VORTEX','TURBINE','ULTRASONIC','PD','THERMAL MASS','ROTA','GAS TURBINE','FLOW SWITCH','INS','FLOWCOM','TT,TE,PT','PT','TT','TE','DP','PG'];
const MP_CELLS=['D','I','C','W','R','S','D/C','D/I','C/I','D/C/I','D/W/I','D/W','W/I','R/C','R/W','R/C/S','R/W/S','C/S','W/S','I/L','L','C-OS','Check-OS','SWITCH','Clamp-on','Internal','K','T','P','F','Te','TP','Sim'];
/* jobNo = the meter's JOB No. JB26-LAB3-0001 (user, 27 Nov 2026), the same number as the meter in its ใบรับคำร้อง (js/features/mp-jobs.js) */
/* svc = 'cal' Cal อย่างเดียว | 'site' ต้องไปหน้างานด้วย | '' not chosen (user, 29 Nov 2026: "ให้เลือกได้ว่า cal อย่างเดียว หรือต้องไปหน้างานด้วย";
   chose one choice per Request No. — the head row writes it on every meter row of the group — shown / filtered / in Excel + PDF, tied to the
   request's ความต้องการรับบริการ (cal = In-house, site = On-site / Mobile), and ไปหน้างาน without a Weekly Plan plan of that PN warns) */
const MP_FIELDS=['reqNo','jobNo','svc','cust','tag','size','type','sale','fm','ins','fc','co','remark'];
const MP_NUM=new Set(['fm','ins','fc','co','booking']);
/* v4.82.1 (user 3 Dec 2026: "เพิ่ม Cal / ไปหน้างานด้วยอีก 1 ตัวเลือก"; chose three choices, tied to the request): 'both' = Cal + ไปหน้างาน
   (In-house AND On-site / Mobile ticked); 'site' is now ไปหน้างานอย่างเดียว. Both site and both warn without a Weekly Plan plan (mpSvcSite). */
const MP_SVC={cal:'Cal อย่างเดียว',site:'ไปหน้างานอย่างเดียว',both:'Cal + ไปหน้างาน'};
const mpSvcSite=s=>s==='site'||s==='both';
const mpSvcParse=v=>{const s=String(v||'').trim();const site=/หน้างาน|site/i.test(s),cal=/cal/i.test(s);return site&&cal?'both':site?'site':cal?'cal':''};
const MPI_FIELDS=['reqNo','jobNo','svc','lab','cust','plant','tag','type','range','remove','cal','install','bu','rs','sale','contact','booking','remark'];
const MPI_RS=['ลูกค้าส่งเอง','เซลล์จองรถ','ทีมถอด','มีใบนำของเข้า'];
const MP_ENT={fm:'mpfm',ins:'mpins'};/* the two stores; since v4.83.0 new rows of both kinds go to mpfm (mpins = older Instrument rows only) */
/* v4.83.0 (user 3 Dec 2026: "ในหน้า master plan ให้รวม flow meter และ ins เป็น 1 เดียวกันและ ใช้ form ของ flow meter เป็นหลัก แต่ช่อง type ให้ใช้ ins";
   chose one real sheet · Flow Meter work codes for every row (an older Instrument count stays a number) · Type = the Flow Meter and Instrument
   lists in one · the Instrument-only fields in the side panel). Every new row is an mpfm row; `kind` 'ins' marks an Instrument row ('' / none =
   Flow Meter). The open month also reads the older mpins rows: shown in the same sheet (copies marked _ent 'mpins', kind 'ins', written back to
   their own store) until someone presses ย้าย (mpMoveOld): copied into mpfm (kind ins, same id), then the old row is deleted. */
const mpKind=r=>r&&(r.kind==='ins'||r._ent==='mpins')?'ins':'fm';
const mpRowEnt=r=>(r&&r._ent)||'mpfm';
const mpMerge=(fm,old)=>{const ids=new Set((fm||[]).map(r=>r.id));return (fm||[]).concat((old||[]).filter(r=>!ids.has(r.id)).map(r=>Object.assign({},r,{_ent:'mpins',kind:'ins'})))};
/* both stores by one field (month / reqNo) */
async function mpReadWhere(f,v){const [a,b]=await Promise.all([Store.where('mpfm',f,'==',v),Store.where('mpins',f,'==',v)]);return mpMerge(a,b)}
/* an Instrument row's calibrations of a day: an older count stays a number, a work code with C or W = 1 */
const mpInsCal=v=>{const s=String(v==null?'':v).trim();if(!s)return 0;if(/^\d+(\.\d+)?$/.test(s))return Number(s);const t=mpTokens(s);return t.includes('C')||t.includes('W')?1:0};
const MP_INS_ONLY=MPI_FIELDS.filter(f=>!MP_FIELDS.includes(f));/* lab · plant · range · remove · cal · install · bu · rs · contact · booking */
const MP_FM_ONLY=MP_FIELDS.filter(f=>!MPI_FIELDS.includes(f));/* size · fm · ins · fc · co */
const MP_ALL_FIELDS=MP_FIELDS.concat(MP_INS_ONLY);
const MP_TYPES_ALL=MP_TYPES.concat(INS_TYPES.filter(t=>!MP_TYPES.some(x=>x.toUpperCase()===t.toUpperCase())));
const MP_KIND={fm:'Flow Meter',ins:'Instrument'};
insDl('dl-mpCode',MP_CELLS);insDl('dl-mpSize',MP_SIZES);insDl('dl-mpType',MP_TYPES_ALL);
insDl('dl-mpLab',INS_LABS);insDl('dl-mpBu',['-','BU1','BU2']);insDl('dl-mpRs',MPI_RS);

/* ---------- month, rows, codes ---------- */
const mpMonth=()=>S.mp.month||(S.mp.month=ymd(new Date()).slice(0,7));
/* one page again since v4.83.0: view mplan holds both kinds; mplanins (older links / notices) opens mplan filtered to Instrument
   (render.js). S.mp.kind = '' every row | 'fm' | 'ins' (the chips in the bar, where the two tabs were) */
const MP_VIEW={fm:'mplan',ins:'mplan'};
const mpKindOk=r=>!S.mp.kind||mpKind(r)===S.mp.kind;
function mpDays(){const [y,m]=mpMonth().split('-').map(Number);return Array.from({length:new Date(y,m,0).getDate()},(_,i)=>new Date(y,m-1,i+1))}
function mpShift(n){const [y,m]=mpMonth().split('-').map(Number);const d=n?new Date(y,m-1+n,1):new Date();S.mp.month=ymd(d).slice(0,7);S.anim='view';render()}
/* typed codes in the sheet's spelling: "d/c/i" → "D/C/I", "c-os" → "C-OS"; other words stay as typed */
const mpCanon=v=>String(v||'').trim().replace(/[A-Za-z][A-Za-z-]*/g,w=>MP_CANON[w.toUpperCase()]||w);
const mpTokens=v=>String(v||'').split(/[\/\s,+]+/).map(x=>x.trim().toUpperCase()).filter(Boolean);
/* v4.84.1 (user 3 Dec 2026: "แก้ไขใน master plan ให้ลงรหัสงานเป็นตัวย่อเท่านั้น"; chose refuse + say why · full names become the code ·
   values saved before stay, marked red · Excel import skips them and lists them): a day holds only the work codes (MP_ALL_CODES) joined by "/".
   mpCodeParse(raw) → {v, bad}: full names first become their code ("Disconnect" → D, "Cal On-Site" → C-OS, "รับมิเตอร์" → R; spaces / dashes
   inside a name optional), then every part split on / , + & space must be a code; v = the codes in typed order without repeats, bad = the rest
   (numbers too: an older Instrument count is no longer typed) */
const mpReEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const mpNameKey=s=>String(s||'').toUpperCase().replace(/[\s\-.]+/g,'');
const MP_NAMES=MP_ALL_CODES.map(([c,l])=>[l.replace(/\.$/,''),c]).concat([['Calibration','C'],['Cal','C'],['Witness','W'],['On power','P'],['Simulation','Sim']]);
const MP_NAME_MAP=Object.fromEntries(MP_NAMES.map(([n,c])=>[mpNameKey(n),c]));
const MP_NAME_RE=new RegExp('(^|[^A-Za-z0-9\\u0E00-\\u0E7F-])('+MP_NAMES.slice().sort((a,b)=>b[0].length-a[0].length)
  .map(([n])=>mpReEsc(n).replace(/[\s-]+/g,'[\\s-]*')).join('|')+')(?=$|[^A-Za-z0-9\\u0E00-\\u0E7F-])','gi');
function mpCodeParse(raw){
  const s=String(raw==null?'':raw).trim();if(!s)return {v:'',bad:[]};
  const t=s.replace(MP_NAME_RE,(m,a,n)=>a+'/'+(MP_NAME_MAP[mpNameKey(n)]||n)+'/');
  const out=[],bad=[];
  t.split(/[\/,+&\s]+/).map(x=>x.trim().replace(/\.+$/,'')).filter(Boolean).forEach(x=>{const c=MP_CANON[x.toUpperCase()];if(!c){if(!bad.includes(x))bad.push(x)}else if(!out.includes(c))out.push(c)});
  return {v:out.join('/'),bad};
}
const MP_BADC=new Map();
/* a stored day value that is not work codes (typed before v4.84.1, or an older Instrument count) */
function mpBadDay(v){const s=String(v==null?'':v).trim();if(!s)return false;let b=MP_BADC.get(s);
  if(b==null){b=mpCodeParse(s).bad.length>0;if(MP_BADC.size>3000)MP_BADC.clear();MP_BADC.set(s,b)}return b}
const mpBadCls=v=>mpBadDay(v)?' bad':'';
const MP_BAD_TIP='ไม่ใช่รหัสงาน · แก้เป็นตัวย่อ เช่น D, C, W, I หรือ D/C/I';
const mpBadMsg=bad=>`"${bad.slice(0,3).join('", "')}"${bad.length>3?' …':''} ไม่ใช่รหัสงาน · ใส่ได้เฉพาะตัวย่อ เช่น D, C, W, I หรือ D/C/I`;
/* every day cell of these rows that is not work codes, in sheet order */
function mpBadList(rows){const out=[];rows.forEach(r=>{const dv=r.days||{};Object.keys(dv).sort((a,b)=>a-b).forEach(n=>{if(mpBadDay(dv[n]))out.push({id:r.id,n,v:String(dv[n])})})});return out}
function mpBadGo(){
  const rows=mpGroups(mpSorted().filter(mpKindOk)).flatMap(g=>g.rows);const l=mpBadList(rows);if(!l.length){toast('ทุกช่องเป็นรหัสงานแล้ว');return}
  const x=l[0];const r=S.mpRows.find(y=>y.id===x.id);const k=x.id+'|'+x.n;
  S.mp.q='';S.mp.svc='';if(r&&r.reqNo)S.mp.fold.delete(String(r.reqNo).trim().toUpperCase());
  S.mp.view='tl';try{localStorage.setItem('bu1wp.mpView2','tl')}catch(e){}render();let i=0;
  const t=setInterval(()=>{const b=document.querySelector(`.mpt [data-mpt-c="${CSS.escape(k)}"]`);
    if(b){clearInterval(t);b.scrollIntoView({block:'center',inline:'center'});b.focus({preventScroll:true});if(mpCanEdit())mpPopOpen(b)}else if(++i>20)clearInterval(t)},100);
}
function mpCellCls(v){const k=mpTokens(v);if(!k.length)return '';
  return k.includes('W')?'w':k.includes('C')?'c':k.some(x=>x==='C-OS'||x==='CHECK-OS'||x==='CLAMP-ON')?'os':k.includes('SWITCH')?'sw':k.includes('D')||k.includes('I')?'di':'x'}
const mpNum=v=>{const n=parseFloat(v);return isFinite(n)?n:0};
const mpSorted=()=>(S.mpRows||[]).slice().sort((a,b)=>(Number(a.order)||0)-(Number(b.order)||0)||String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
const mpSvcOk=r=>{const f=S.mp.svc;return !f||(f==='none'?!r.svc:r.svc===f)};
const mpMatch=r=>{const q=norm(S.mp.q);return mpSvcOk(r)&&mpKindOk(r)&&(!q||norm([r.reqNo,r.jobNo,r.cust,r.tag,r.type,r.sale,r.remark,r.plant,r.contact,r.lab].join(' ')).includes(q))};
/* the group's choice: the one its rows share, 'mix' when they differ */
const mpSvcOf=rows=>{const s=[...new Set(rows.map(r=>r.svc||''))];return s.length===1?s[0]:'mix'};
/* ไปหน้างาน: plans of the PN in Weekly Plan (read by PN, any week; kept a minute) */
const MP_WP=new Map();
function mpWpOf(pn){
  const e=MP_WP.get(pn);if(e&&Date.now()-e.at<60000)return e.n;
  if(!e||!e.busy){MP_WP.set(pn,{n:e?e.n:null,at:e?e.at:0,busy:true});
    Store.where('tasks','planNo','==',pn).then(l=>{const n=l.filter(t=>t.status!=='cancelled'&&!isLeave(t)).length;const old=MP_WP.get(pn);MP_WP.set(pn,{n,at:Date.now()});
      if((!old||old.n!==n)&&(S.view==='mplan'||S.view==='mplanins'))fillMp()}).catch(()=>MP_WP.set(pn,{n:null,at:Date.now()}))}
  return e?e.n:null;
}
function mpSvcHtml(g,ed){
  const s=mpSvcOf(g.rows);const job=S.jobs.find(j=>j.state!=='cancelled'&&String(j.planNo||'').toUpperCase()===g.pn);
  const pick=ed?`<select class="mp-svc ${s}" data-mp-svc="${esc(g.pn)}" aria-label="${esc(g.label)}: Cal อย่างเดียว · ไปหน้างานอย่างเดียว · Cal + ไปหน้างาน"${s==='mix'?' title="เครื่องในกลุ่มเลือกไม่เหมือนกัน · เลือกใหม่เพื่อใช้กับทุกเครื่อง"':''}>
      <option value=""${s===''||s==='mix'?' selected':''}>${s==='mix'?'ปนกัน · เลือกใหม่':'— Cal / หน้างาน —'}</option>${Object.entries(MP_SVC).map(([k,l])=>`<option value="${k}"${s===k?' selected':''}>${l}</option>`).join('')}</select>`
    :s&&s!=='mix'?`<b class="mp-svcb ${s}">${MP_SVC[s]}</b>`:'';
  let wp='';
  if(mpSvcSite(s)){const n=mpWpOf(g.pn);
    wp=n==null?'':n?`<span class="mp-wp ok" title="แผนใน Weekly Plan ที่มี Plan No. ${esc(g.label)}">✓ Weekly Plan ${n} แผน</span>`
      :job?`<button type="button" class="mp-wp bad" data-job-open="${esc(job.id)}" title="เปิดใบรับคำร้อง แล้วกด + ลงแผนรายวัน">⚠ ยังไม่ลง Weekly Plan</button>`:'<span class="mp-wp bad">⚠ ยังไม่ลง Weekly Plan</span>'}
  return pick+wp;
}
/* rows by Request No. (user, 27 Nov 2026: "ให้โชว์ Request No. เป็น แถวที่ 1 ก่อนแล้ว JB-xxx-xxxx ให้เป็น 1.1 1.2 เรียงกันไป"; chose a head row
   per Request No. + its meters 1.1, 1.2 …): groups in the order of their first row; a row without a Request No. stands alone (no head,
   numbered like a group, its Request No. cell stays a box to type into). The head row is drawn only — nothing extra is stored. */
function mpGroups(list){
  const out=[];const by=new Map();
  list.forEach(r=>{const pn=String(r.reqNo||'').trim().toUpperCase();if(!pn){out.push({pn:'',rows:[r]});return}
    let g=by.get(pn);if(!g){g={pn,label:String(r.reqNo).trim(),rows:[]};by.set(pn,g);out.push(g)}g.rows.push(r)});
  return out;
}
/* [row, its number "1" | "1.1", head of a group?] in the order shown (also the Excel / PDF order) */
const mpNumbered=list=>mpGroups(list).flatMap((g,gi)=>g.pn?g.rows.map((r,i)=>[r,`${gi+1}.${i+1}`]):[[g.rows[0],String(gi+1)]]);
/* the head row of a Request No.: number · Request No. (a box: changing it moves every meter of the group) · what the group holds */
function mpGroupHead(g,gi,ed,span,pinned){
  const r0=g.rows[0];const last=g.rows[g.rows.length-1];const first=f=>{const r=g.rows.find(x=>String(x[f]||'').trim());return r?String(r[f]).trim():''};
  const sum=[`${g.rows.length} เครื่อง`,first('cust'),first('plant')?'Plant '+first('plant'):'',first('sale')?'SALE '+first('sale'):''].filter(Boolean).map(esc).join(' · ');
  const nw=typeof mpInTag==='function'?mpInTag(g.pn):'';/* "ใหม่" until someone presses รับทราบ (mp-jobs.js) */
  return `<tr class="mp-grp${nw?' is-new':''}" data-mp-grp-row="${esc(g.pn)}"><td class="no">${ed?`<button type="button" class="mp-plus" data-mp-add="${esc(last.id)}" title="เพิ่มเครื่องใน ${esc(g.label)} (ต่อท้ายกลุ่ม)" aria-label="เพิ่มเครื่องใน ${esc(g.label)}">+</button>`:''}<span>${gi+1}</span></td>
    <td class="mp-c rq mono">${ed?`<input class="mp-in" data-mp-grp="${esc(g.pn)}" value="${esc(g.label)}" maxlength="80" aria-label="Request No. ของกลุ่มที่ ${gi+1} (แก้แล้วย้ายทุกเครื่องในกลุ่ม)">`:`<b>${esc(g.label)}</b>`}</td>
    ${pinned||''}<td class="mp-gsum" colspan="${span}"><span class="mp-gin">${nw}${mpSvcHtml(g,ed)}<span>${sum}</span></span></td></tr>`;
}
const mpCal=r=>Object.values(r.days||{}).reduce((a,v)=>a+mpInsCal(v),0);/* Instrument: Total cal = the day counts (+ a C / W code = 1, v4.83.0) */
/* one input cell of either sheet (plain text for a viewer) */
const mpCell=(r,f,cls,dl,ed)=>ed?`<td class="mp-c ${cls||''}"><input class="mp-in" data-mp="${esc(r.id)}|${f}" value="${esc(r[f]||'')}"${dl?` list="${dl}"`:''}${MP_NUM.has(f)?' inputmode="numeric"':''} maxlength="${f==='remark'||f==='range'?200:80}" aria-label="${f}"></td>`
  :`<td class="mp-c ${cls||''}">${esc(r[f]||'')}</td>`;

/* the open month is read live only while the page is open (S.mpKey = "all|<month>"): mpfm + the older mpins rows (v4.83.0) */
let mpUnsub=null;
function mpWatch(){
  const m=mpMonth(),key='all|'+m;if(S.mpKey===key)return;mpStop();S.mpKey=key;S.mpSel=new Set();
  if(!db){S.mpRows=mpMerge(rows(L.mpfm).filter(r=>r.month===m),rows(L.mpins).filter(r=>r.month===m));return}
  const got={mpfm:null,mpins:null};const put=()=>{if(S.mpKey!==key||!got.mpfm||!got.mpins)return;S.mpRows=mpMerge(got.mpfm,got.mpins);render()};
  const subs=['mpfm','mpins'].map(ent=>db.collection(ent).where('month','==',m).onSnapshot(s=>{if(S.mpKey!==key)return;got[ent]=docRows(s);put()},
    e=>{dbErr(e);if(S.mpKey!==key)return;if(!got[ent])got[ent]=[];if(!S.mpRows&&got.mpfm&&got.mpins)put()}));
  mpUnsub=()=>subs.forEach(u=>u&&u());
}
function mpStop(){if(mpUnsub){mpUnsub();mpUnsub=null}S.mpKey='';S.mpRows=null;if(typeof mpTlClose==='function')mpTlClose()}

/* ---------- writes (every change is saved at once) ---------- */
/* the stored row: no id, no _keys (the _ent mark of an older Instrument row stays on screen only) */
const mpStored=r=>Object.fromEntries(Object.entries(r).filter(([k])=>k!=='id'&&k[0]!=='_'));
async function mpPut(id,row,ent){try{await Store.set(ent||'mpfm',id,mpStored(row));mpInvalidate()}catch(e){toast(errText(e));noteWriteError(e)}}
function mpSave(id,patch){
  const r=(S.mpRows||[]).find(x=>x.id===id);if(!r)return;
  Object.assign(r,patch,{updatedAt:new Date().toISOString(),updatedBy:S.me||null});/* shown at once; the live read confirms it */
  const kind=mpKind(r);
  return mpPut(id,r,mpRowEnt(r)).then(()=>{if(typeof mpJobSoon==='function')mpJobSoon(r,kind)});/* Request No. → ใบรับคำร้อง (js/features/mp-jobs.js) */
}
function mpAdd(afterId){
  if(!mpCanEdit())return;
  const list=mpSorted();const i=list.findIndex(x=>x.id===afterId);const a=list[i];
  const ord=x=>Number(x&&x.order)||0;
  const order=a?(list[i+1]?(ord(a)+ord(list[i+1]))/2:ord(a)+1):(list.length?Math.max(...list.map(ord))+1:1);
  /* "+" on a row: the next meter of the same Request No. (Customer, Size, Type, SALE kept; Flow meter No. + 1);
     Instrument: the next row of the same request (everything up to the dates kept, Tag and counts empty) */
  /* v4.83.0: the new row is always an mpfm row, of the kind of the row above (or of the Instrument filter when the bar's button is used) */
  const ins=a?mpKind(a)==='ins':S.mp.kind==='ins';const keep=k=>Object.fromEntries(k.map(f=>[f,a[f]||'']));
  const base=!a?{}:ins?keep(['reqNo','svc','lab','cust','plant','type','remove','cal','install','bu','rs','sale','contact'])
    :Object.assign(keep(['reqNo','svc','cust','size','type','sale']),{fm:/^\d+$/.test(String(a.fm||''))?String(Number(a.fm)+1):''});
  const id=newId('mp');
  const row=Object.assign({month:mpMonth(),order,kind:ins?'ins':''},Object.fromEntries((ins?MPI_FIELDS:MP_FIELDS).map(f=>[f,''])),{days:{}},base,
    {createdAt:new Date().toISOString(),createdBy:S.me||null});
  S.mpFocus={id,f:a?'tag':'reqNo'};
  if(S.mpRows)S.mpRows.push(Object.assign({id},row));fillMp();
  mpPut(id,row);
}
function mpDel(id){
  const r=(S.mpRows||[]).find(x=>x.id===id);if(!r||!can('del'))return;
  askConfirm('ลบแถวนี้ออกจาก Master Plan?',[r.reqNo,r.cust,r.tag].filter(Boolean).join(' · ')||'แถวว่าง','ลบแถว').then(async ok=>{
    if(!ok)return;const ent=mpRowEnt(r);S.mpRows=S.mpRows.filter(x=>x.id!==id);fillMp();
    try{await Store.del(ent,id);mpInvalidate()}catch(e){toast(errText(e));noteWriteError(e)}});
}

/* ลบข้อมูล (user, 6 Oct 2026): tick rows and delete them, or delete the whole month of the open tab when nothing is ticked.
   S.mpSel = ticked row ids (cleared when the tab or month changes); every delete asks first, by id, BU1 rows only */
const mpSelBox=(r,i)=>can('del')?`<input type="checkbox" class="mp-sel" data-mp-sel="${esc(r.id)}"${S.mpSel.has(r.id)?' checked':''} aria-label="เลือกแถวที่ ${i+1}">`:'';
const mpSelAll=list=>{if(!can('del'))return '#';const n=list.filter(r=>S.mpSel.has(r.id)).length;
  return `<input type="checkbox" class="mp-sel" data-mp-selall=""${list.length&&n===list.length?' checked':''}${n&&n<list.length?' data-some="1"':''} aria-label="เลือกทุกแถวที่แสดง">`};
function mpSelSync(){
  const have=new Set((S.mpRows||[]).map(r=>r.id));S.mpSel.forEach(id=>{if(!have.has(id))S.mpSel.delete(id)});
  const b=document.querySelector('[data-mp-delbar]');if(!b)return;const n=S.mpSel.size;
  b.querySelector('span').textContent=n?`ลบที่เลือก (${n})`:'ลบข้อมูล';b.classList.toggle('on',!!n);
  b.disabled=!S.mpRows||!S.mpRows.length;
  const all=document.querySelector('[data-mp-selall]');if(all)all.indeterminate=all.dataset.some==='1';
}
async function mpDelMany(ids){
  const entOf=new Map((S.mpRows||[]).map(r=>[r.id,mpRowEnt(r)]));let done=0,fail=0;const b=document.querySelector('[data-mp-delbar]');
  const step=()=>{if(b)b.querySelector('span').textContent=`กำลังลบ ${done}/${ids.length}…`};if(b)b.disabled=true;step();S.bulk=true;
  const gone=new Set();let i=0;
  try{await Promise.all(Array.from({length:Math.min(4,ids.length)},async()=>{while(i<ids.length){const id=ids[i++];
    try{await Store.del(entOf.get(id)||'mpfm',id);gone.add(id)}catch(e){fail++;noteWriteError(e)}done++;step()}}))}
  finally{S.bulk=false}
  if(S.mpRows)S.mpRows=S.mpRows.filter(r=>!gone.has(r.id));gone.forEach(id=>S.mpSel.delete(id));
  mpInvalidate();if(!db)localPublish();else fillMp();
  toast(fail?`ลบได้ ${gone.size} จาก ${ids.length} แถว · บางแถวลบไม่สำเร็จ ลองอีกครั้ง`:`ลบแล้ว ${gone.size} แถว`);
}
async function mpDelBar(){
  if(!can('del')||!S.mpRows)return;const all=S.mpRows.filter(mpKindOk);const tab=S.mp.kind?MP_KIND[S.mp.kind]:'Master Plan';
  const [y,m]=mpMonth().split('-').map(Number);const mon=`${TH_MON_FULL[m-1]} ${y+543}`;
  const label=r=>[r.reqNo,r.cust,r.tag].filter(Boolean).join(' · ')||'แถวว่าง';
  if(S.mpSel.size){const pick=mpSorted().filter(r=>S.mpSel.has(r.id));
    if(await askConfirm(`ลบ ${pick.length} แถวที่เลือก?`,pick.slice(0,8).map(label).join('\n')+(pick.length>8?`\nและอีก ${pick.length-8} แถว`:'')+'\n\nลบแล้วกู้คืนไม่ได้',`ลบ ${pick.length} แถว`))mpDelMany(pick.map(r=>r.id));
    return}
  if(!all.length){toast('เดือนนี้ไม่มีข้อมูลให้ลบ');return}
  if(await askConfirm(`ลบ ${tab} ทั้งเดือน ${mon}?`,`ลบทั้งหมด ${all.length} แถวของ ${tab} เดือน${mon} (ไม่ว่าจะค้นหาอะไรอยู่) · ลบแล้วกู้คืนไม่ได้ ถ้ายังต้องการข้อมูล กด Excel เก็บไว้ก่อน\n\nต้องการลบเฉพาะบางแถว ให้ติ๊กช่องหน้าแถวก่อนแล้วกดลบ`,`ลบทั้ง ${all.length} แถว`))mpDelMany(all.map(r=>r.id));
}

/* ---------- ย้าย (v4.83.0): the open month's older Instrument rows (store mpins) into the one Master Plan store (mpfm, kind ins, same id,
   same fields); each old row is deleted only after its copy is saved, so a failure leaves it where it was. BU1 rows only, by id. ---------- */
const mpOldRows=()=>(S.mpRows||[]).filter(r=>r._ent==='mpins');
function mpOldHtml(){
  const n=mpOldRows().length;if(!n)return '';const ed=mpCanEdit()&&can('del');
  return `<section class="mp-old" role="note"><b>มี Instrument แบบเดิม ${n} แถวในเดือนนี้</b><span>แสดงรวมในตารางแล้ว แก้ได้ตามปกติ · ${ed?'กด "ย้ายเข้า Master Plan รวม" เพื่อเก็บเป็นแบบเดียวกับแถวอื่น (ข้อมูลเดิมครบทุกช่อง)':'ผู้มีสิทธิ์แก้และลบ Master Plan ย้ายเข้าแบบรวมได้'}</span>${ed?`<button type="button" class="btn sm primary" data-mp-moveold="">ย้ายเข้า Master Plan รวม (${n})</button>`:''}</section>`;
}
async function mpMoveOld(btn){
  if(!mpCanEdit()||!can('del'))return;const list=mpOldRows();if(!list.length)return;const [y,m]=mpMonth().split('-').map(Number);
  if(!await askConfirm(`ย้าย Instrument แบบเดิม ${list.length} แถว?`,`เดือน${TH_MON_FULL[m-1]} ${y+543} · คัดลอกทุกช่องเข้า Master Plan รวม (เป็นแถว Instrument) แล้วจึงลบแถวเดิม · ตัวเลขในช่องวันที่ยังเป็นตัวเลขเหมือนเดิม`,`ย้าย ${list.length} แถว`))return;
  if(btn){btn.disabled=true;btn.textContent='กำลังย้าย…'}S.bulk=true;let ok=0,fail=0;const now=new Date().toISOString();
  try{for(const r of list){
    try{await Store.set('mpfm',r.id,Object.assign(mpStored(r),{kind:'ins',movedAt:now,movedBy:S.me||null}));await Store.del('mpins',r.id);ok++;
      const x=(S.mpRows||[]).find(z=>z.id===r.id);if(x){delete x._ent;x.kind='ins'}}
    catch(e){fail++;noteWriteError(e)}}}
  finally{S.bulk=false}
  mpInvalidate();if(!db)localPublish();else fillMp();
  toast(fail?`ย้ายได้ ${ok} จาก ${list.length} แถว · แถวที่เหลือยังอยู่ที่เดิม ลองอีกครั้ง`:`ย้ายแล้ว ${ok} แถว · ตอนนี้เป็น Master Plan แบบเดียวกัน`);
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-mp-moveold]');if(b)mpMoveOld(b)});

/* ---------- page (v4.72.0 redesign, user 1 Dec 2026: "ปรับ design หน้า master plan … ใหม่หมดจด"; chose the language of the new
   ใบรับคำร้อง · keep the sheet + add a card view (phones open on cards) · the four pages one at a time, Master Plan first).
   One bar: Flow Meter | Instrument tabs · month ‹ › · actions; counters = Request No. by Cal อย่างเดียว / ไปหน้างาน (they filter,
   S.mp.svc); search + the view switch (S.mp.view card | sheet, kept in this browser); a line of the month's figures. ---------- */
/* v4.82.0: views tl (timeline, js/views/master-plan-tl.js — the default off phones) | card | sheet (ตารางเต็ม); kept under a new key so the
   older "sheet" choice does not hide the new timeline */
const MP_VIEWS=['tl','card','sheet'];
function mpView(){if(MP_VIEWS.includes(S.mp.view))return S.mp.view;let v='';try{v=localStorage.getItem('bu1wp.mpView2')||''}catch(e){}
  return MP_VIEWS.includes(v)?v:(window.innerWidth<=760?'card':'tl')}
const MP_ICO={imp:'<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4.5 14.5v4a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-4"/>',
  xlsx:'<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 14.5v4a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-4"/>',
  pdf:'<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>',
  del:'<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5"/>'};
const mpIco=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${MP_ICO[k]}</svg>`;
const MP_PAGES=[['plan','แผนงาน','ไทม์ไลน์ / การ์ด / ตารางเต็ม ของเดือน'],['lab','สรุป Lab','Lab ไหนว่าง / เต็ม ทุกวัน และจำนวนเครื่องแยกตาม Lab × Type'],['sum','สรุปรหัสงาน / อุปกรณ์','จำนวนรหัสงานทั้งเดือน รายวัน และจำนวนอุปกรณ์ตาม Type']];
function mpPage(){const ok=k=>MP_PAGES.some(p=>p[0]===k);if(ok(S.mp.page))return S.mp.page;let v='';try{v=localStorage.getItem('bu1wp.mpPage')||''}catch(e){}return ok(v)?v:'plan'}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-mp-page]');if(!b)return;
  S.mp.page=b.dataset.mpPage;try{localStorage.setItem('bu1wp.mpPage',S.mp.page)}catch(err){}S.anim='view';render()});
/* the 4 KPI cards (v4.94.0): Request No. / เครื่อง · Cal เดือนนี้ · Lab ว่างวันนี้ · ยังไม่ลง Weekly Plan — each opens the tab it belongs to */
function mpKpiHtml(all){
  if(!all)return '';
  const G=mpGroups(all).filter(g=>g.pn);const fm=all.filter(r=>mpKind(r)==='fm').length,ins=all.length-fm;
  const tok=c=>all.reduce((a,r)=>a+Object.values(r.days||{}).reduce((b,v)=>b+mpTokens(v).filter(x=>x===c).length,0),0);
  const C=tok('C'),W=tok('W');
  const fr=typeof mlbFreeToday==='function'?mlbFreeToday():null;
  const site=G.filter(g=>mpSvcSite(mpSvcOf(g.rows)));const noWp=site.filter(g=>mpWpOf(g.pn)===0).length;
  const card=(pg,cls,lab,val,sub,tip)=>`<button type="button" class="mpk${cls?' '+cls:''}" data-mp-page="${pg}" title="${esc(tip)}"><span>${lab}</span><b>${val}</b><small>${sub}</small></button>`;
  const frN=fr?fr.free.length:null;
  return card('plan','','Request No.',G.length,`${all.length} เครื่อง · FM ${fm} · INS ${ins}`,'เปิดแท็บแผนงาน')
    +card('sum','','Cal เดือนนี้',C+W,`C ${C} · W (Witness) ${W}`,'จำนวนรหัส C และ W ในช่องวันที่ของเดือน · เปิดแท็บสรุปรหัสงาน')
    +card('lab',fr&&!frN&&!fr.some.length?'bad':'ok',fr?(fr.today?'Lab ว่างวันนี้':`Lab ว่าง ${fmtShort(parseD(fr.k))}`):'Lab ว่าง',fr?`${frN}<i>/${fr.n}</i>`:'…',
      fr?(frN?fr.free.slice(0,4).map(labDisp).join(' · ')+(frN>4?` +${frN-4}`:''):fr.some.length?`ยังรับเพิ่มได้: ${fr.some.slice(0,3).map(labDisp).join(' · ')}`:'ไม่มี Lab ว่าง'):'กำลังรวมข้อมูล','เปิดแท็บสรุป Lab')
    +card('plan',noWp?'warn':'',`ยังไม่ลง Weekly Plan`,noWp,site.length?`จาก ${site.length} Request ที่ต้องไปหน้างาน`:'ไม่มี Request ที่ต้องไปหน้างาน','Request ที่เลือก Cal + หน้างาน / หน้างานอย่างเดียว แต่ยังไม่มีแผนใน Weekly Plan Onsite');
}
function renderMp(){
  if(notReady())return loading();
  /* v4.83.1: no kind filter any more (user: "ลบตรงนี้ออก") — every row of the month is always shown */
  S.mp.kind='';mpWatch();const view=mpView();
  const [y,m]=mpMonth().split('-').map(Number);const isNow=mpMonth()===ymd(new Date()).slice(0,7);
  const ed=mpCanEdit();const pg=mpPage();
  /* v4.82.0: one slim bar (month · Cal / หน้างาน chips · search · view · icon actions), the figures in one small line under it
     v4.94.0: under the bar 4 KPI cards (#mpKpi) and the page tabs แผนงาน | สรุป Lab | สรุปรหัสงาน / อุปกรณ์ (S.mp.page) — the summaries
     left the top of the page; the Cal / หน้างาน chips, search and view switch belong to แผนงาน (hidden on the other tabs by css) */
  return `<div class="mpr mpr2" data-pg="${pg}" style="--lc:${LINE.fm.color}">
    <section class="mpr-bar mpr-bar2">
      <div class="mpr-line">
        <div class="mpr-mon"><button type="button" class="icon-btn" data-mp-mon="-1" aria-label="เดือนก่อน">‹</button>
          <div class="mpr-mt"><b>${TH_MON_FULL[m-1]} ${y+543}</b><span>${isNow?'เดือนนี้':'<button type="button" class="lnk" data-mp-mon="0">กลับเดือนนี้</button>'}</span></div>
          <button type="button" class="icon-btn" data-mp-mon="1" aria-label="เดือนถัดไป">›</button>
          <label class="mp-pick" title="เลือกเดือน"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg><input type="month" id="mp-month" value="${esc(mpMonth())}" aria-label="เลือกเดือน"></label></div>
        <div class="mpr-chips" id="mpStats" role="group" aria-label="กรอง Request No. ตาม Cal อย่างเดียว / ไปหน้างาน"></div>
        <label class="jbl-q mpr-q"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg><input type="search" id="mp-q" placeholder="ค้นหา PN · JOB · ลูกค้า · Tag · Plant · SALE" value="${esc(S.mp.q)}" aria-label="ค้นหาใน Master Plan" autocomplete="off"></label>
        <div class="jbl-view mpr-view" role="group" aria-label="มุมมอง"><button type="button" data-mp-view="tl" aria-pressed="${view==='tl'}">ไทม์ไลน์</button><button type="button" data-mp-view="card" aria-pressed="${view==='card'}">การ์ด</button><button type="button" data-mp-view="sheet" aria-pressed="${view==='sheet'}">ตารางเต็ม</button></div>
        <div class="mp-act mpr-act mpr-act2">
          ${ed?`<button type="button" class="btn" data-mp-imp-xlsx="" title="อ่านแผ่นงาน Master Plan ของทีมจากไฟล์ Excel (.xlsx / .xls) เข้าเดือนนี้" aria-label="นำเข้า Excel">${mpIco('imp')}<i>นำเข้า</i></button>`:''}
          <button type="button" class="btn" data-mp-xlsx="" title="ดาวน์โหลดเดือนนี้เป็นไฟล์ Excel (นำเข้ากลับได้)" aria-label="ดาวน์โหลด Excel">${mpIco('xlsx')}<i>Excel</i></button>
          <button type="button" class="btn" data-mp-pdf="" title="พิมพ์ / บันทึกเป็น PDF (A3 แนวนอน)" aria-label="พิมพ์ / PDF">${mpIco('pdf')}<i>PDF</i></button>
          ${can('del')?`<button type="button" class="btn" data-mp-dupchk="" title="หาแถวที่ซ้ำกับเครื่องเดียวกัน หรือ TAG ไม่ตรงกับใบรับคำร้อง (เดือนที่เปิดอยู่)" aria-label="ตรวจแถวซ้ำ"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="11" height="11" rx="2"/><path d="M9 20h9a2 2 0 0 0 2-2V9"/></svg><i>ตรวจแถวซ้ำ</i></button>`:''}
          ${can('del')?`<button type="button" class="btn mp-delbtn" data-mp-delbar="" title="ลบแถวที่ติ๊กเลือก (ในตาราง) · ไม่ได้เลือกแถว = ลบข้อมูลทั้งเดือน">${mpIco('del')}<span>ลบข้อมูล</span></button>`:''}
          ${ed?'<button type="button" class="btn primary" data-mp-add=""><span class="plus">+</span> เพิ่มแถว</button>':''}
          ${!ed&&S.level?'<span class="mpr-ro" title="แก้ไข Master Plan ได้เฉพาะ Admin · Planner · Engineer">🔒 ดูอย่างเดียว</span>':''}
        </div></div>
    </section>
    <div class="mpr-kpi" id="mpKpi" role="group" aria-label="ตัวเลขสำคัญของเดือน"></div>
    <nav class="mpr-ptabs" role="tablist" aria-label="ส่วนของหน้า Master Plan">${MP_PAGES.map(([k,l,d])=>`<button type="button" role="tab" data-mp-page="${k}" aria-selected="${pg===k}" title="${esc(d)}">${l}</button>`).join('')}</nav>
    ${typeof mpInboxHtml==='function'?mpInboxHtml():''/* ใบรับคำร้องเข้ามาใหม่ (mp-jobs.js) */}
    <div id="mpOld"></div>
    <div class="mpr-figs" id="mpFigs"></div>
    <div id="mpBody" class="mpr-body view-${view}"></div>
    </div>
    <datalist id="dl-mpSale">${[...new Set(DEFAULT_SALES.concat(sales().map(s=>s.name)))].map(n=>`<option value="${esc(n)}">`).join('')}</datalist>`;
}
/* the counters (filters) and the figures line; all = the month's rows, list = the ones shown, figs = [value, label, tone] */
function mpTop(all,list,figs){
  const ob=$('#mpOld');if(ob)ob.innerHTML=mpOldHtml();
  const st=$('#mpStats');
  if(st){const c=mpSvcCount(all);const G=mpGroups(all).filter(g=>g.pn);
    const n={'':G.length,site:c.site,both:c.both,cal:c.cal,none:c.none};
    const bk=k=>G.filter(g=>mpSvcOf(g.rows)===k&&mpWpOf(g.pn)===0).length;
    st.innerHTML=[['','ทั้งหมด'],['cal','Cal อย่างเดียว'],['both','Cal + หน้างาน'],['site','หน้างานอย่างเดียว'],['none','ยังไม่เลือก']].map(([k,l])=>{const bad=mpSvcSite(k)?bk(k):0;const w=bad?`ยังไม่ลง Weekly Plan ${bad} Request`:'';
      return `<button type="button" class="mpr-chip s-${k||'all'}${w?' alert':''}" data-mp-svcf="${k}" aria-pressed="${S.mp.svc===k}"${w?` title="${esc(w)}"`:''}><span>${l}</span><b>${n[k]}</b>${w?`<i aria-label="${esc(w)}">⚠${bad}</i>`:''}</button>`}).join('')}
  const k=$('#mpKpi');if(k)k.innerHTML=S.mpRows?mpKpiHtml(all):'';
  /* v4.94.0: under the tabs only what the แผนงาน tab needs — "แสดง x จาก y แถว" while filtered and the non-code cells; the month's figures,
     code chips and Type totals moved to the สรุปรหัสงาน / อุปกรณ์ tab (mpFigsHtml) */
  const f=$('#mpFigs');
  if(f)f.innerHTML=mpPage()!=='plan'||!all.length?'':(list.length!==all.length?`<span class="mpr-fig q">แสดง <b>${list.length}</b> จาก ${all.length} แถว</span>`:'')+mpBadChip(all);
}
/* the month's figures (rows, kinds, Ins / Flowcom / Clamp-on, Total Booking / cal), every code with its total, Type totals */
function mpFigsHtml(all,figs){
  const cd=figs.filter(x=>x[2]==='cd'),rest=figs.filter(x=>x[2]!=='cd');const head=rest.filter(x=>!/^Total/.test(x[1])),tail=rest.filter(x=>/^Total/.test(x[1]));
  const one=([v,l,tone])=>`<span class="mpr-fig${tone?' '+tone:''}"><b>${v}</b>${l}</span>`;
  return `<section class="mp-card mps-sum"><header class="mlb-hd"><div><h3>สรุปรหัสงาน / อุปกรณ์</h3><p>ตัวเลขทั้งเดือน · จำนวนแต่ละรหัสงาน · จำนวนอุปกรณ์ตาม Type</p></div></header>
    <div class="mpr-figs">${head.map(one).join('')}${tail.map(one).join('')}</div>
    ${cd.length?`<h4 class="mlb-h">รหัสงานทั้งเดือน</h4><div class="mpr-cdl" role="list" aria-label="รหัสงานทั้งเดือน">${cd.map(([v,c,,name])=>`<span class="mpr-cd k-${mpCellCls(c)}${v?'':' zero'}" role="listitem" title="${esc(c)} · ${esc(name)} · ${v} ครั้งในเดือนนี้"><i>${esc(c)}</i><b>${v}</b></span>`).join('')}${mpBadChip(all)}</div>`:''}
    <h4 class="mlb-h">จำนวนอุปกรณ์ตาม Type</h4>${mpTypeTotals(all)}</section>`;
}
/* v4.84.1: day cells of the month that are not work codes — a button to the first one (editors) */
function mpBadChip(all){const n=mpBadList(all).length;if(!n)return '';
  const t=`ช่องวันที่ที่ไม่ใช่รหัสงาน ${n} ช่อง (ลงไว้ก่อนใช้ตัวย่อเท่านั้น หรือตัวเลขจำนวนของ Instrument แบบเดิม)`;
  return mpCanEdit()?`<button type="button" class="mpr-badgo" data-mp-badgo="" title="${esc(t)} · กดเพื่อไปแก้ทีละช่อง"><i aria-hidden="true">⚠</i>ไม่ใช่รหัสงาน <b>${n}</b> ช่อง · ไปแก้</button>`
    :`<span class="mpr-badgo" role="listitem" title="${esc(t)}"><i aria-hidden="true">⚠</i>ไม่ใช่รหัสงาน <b>${n}</b> ช่อง</span>`}
/* Total ของอุปกรณ์ (v4.84.0, user 3 Dec 2026: "เพิ่มการนับ Total ของอุปกรณ์ในหน้า master plan"; chose by Type): the month's rows = meters,
   counted per kind and per Type (spelling of the first row, case / spaces ignored; no Type = "ไม่ระบุ Type"), most first */
function mpTypeCount(rows){const m=new Map();rows.forEach(r=>{const t=String(r.type||'').trim();const k=t?t.toUpperCase().replace(/\s+/g,' '):'';
  const o=m.get(k)||{name:t||'ไม่ระบุ Type',n:0,none:!t};o.n++;m.set(k,o)});return [...m.values()].sort((a,b)=>(a.none-b.none)||(b.n-a.n)||a.name.localeCompare(b.name))}
function mpTypeTotals(all){
  const g=[['fm',all.filter(r=>mpKind(r)==='fm')],['ins',all.filter(r=>mpKind(r)==='ins')]].filter(x=>x[1].length);
  return `<div class="mpr-tyl" role="list" aria-label="จำนวนอุปกรณ์แยกตาม Type"><span class="mpr-tyt">รวมอุปกรณ์ <b>${all.length}</b> เครื่อง</span>${g.map(([k,rows])=>`<span class="mpr-tyg k-${k}"><em>${MP_KIND[k]} <b>${rows.length}</b></em>${mpTypeCount(rows).map(t=>`<span class="mpr-ty${t.none?' none':''}" role="listitem" title="${esc(MP_KIND[k]+' · '+t.name+' · '+t.n+' เครื่อง')}"><i>${esc(t.name)}</i><b>${t.n}</b></span>`).join('')}</span>`).join('')}</div>`;
}
/* Cal อย่างเดียว / ไปหน้างาน: counted per Request No.; the counters filter the page (S.mp.svc) — v4.72.0 replaced the tiles / chips */
function mpSvcCount(all){const c={cal:0,site:0,both:0,none:0};mpGroups(all).filter(g=>g.pn).forEach(g=>{const s=mpSvcOf(g.rows);c[MP_SVC[s]?s:'none']++});return c}
const mpCardHead=(t,sub,act)=>`<header class="mp-card-h"><div><h3>${t}</h3><p>${sub}</p></div>${act?`<div class="mp-card-act">${act}</div>`:''}</header>`;
/* v4.83.0: one sheet for both kinds (the Flow Meter form). Instrument rows (kind ins) take the same work codes in the day cells (an older
   count stays a number); their own fields (LAB, Plant, Range, Remove / Cal / install, BU, รับ/ส่ง, ชื่อลูกค้า, Total Booking) are in the side panel. */
function fillMp(){
  const body=$('#mpBody');if(!body)return;mpSelSync();const pg=mpPage();{const root=body.closest('.mpr2');if(root)root.dataset.pg=pg}
  if(!S.mpRows){body.innerHTML=`<p class="hint mp-wait"><span class="sk-spin" aria-hidden="true"></span> กำลังโหลด Master Plan ของเดือนนี้…</p>`;mpTop([],[],[]);return}
  const days=mpDays();const all=mpSorted().filter(mpKindOk);const list=all.filter(mpMatch);const ed=mpCanEdit(),del=can('del');
  const today=ymd(new Date());
  const fmR=all.filter(r=>mpKind(r)==='fm'),insR=all.filter(r=>mpKind(r)==='ins');
  /* totals: Flow meter = rows with a meter No.; Ins / Flowcom / Clamp-on = the sum of the column; W and Cal per day; Instrument Booking / Total cal */
  const tot={fm:fmR.filter(r=>String(r.fm||'').trim()).length,ins:fmR.reduce((a,r)=>a+mpNum(r.ins),0),fc:fmR.reduce((a,r)=>a+mpNum(r.fc),0),co:fmR.reduce((a,r)=>a+mpNum(r.co),0)};
  const per=code=>days.map(d=>all.reduce((a,r)=>a+mpTokens((r.days||{})[d.getDate()]).filter(x=>x===code.toUpperCase()).length,0));
  const wDay=per('W'),cDay=per('C');const sum=a=>a.reduce((x,y)=>x+y,0);
  const tb=insR.reduce((a,r)=>a+mpNum(r.booking),0),tc=insR.reduce((a,r)=>a+mpCal(r),0);
  const figs=[[all.length,'แถว'],fmR.length?[fmR.length,'Flow Meter']:null,insR.length?[insR.length,'Instrument']:null,tot.ins?[tot.ins,'Ins']:null,tot.fc?[tot.fc,'Flowcom']:null,tot.co?[tot.co,'Clamp-on']:null,
    ...MP_ALL_CODES.map(([c,name])=>[sum(per(c)),c,'cd',name]),insR.length?[tb,'Total Booking']:null,insR.length?[tc,`Total cal${tb?` · ${Math.round(tc/tb*100)}%`:''}`,'c']:null].filter(Boolean);mpTop(all,list,figs);
  if(mpView()!=='tl'||pg!=='plan')mpTlClose();
  const imp=ed?'<button type="button" class="btn sm" data-mp-import="">ดึงจาก Weekly plan instrument</button>':'';
  if(pg==='lab'){body.innerHTML='<div id="mpLabs"></div>';mlbFill();return}/* สรุป Lab (mp-labs.js) */
  const dayCls=d=>{const k=ymd(d);return [isOffDay(d)?'off':'',holidayOf(k)?'hol':'',k===today?'today':''].filter(Boolean).join(' ')};
  const dayTitle=d=>holidayOf(ymd(d))||'';
  /* the code legend: every code's count per day and in the month (tab สรุปรหัสงาน / อุปกรณ์ since v4.94.0, always open there) */
  const lgdHtml=()=>{const legend=MP_ALL_CODES.map(([c,name])=>{const a=per(c);return `<tr><th class="lg">${esc(c)}<span>${esc(name)}</span></th>${a.map((n,i)=>`<td class="d ${dayCls(days[i])}">${n||''}</td>`).join('')}<td class="t">${sum(a)}</td></tr>`}).join('');
    return `<section class="mp-card mpr-lgd"><header class="mlb-hd"><div><h3>สรุปรายวันตามรหัสงาน</h3><p>จำนวนแต่ละรหัสในช่องวันที่ (D/C/I นับ D, C, I อย่างละครั้ง) · ความหมายของรหัส</p></div></header><div class="mp-scroll"><table class="mp-lg"><thead><tr><th class="lg">รหัส</th>${days.map(d=>`<th class="d ${dayCls(d)}"><small>${EN_DAY[d.getDay()]}</small>${d.getDate()}</th>`).join('')}<th class="t">รวม</th></tr></thead><tbody>${legend}</tbody></table></div>
    <p class="hint mp-note">รหัสในช่องวันที่: ${MP_CODES.map(([c,n])=>`<b>${esc(c)}</b> ${esc(n)}`).join(' · ')} · อื่น ๆ ${MP_OTHER.map(([c,n])=>`<b>${esc(c)}</b> ${esc(n)}`).join(' · ')} · ใส่ได้เฉพาะตัวย่อ (พิมพ์ชื่อเต็ม เช่น Disconnect ระบบเปลี่ยนเป็น D ให้) · ใส่หลายรหัสในวันเดียวคั่นด้วย / เช่น D/C/I · กด Enter เพื่อลงไปแถวถัดไป</p></section>`};
  if(pg==='sum'){body.innerHTML=mpFigsHtml(all,figs)+lgdHtml();return}
  if(!S.mpRows.length){body.innerHTML=emptyState('ยังไม่มี Master Plan ของเดือนนี้',ed?'กด "+ เพิ่มแถว" แล้วพิมพ์ Request No. Customer Tag … และรหัสงานในช่องวันที่ เช่น D, W, I หรือ D/C/I ระบบบันทึกทันทีเมื่อออกจากช่อง · ใบรับคำร้องที่ Sale ส่งเข้ามาเองตาม PN ทั้ง Flow Meter และ Instrument · หรือนำเข้าแผ่นงานของทีมจากไฟล์ Excel':'ยังไม่มีใครกรอกแผนของเดือนนี้',ed?`<button type="button" class="btn primary" data-mp-add="">+ เพิ่มแถวแรก</button> <button type="button" class="btn" data-mp-imp-xlsx="">นำเข้าจาก Excel</button> ${imp}`:'',CAL_ICON);return}
  if(mpView()==='card'){body.innerHTML=mpCardsHtml(list,ed);return}
  const insNote=ed?`<p class="hint mp-note mpt-imp">รายการที่ลงไว้ใน Weekly plan instrument ของเดือนนี้ ${imp}</p>`:'';
  if(mpView()==='tl'){mpTlPut(body,mpTlHtml(list,ed,insNote));return}
  const cell=(r,f,cls,dl)=>mpCell(r,f,cls,dl,ed);
  /* an Instrument row has no Size / Flow meter No. / Ins / Flowcom / Clamp-on: those cells show its LAB / Plant instead (edited in the side panel) */
  const insCells=r=>`<td class="mp-c sz c mp-insx" title="LAB">${esc(r.lab?jbLabCode(r.lab):'')}</td>`;
  const insTail=r=>`<td class="mp-c n mp-insx" colspan="4" title="Instrument · แก้ LAB / Plant / Range / วันที่ / Booking ได้ที่แผงด้านขวาของไทม์ไลน์">${esc([r.plant?'Plant '+r.plant:'',r.booking?`Cal ${mpCal(r)}/${r.booking}`:''].filter(Boolean).join(' · '))}</td>`;
  const head=`<tr class="mp-tw"><th class="no"></th><th class="rq lbl" title="จำนวน W (Cal &amp; Witness) ต่อวัน">W · Witness</th><th colspan="9"></th>${wDay.map((n,i)=>`<th class="d ${dayCls(days[i])}">${n||''}</th>`).join('')}<th colspan="${del?2:1}"></th></tr>
    <tr class="mp-tc"><th class="no"></th><th class="rq lbl" title="จำนวน C (Cal.) ต่อวัน">Cal</th><th colspan="9"></th>${cDay.map((n,i)=>`<th class="d ${dayCls(days[i])}">${n||''}</th>`).join('')}<th colspan="${del?2:1}"></th></tr>
    <tr class="mp-th"><th class="no">${mpSelAll(list)}</th><th class="rq">Request No.<small>เครื่อง = JOB No.</small></th><th class="cu">Customer</th><th class="tg">Tag</th><th class="sz">Size<small>Inch / LAB</small></th><th class="ty">Type<small>FM / INS</small></th><th class="sl">SALE</th>
      <th class="n">Flow meter<small>${tot.fm}</small></th><th class="n">Ins<small>${tot.ins}</small></th><th class="n">Flowcom<small>${tot.fc}</small></th><th class="n">Clamp-on<small>${tot.co}</small></th>
      ${days.map(d=>`<th class="d ${dayCls(d)}"${dayTitle(d)?` title="${esc(dayTitle(d))}"`:''}><small>${EN_DAY[d.getDay()]}</small>${d.getDate()}</th>`).join('')}<th class="rm">Remark</th>${del?'<th class="x"></th>':''}</tr>`;
  const span=10+days.length+(del?1:0);
  const rowsHtml=mpGroups(list).map((g,gi)=>(g.pn?mpGroupHead(g,gi,ed,span):'')+g.rows.map((r,ri)=>{const dv=r.days||{};const no=g.pn?`${gi+1}.${ri+1}`:String(gi+1);const i=list.indexOf(r);const ins=mpKind(r)==='ins';
    return `<tr class="mp-row${g.pn?' sub':''}${ins?' kind-ins':''}${r.sample?' sample':''}${S.mpSel.has(r.id)?' sel':''}" data-mp-row="${esc(r.id)}"><td class="no">${mpSelBox(r,i)}${ed?`<button type="button" class="mp-plus" data-mp-add="${esc(r.id)}" title="เพิ่มเครื่องถัดไปของ Request No. เดียวกัน (ใต้แถวนี้)" aria-label="เพิ่มแถวใต้แถวที่ ${no}">+</button>`:''}<span>${no}</span>${ins?'<i class="mp-kb" title="Instrument">INS</i>':''}</td>
      ${g.pn?cell(r,'jobNo','rq mono jn'):cell(r,'reqNo','rq mono')}${cell(r,'cust','cu')}${cell(r,'tag','tg mono')}${ins?insCells(r):cell(r,'size','sz c','dl-mpSize')}${cell(r,'type','ty','dl-mpType')}${cell(r,'sale','sl','dl-mpSale')}
      ${ins?insTail(r):cell(r,'fm','n c')+cell(r,'ins','n c')+cell(r,'fc','n c')+cell(r,'co','n c')}
      ${days.map(d=>{const n=d.getDate();const v=dv[n]||'';const c=mpTlCls(v,ins)+mpBadCls(v);const bt=c.includes('bad')?` title="${esc(MP_BAD_TIP)}"`:'';
        return ed?`<td class="d ${dayCls(d)} ${c}"${bt}><input class="mp-in d" data-mp="${esc(r.id)}|d|${n}" value="${esc(v)}" list="dl-mpCode" maxlength="60" aria-label="${esc(r.tag||r.reqNo||'แถว '+(i+1))} วันที่ ${n}"></td>`
          :`<td class="d ${dayCls(d)} ${c}"${bt}>${esc(v)}</td>`}).join('')}
      ${cell(r,'remark','rm')}${del?`<td class="x"><button type="button" class="ph-x2" data-mp-del="${esc(r.id)}" aria-label="ลบแถวที่ ${no}">×</button></td>`:''}</tr>`}).join('')).join('')
    ||`<tr><td colspan="${13+days.length}" class="hint" style="padding:16px 12px">ไม่พบแถวที่ตรงกับตัวกรอง</td></tr>`;
  body.innerHTML=`<section class="mp-card">${mpCardHead(S.mp.kind?MP_KIND[S.mp.kind]:'Master Plan',`${list.length} แถว · แถวบน W และ Cal ต่อวัน · ช่อง C เขียวอ่อน W เขียว · เสาร์-อาทิตย์สีเทา วันหยุดสีแดง${insR.length?' · แถว INS = Instrument (LAB / Plant / Range / วันที่ แก้ที่แผงด้านขวาของไทม์ไลน์)':''}`,mpLegendDots())}<div class="mp-scroll main"><table class="mp-tbl${ed?' ed':''}"><thead>${head}</thead><tbody>${rowsHtml}</tbody></table></div></section>
    ${insNote}`;
  mpKeepScroll(body);
  if(S.mpFocus){const f=body.querySelector(`[data-mp="${CSS.escape(S.mpFocus.id)}|${S.mpFocus.f}"]`);S.mpFocus=null;if(f){f.focus();f.scrollIntoView({block:'nearest',inline:'nearest'})}}
}
/* the colour key of the sheet's day cells (the head of the Flow Meter card) */
const mpLegendDots=()=>`<span class="mpr-key"><i class="w"></i>W <i class="c"></i>C <i class="di"></i>D / I <i class="os"></i>On-Site <i class="sw"></i>SWITCH <i class="off"></i>เสาร์-อาทิตย์ <i class="hol"></i>วันหยุด</span>`;
/* ---------- card view (v4.72.0): one card a Request No. — customer, Cal / หน้างาน (+ Weekly Plan check), the month as a strip of day
   cells, each meter with its JOB No. and its days; editing stays in the sheet ("แก้ในตาราง" jumps to the group) ---------- */
function mpCardsHtml(list,ed){
  const days=mpDays();const today=ymd(new Date());const G=mpGroups(list);
  const loose=G.filter(g=>!g.pn).length;
  const cards=G.filter(g=>g.pn).map(g=>mpCardOne(g,ed,days,today)).join('');
  const lc=loose?`<article class="mpr-card loose"><b>${loose} แถวยังไม่มี Request No.</b><span>พิมพ์ Request No. (PN) ในตาราง แล้วระบบดึงเครื่องจากใบรับคำร้องให้</span><button type="button" class="btn sm" data-mp-view="sheet">กรอกในตาราง</button></article>`:'';
  return cards||lc?`<div class="mpr-grid">${cards}${lc}</div>`:`<div class="jbl-empty"><b>ไม่พบ Request No. ที่ตรงกับตัวกรอง</b><span>ลองเปลี่ยนตัวกรองด้านบนหรือคำค้น</span></div>`;
}
function mpCardOne(g,ed,days,today){
  /* v4.83.0: a group may hold both kinds; each meter keeps its own (INS = LAB / Plant / dates, an older count = a number) */
  const allIns=g.rows.every(r=>mpKind(r)==='ins');const job=S.jobs.find(j=>j.state!=='cancelled'&&String(j.planNo||'').toUpperCase()===g.pn);
  const first=f=>{const r=g.rows.find(x=>String(x[f]||'').trim());return r?String(r[f]).trim():''};
  const s=mpSvcOf(g.rows);const nw=typeof mpInTag==='function'?mpInTag(g.pn):'';
  const rank=['w','c','os','sw','di','x'];
  const strip=days.map(d=>{const n=d.getDate();const vals=g.rows.map(r=>String((r.days||{})[n]||'').trim()).filter(Boolean);const k=ymd(d);
    const cls=rank.concat(['cnt']).find(c=>vals.some(v=>mpTlCls(v,/^\d+(\.\d+)?$/.test(v))===c))||(vals.length?'x':'');
    const tip=vals.length?`${n} ${TH_MON[d.getMonth()]}: ${[...new Set(vals)].join(', ')}`:`${n} ${TH_MON[d.getMonth()]}`;
    return `<i class="${[cls,vals.some(mpBadDay)?'bad':'',isOffDay(d)?'off':'',holidayOf(k)?'hol':'',k===today?'today':''].filter(Boolean).join(' ')}" title="${esc(tip)}"></i>`}).join('');
  const meters=g.rows.map((r,i)=>{const dv=r.days||{};const ins=mpKind(r)==='ins';
    const codes=Object.keys(dv).filter(k=>String(dv[k]||'').trim()).sort((a,b)=>a-b).map(k=>`<span class="mpr-code ${mpTlCls(dv[k],ins)}${mpBadCls(dv[k])}"${mpBadDay(dv[k])?` title="${esc(MP_BAD_TIP)}"`:''}><small>${k}</small>${esc(dv[k])}</span>`).join('');
    const sub=(ins?[r.type,r.lab?jbLabCode(r.lab):'',r.range,[r.remove,r.cal,r.install].some(Boolean)?`ถอด ${r.remove||'–'} · Cal ${r.cal||'–'} · ติดตั้ง ${r.install||'–'}`:'']:[r.size?r.size+'"':'',r.type,r.fm?'Flow meter No. '+r.fm:'']).filter(Boolean).join(' · ');
    /* v4.89.2: the INS badge sits on the Tag line — as its own grid item it pushed the codes into the 18 px number column */
    return `<li><span class="no">${i+1}</span><div class="mpr-m"><span class="mpr-tg"><b class="mono">${esc(r.tag||'(ยังไม่มี Tag)')}</b>${ins?'<i class="mp-kb" title="Instrument">INS</i>':''}</span>${r.jobNo?`<span class="jn mono">${esc(r.jobNo)}</span>`:'<span class="jn none">ยังไม่เปิด JOB</span>'}${sub?`<small>${esc(sub)}</small>`:''}</div>
      <div class="mpr-codes">${codes||'<span class="mpr-nod">ยังไม่ลงวัน</span>'}${ins?`<span class="mpr-tot">Cal <b>${mpCal(r)}</b>/${esc(r.booking||'0')}</span>`:''}</div></li>`}).join('');
  const sc=s==='site'?'#c2410c':s==='both'?'#7c3aed':s==='cal'?'#0b8fd6':'var(--line)';
  return `<article class="jbl-card mpr-card svc-${s}${nw?' is-new':''}" data-mp-grp-row="${esc(g.pn)}" style="--c:${sc}">
    <header>${job?`<button type="button" class="jbl-pn mono mpr-pn" data-job-open="${esc(job.id)}" title="เปิดใบรับคำร้อง">${esc(g.label)}</button>`:`<b class="jbl-pn mono">${esc(g.label)}</b>`}${nw}<span class="grow"></span><span class="mpr-n">${g.rows.length} ${allIns?'รายการ':'เครื่อง'}</span></header>
    <div class="jbl-cust"><b>${esc(first('cust')||'—')}</b><span>${[first('plant')?'Plant '+first('plant'):'',first('sale')?'SALE '+first('sale'):'',first('contact')].filter(Boolean).map(esc).join(' · ')||'&nbsp;'}</span></div>
    <div class="mpr-svc">${mpSvcHtml(g,ed)}</div>
    <div class="mpr-strip" style="--n:${days.length}" aria-hidden="true">${strip}</div>
    <div class="mpr-scale" aria-hidden="true"><span>1</span><span>${Math.ceil(days.length/2)}</span><span>${days.length}</span></div>
    <ul class="mpr-meters">${meters}</ul>
    <footer><button type="button" class="btn sm" data-mp-goto="${esc(g.pn)}">${ed?'แก้ในไทม์ไลน์':'ดูในไทม์ไลน์'}</button>${job?`<button type="button" class="btn sm ghost" data-job-open="${esc(job.id)}">ใบรับคำร้อง</button>`:''}</footer>
  </article>`;
}
/* ---------- ตรวจแถวซ้ำ (v4.74.2, user chose a check button for rows already doubled): in the open month and tab, per Request No. that has
   a request — a row whose Tag is no meter of the request (of this kind), or a second row of the same meter (the kept one = has day codes,
   then a JOB No., then linked). Rows without a Tag are left alone. Ticked by default: rows with no day codes and no JOB No. ---------- */
function mpDupFind(){
  const out=[];/* v4.83.0: both kinds in one sheet — each row is checked against the request's meters of its own kind */
  mpGroups(mpSorted().filter(mpKindOk)).filter(g=>g.pn).forEach(g=>{
    const j=S.jobs.find(x=>x.state!=='cancelled'&&String(x.planNo||'').trim().toUpperCase()===g.pn);if(!j)return;
    const ofKind=k=>(j.items||[]).filter(it=>String(it.tag||'').trim()&&jbItemKind(it,j)===k);const all=(j.items||[]).filter(it=>String(it.tag||'').trim());const ids=new Set(all.map(it=>it.id));
    const itemOf=r=>{const mine=ofKind(mpKind(r));if(r.itemId&&mine.some(it=>it.id===r.itemId))return r.itemId;const it=mine.find(x=>mdKey(x.tag)===mdKey(r.tag));return it?it.id:''};
    const score=r=>(mpHasDays(r)?4:0)+(r.jobNo?2:0)+(r.itemId&&ids.has(r.itemId)?1:0);
    const per=new Map();
    g.rows.filter(r=>String(r.tag||'').trim()).forEach(r=>{const k=itemOf(r);
      if(!k){const mine=ofKind(mpKind(r));out.push({r,pn:g.label,why:`TAG ไม่ตรงกับเครื่อง ${MP_KIND[mpKind(r)]} ในใบรับคำร้อง${mine.length?` (ในใบ: ${mine.map(i=>i.tag).join(', ')})`:' (ใบนี้ไม่มีเครื่องชนิดนี้)'}`});return}
      if(!per.has(k))per.set(k,[]);per.get(k).push(r)});
    per.forEach(list=>{if(list.length<2)return;const keep=list.slice().sort((a,b)=>score(b)-score(a))[0];
      list.filter(r=>r!==keep).forEach(r=>out.push({r,pn:g.label,why:`ซ้ำกับอีกแถวของเครื่องเดียวกัน (เก็บแถว ${keep.tag}${mpHasDays(keep)?' ที่มีรหัสวัน':''})`}))});
  });
  return out;
}
function mpDupCheck(){
  if(!can('del')||!S.mpRows)return;const list=mpDupFind();const [y,m]=mpMonth().split('-').map(Number);const tn=S.mp.kind?MP_KIND[S.mp.kind]:'ทุกชนิด';
  if(!list.length){toast(`ไม่พบแถวซ้ำใน Master Plan ${tn} เดือน${TH_MON_FULL[m-1]} ${y+543}`);return}
  let d=$('#mpDupDlg');if(!d){d=document.createElement('dialog');d.id='mpDupDlg';d.className='confirm-dlg mpd-dlg';d.setAttribute('aria-labelledby','mpDupT');document.body.appendChild(d)}
  const nd=r=>Object.values(r.days||{}).filter(v=>String(v==null?'':v).trim()).length;
  d.innerHTML=`<form method="dialog" class="confirm-wrap"><h2 id="mpDupT">ตรวจแถวซ้ำ · ${tn} · ${TH_MON_FULL[m-1]} ${y+543}</h2>
    <p>แถวที่ TAG ไม่ตรงกับเครื่องในใบรับคำร้อง หรือซ้ำกับอีกแถวของเครื่องเดียวกัน · ติ๊กแถวที่จะลบ (ติ๊กไว้ให้แล้ว = แถวที่ยังไม่มีรหัสในช่องวันและไม่มี JOB No.)</p>
    <div class="mpd-list">${list.map(x=>`<label class="mpd-row"><input type="checkbox" value="${esc(x.r.id)}"${!mpHasDays(x.r)&&!x.r.jobNo?' checked':''}><span><b class="mono">${esc(x.pn)} · ${esc(x.r.tag)}</b><small>${esc(x.why)}${nd(x.r)?` · มีรหัสในช่องวัน ${nd(x.r)} วัน`:''}${x.r.jobNo?` · JOB No. ${esc(x.r.jobNo)}`:''}</small></span></label>`).join('')}</div>
    <div class="confirm-act"><button type="button" class="btn" data-mpd="no">ปิด</button><button type="button" class="btn danger" data-mpd="yes">ลบแถวที่เลือก</button></div></form>`;
  d.onclick=async e=>{const b=e.target.closest('[data-mpd]');if(!b){if(e.target===d)d.close();return}
    if(b.dataset.mpd==='no'){d.close();return}
    const ids=[...d.querySelectorAll('.mpd-list input:checked')].map(x=>x.value);if(!ids.length){toast('ยังไม่ได้ติ๊กแถวที่จะลบ');return}
    d.close();if(await askConfirm(`ลบ ${ids.length} แถวออกจาก Master Plan?`,list.filter(x=>ids.includes(x.r.id)).slice(0,10).map(x=>`${x.pn} · ${x.r.tag}`).join('\n')+'\n\nลบแล้วกู้คืนไม่ได้',`ลบ ${ids.length} แถว`))mpDelMany(ids)};
  d.showModal();
}
document.addEventListener('click',e=>{if(e.target.closest('[data-mp-dupchk]'))mpDupCheck()});
/* "แก้ในตาราง": the sheet opens at that Request No. (flashed) */
function mpGoRow(pn){
  /* v4.82.0: the timeline opens at that Request No. (unfolded) with its side panel */
  S.mp.view='tl';S.mp.fold.delete(pn);try{localStorage.setItem('bu1wp.mpView2','tl')}catch(e){}render();let n=0;
  const t=setInterval(()=>{const el=document.querySelector(`#mpBody tr[data-mp-grp-row="${CSS.escape(pn)}"]`);
    if(el){clearInterval(t);el.scrollIntoView({block:'center',behavior:reduceMotion()?'auto':'smooth'});el.classList.add('mp-flash');setTimeout(()=>el.classList.remove('mp-flash'),2400);
      if(typeof mpSideOpen==='function'&&!window.matchMedia('(max-width:760px)').matches)mpSideOpen('g',pn)}
    else if(++n>20)clearInterval(t)},150);
}
document.addEventListener('click',e=>{
  const v=e.target.closest('[data-mp-view]');if(v){S.mp.view=v.dataset.mpView;try{localStorage.setItem('bu1wp.mpView2',S.mp.view)}catch(err){}S.anim='view';render();return}
  const g=e.target.closest('[data-mp-goto]');if(g){mpGoRow(g.dataset.mpGoto);return}
  if(e.target.closest('[data-mp-badgo]'))mpBadGo();
});
document.addEventListener('toggle',e=>{if(e.target.classList&&e.target.classList.contains('mpr-lgd'))S.mp.lgOpen=e.target.open},true);
/* rows of the month's Weekly plan instrument (task.insItems) that are not in the sheet yet; each keeps src = "<plan id>|<row id>" */
async function mpImportIns(){
  if(!mpCanEdit()||!S.mpRows)return;
  const days=mpDays();const from=ymd(days[0]),to=ymd(days[days.length-1]);
  const tasks=rangeTasks(from,to);if(!tasks){toast('กำลังโหลดแผนงานของเดือนนี้ ลองกดอีกครั้งในอีกสักครู่');return}
  const have=new Set(S.mpRows.map(r=>r.src).filter(Boolean));const add=[];
  tasks.filter(t=>!isLeave(t)&&isWorking(t)).sort(byTime).forEach(t=>insOf(t).forEach(x=>{const src=t.id+'|'+x.id;if(have.has(src))return;
    const k=x.cal||t.date;const n=insNum(x.actual)||insNum(x.plan);
    add.push({reqNo:insReq(t,x),lab:x.lab,cust:t.customer||'',plant:x.plant,tag:x.tag,type:x.type,range:x.range,remove:insDM(x.remove),cal:insDM(x.cal),install:insDM(x.install),
      bu:x.bu,rs:'',sale:t.sale||'',contact:contactName(contactOf(t)),booking:x.plan,remark:x.remark,days:k>=from&&k<=to&&n?{[parseD(k).getDate()]:'C'}:{},src})}));/* v4.84.1: the Cal day gets the code C (codes only); the count stays in Total Booking */
  if(!add.length){toast('ไม่มีรายการใหม่จาก Weekly plan instrument ในเดือนนี้');return}
  if(!await askConfirm(`ดึง ${add.length} รายการจาก Weekly plan instrument?`,add.slice(0,8).map(r=>[r.reqNo,r.cust,r.tag].filter(Boolean).join(' · ')).join('\n')+(add.length>8?`\nและอีก ${add.length-8} รายการ`:''),'ดึงรายการ'))return;
  let order=S.mpRows.reduce((a,r)=>Math.max(a,Number(r.order)||0),0);const now=new Date().toISOString();
  for(const r of add){const id=newId('mp');const row=Object.assign({month:mpMonth(),order:++order,kind:'ins'},Object.fromEntries(MPI_FIELDS.map(f=>[f,''])),r,{createdAt:now,createdBy:S.me||null});/* v4.83.0: an Instrument row of the one sheet */
    S.mpRows.push(Object.assign({id},row));await mpPut(id,row)}
  fillMp();toast(`ดึงแล้ว ${add.length} รายการ`);
}
/* every save redraws the table: it keeps its scroll place (per tab and month); a month opened fresh starts at today's column */
let mpSc={k:'',l:0,t:0};
const mpScKey=()=>(S.mp.kind||'all')+'|'+mpMonth();
function mpKeepScroll(body){
  const sc=body.querySelector('.mp-scroll.main');if(!sc)return;
  if(mpSc.k===mpScKey()&&!mpSc.auto){sc.scrollLeft=mpSc.l;sc.scrollTop=mpSc.t;return}
  /* Flow Meter: the pinned columns (#, Request No., Tag) cover the left edge: today goes three days right of them (Instrument opens at the left: its details matter more). Measured again once
     the web font has loaded (the columns get narrower), unless the person has scrolled meanwhile */
  const key=mpScKey();
  const toToday=()=>{const box=document.querySelector('#mpBody .mp-scroll.main');if(!box)return;const th=box.querySelector('thead tr.mp-th th.d.today');
    /* every header cell is sticky to the top; the pinned columns are the ones with a left offset */
    const pinned=[...box.querySelectorAll('thead tr.mp-th th')].map(x=>{const c=getComputedStyle(x);return c.position==='sticky'&&c.left!=='auto'?(parseFloat(c.left)||0)+x.offsetWidth:0}).reduce((a,b)=>Math.max(a,b),0);
    box.scrollLeft=0;box.scrollLeft=th?Math.max(0,th.getBoundingClientRect().left-box.getBoundingClientRect().left-pinned-3*th.offsetWidth):0;mpSc={k:key,l:box.scrollLeft,t:box.scrollTop,auto:true}};
  toToday();
  if(document.fonts&&document.fonts.status!=='loaded')document.fonts.ready.then(()=>{if(mpSc.auto&&mpSc.k===key&&mpScKey()===key)toToday()});
}
/* a scroll that is not the automatic one above is the person's: keep their place from then on */
document.addEventListener('scroll',e=>{const t=e.target;if(!(t.classList&&t.classList.contains('mp-scroll')&&t.classList.contains('main')))return;
  const auto=mpSc.auto&&mpSc.k===mpScKey()&&Math.abs(t.scrollLeft-mpSc.l)<2&&Math.abs(t.scrollTop-mpSc.t)<2;
  mpSc={k:mpScKey(),l:t.scrollLeft,t:t.scrollTop,auto}},true);

/* ---------- events ---------- */
document.addEventListener('click',e=>{
  const mo=e.target.closest('[data-mp-mon]');if(mo){mpShift(Number(mo.dataset.mpMon));return}
  const ad=e.target.closest('[data-mp-add]');if(ad){mpAdd(ad.dataset.mpAdd||null);return}
  const dl=e.target.closest('[data-mp-del]');if(dl){mpDel(dl.dataset.mpDel);return}
  if(e.target.closest('[data-mp-import]')){mpImportIns();return}
  if(e.target.closest('[data-mp-delbar]'))mpDelBar();
});
document.addEventListener('input',e=>{if(e.target.id==='mp-q'){S.mp.q=e.target.value;fillMp()}});
document.addEventListener('change',e=>{const t=e.target;
  if(t.matches&&t.matches('[data-mp-sel]')){if(t.checked)S.mpSel.add(t.dataset.mpSel);else S.mpSel.delete(t.dataset.mpSel);const tr=t.closest('tr');if(tr)tr.classList.toggle('sel',t.checked);
    const b=$('#mpBody');const all=b&&b.querySelector('[data-mp-selall]');if(all){const boxes=[...b.querySelectorAll('[data-mp-sel]')];const n=boxes.filter(x=>x.checked).length;all.checked=!!boxes.length&&n===boxes.length;all.indeterminate=n>0&&n<boxes.length;all.dataset.some=all.indeterminate?'1':''}mpSelSync();return}
  if(t.matches&&t.matches('[data-mp-selall]')){$('#mpBody').querySelectorAll('[data-mp-sel]').forEach(x=>{x.checked=t.checked;if(t.checked)S.mpSel.add(x.dataset.mpSel);else S.mpSel.delete(x.dataset.mpSel);const tr=x.closest('tr');if(tr)tr.classList.toggle('sel',t.checked)});t.indeterminate=false;t.dataset.some='';mpSelSync();return}
  if(t.id==='mp-month'){if(/^\d{4}-\d{2}$/.test(t.value)){S.mp.month=t.value;S.anim='view';render()}return}
  if(!t.matches||!t.matches('input[data-mp]'))return;
  if(!mpCanEdit()){toast('บัญชีนี้แก้ Master Plan ไม่ได้');return}
  const [id,f,n]=t.dataset.mp.split('|');const r=(S.mpRows||[]).find(x=>x.id===id);if(!r)return;
  const kind=mpKind(r);
  if(f==='d'){
    /* v4.84.1: work codes only (full names become the code); anything else is refused and the cell gets its saved value back */
    const p=mpCodeParse(t.value);if(p.bad.length){toast(mpBadMsg(p.bad));t.value=String((r.days||{})[n]||'');t.classList.add('mp-badin');setTimeout(()=>t.classList.remove('mp-badin'),1800);return}
    const v=p.v;t.value=v;const days=Object.assign({},r.days||{});if(v)days[n]=v;else delete days[n];
    const td=t.closest('td');if(td){td.classList.remove('w','c','os','sw','di','x','cnt','rs','bad');td.removeAttribute('title');const c=mpTlCls(v);if(c)td.classList.add(c)}
    if(JSON.stringify(days)!==JSON.stringify(r.days||{}))mpSave(id,{days});return}
  if(!MP_ALL_FIELDS.includes(f))return;let v=t.value.trim();
  let jbOpen=null;
  if(f==='jobNo'){v=v.toUpperCase();t.value=v;if(v&&!JB_JOBNO_RE.test(v))toast(`JOB No. "${v}" ควรเป็นรูปแบบ JB26-LAB3-0001`);
    /* เปิด JOB (v4.71.0): only the Planner / Lab, and before the meter's date only the Planner (jbJobNoGate, jobs.js) */
    if(typeof jbJobNoGate==='function'){const g=jbJobNoGate(r.reqNo,r.tag,kind,v,r.jobNo);if(g.err){toast(g.err);t.value=r.jobNo||'';return}jbOpen=g.open||null}}
  if(f==='reqNo'&&PLAN_RE.test(v.toUpperCase())){v=v.toUpperCase();t.value=v}/* pn-26-12001 → PN-26-12001 */
  if(v!==String(r[f]||'')){const tab=kind;mpSave(id,{[f]:v});
    /* JOB No. typed here: the request, the other months' rows and the plans of this PN take it (jobNoLink, js/features/mp-jobs.js, v4.69.0) */
    if(f==='jobNo'&&(!v||JB_JOBNO_RE.test(v))&&r.reqNo&&r.tag&&typeof jobNoLink==='function'){
      const it=(typeof jobNoFind==='function'&&v&&jobNoFind(v))||null;const mine=S.jobs.find(j=>j.state!=='cancelled'&&String(j.planNo||'').toUpperCase()===String(r.reqNo).toUpperCase());
      const own=mine&&(mine.items||[]).find(x=>mdKey(x.tag)===mdKey(r.tag)&&jbItemKind(x,mine)===kind);
      if(it&&(!own||it.item.id!==own.id))toast(`JOB No. ${v} ใช้กับเครื่อง ${it.item.tag||''} (${jbNo(it.job)}) แล้ว · ไม่ได้ส่งต่อ`);
      else jobNoLink({pn:r.reqNo,tag:r.tag,kind:tab,jobNo:v,skip:{mp:id},open:jbOpen}).then(l=>{if(l.length)toast(`JOB No. ${v||'(ว่าง)'} ส่งไปที่ ${l.join(' · ')} แล้ว`)})}
    /* PN No. first (user, 29 Nov 2026: "วาง PN No. เป็นตัวตั้งต้นในการดึงข้อมูล"): a typed Request No. pulls that request's meters in (js/features/mp-jobs.js) */
    if(f==='reqNo'&&v&&typeof mpPullJob==='function')mpPullJob(v,null,id)}/* both kinds of the request (v4.83.0) */
});
/* the head row's Cal อย่างเดียว / ไปหน้างาน: written on every meter of the group, then sent to the request (ความต้องการรับบริการ) */
document.addEventListener('change',e=>{const t=e.target;if(!t.matches||!t.matches('select[data-mp-svc]'))return;
  if(!mpCanEdit()){toast('บัญชีนี้แก้ Master Plan ไม่ได้');return}
  const pn=t.dataset.mpSvc;const v=MP_SVC[t.value]?t.value:'';
  const rows=(S.mpRows||[]).filter(r=>String(r.reqNo||'').trim().toUpperCase()===pn&&(r.svc||'')!==v);if(!rows.length)return;
  if(typeof MPJ!=='undefined')new Set(rows.map(mpKind)).forEach(k=>MPJ.svcDirty.add(k+'|'+pn));
  rows.forEach(r=>mpSave(r.id,{svc:v}));fillMp();toast(`${pn} · ${v?MP_SVC[v]:'ยังไม่เลือก'}`);
});
document.addEventListener('click',e=>{const b=e.target.closest('[data-mp-svcf]');if(!b)return;S.mp.svc=b.dataset.mpSvcf;fillMp()});
/* the head row's Request No.: every meter of the group moves to the new one (one save a row, like typing it in each) */
document.addEventListener('change',e=>{const t=e.target;if(!t.matches||!t.matches('input[data-mp-grp]'))return;
  if(!mpCanEdit()){toast('บัญชีนี้แก้ Master Plan ไม่ได้');return}
  const old=t.dataset.mpGrp;const v=t.value.trim();const rows=(S.mpRows||[]).filter(r=>String(r.reqNo||'').trim().toUpperCase()===old);
  if(!v){t.value=rows[0]?rows[0].reqNo:old;toast('Request No. ของกลุ่มต้องไม่ว่าง · ลบทีละเครื่องได้ที่ปุ่ม × ท้ายแถว');return}
  if(v.toUpperCase()===old&&rows.every(r=>r.reqNo===v))return;
  rows.forEach(r=>mpSave(r.id,{reqNo:v}));fillMp();toast(`ย้าย ${rows.length} เครื่องไป Request No. ${v} แล้ว`);
  if(typeof mpPullJob==='function')mpPullJob(v,null,null);/* both kinds (v4.83.0) */
});
/* Enter = the same column one row down (Shift+Enter: up), like the team's Excel sheet */
document.addEventListener('keydown',e=>{const t=e.target;
  if(e.key==='Enter'&&t.classList&&t.classList.contains('mp-row')&&t.dataset.edit){openTask(t.dataset.edit);return}
  if(e.key!=='Enter'||!t.matches||!t.matches('input[data-mp],#mpSide input[data-mp-grp]'))return;e.preventDefault();
  const tr=t.closest('tr');if(!tr){t.blur();return}/* the side panel (v4.82.0): Enter saves */
  const [,f,n]=t.dataset.mp.split('|');const step=x=>e.shiftKey?x.previousElementSibling:x.nextElementSibling;
  let next=step(tr);while(next&&next.classList.contains('mp-grp'))next=step(next);/* skip the Request No. head rows */
  /* the Request No. column holds the JOB No. inside a group: Enter moves along that column whichever it is */
  const sel=f==='d'?`[data-mp$="|d|${n}"]`:f==='reqNo'||f==='jobNo'?'[data-mp$="|reqNo"],[data-mp$="|jobNo"]':`[data-mp$="|${f}"]`;const g=next&&next.querySelector(sel);
  if(g){g.focus();g.select()}else t.blur();
});
