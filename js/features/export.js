'use strict';
/* BU1 Weekly Plan · Excel and A3 print exports */
/* ---------- exports ---------- */
function loadXLSX(){
  if(window.XLSX)return Promise.resolve(window.XLSX);
  return new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';s.onload=()=>res(window.XLSX);s.onerror=()=>rej(new Error('load'));document.head.appendChild(s)});
}
const stTh=s=>(STATUS[s]||STATUS.planned).th;
const fileWeek=()=>`BU1-Weekly-Plan_${lineSel().length?lineSel().map(x=>LINE[x].short.replace(/\s+/g,'-')).join('+')+'_':''}${S.team?TEAM[S.team].short+'_':''}${weekName(S.week).replace(/\s+/g,'-')}`;
const lineTitle=()=>scopeName()?` · ${scopeName()}`:'';
async function saveFile(filename,data,msg){
  try{await downloads.save({filename,data});toast(msg||'ส่งไฟล์ให้ดาวน์โหลดแล้ว')}
  catch(e){const c=e&&e.code;if(c==='declined')return;toast(c==='rate_limited'?'มีหน้าต่างดาวน์โหลดเปิดอยู่ รอสักครู่แล้วลองใหม่':'ดาวน์โหลดไม่สำเร็จในมุมมองนี้')}
}
/* only = the plans picked in เลือกหลายแผน (js/features/plan-select.js, v4.81.0): the file holds those plans only */
const pickTitle=only=>only?` · เฉพาะแผนที่เลือก ${only.length} แผน`:'';
const pickFile=only=>only?`_เลือก-${only.length}-แผน`:'';
async function exportXlsx(btn,only){
  btn.disabled=true;const old=btn.textContent;btn.textContent='กำลังสร้างไฟล์…';
  try{
    const X=await loadXLSX();const wb=X.utils.book_new();const days=weekDays();const all=(only||shownTasks()).slice().sort(byTime);const tasks=all.filter(lineMatch);
    const title=[`BU1 Lab · Weekly Plan${lineTitle()}${pickTitle(only)} ${weekName(S.week)} (${fmtShort(S.week)} – ${fmtShort(addDays(S.week,6))} ${be(addDays(S.week,6))})`];
    const head=['วันที่','วัน','สายงาน','หัวข้องาน','Plan No.','Sale','Customer','Location','ช่วงเวลา','Time','Detail','Request','หมายเหตุ','Transport','Contact','Team Service','ทีม','สถานะ','สรุปงาน','คนเข้างานจริง','ถึงหน้างาน','เลิกงาน','ชั่วโมง','จัดชน'];
    /* ทีม of the plan's people: "Lab On-Site, Lab" when both */
    const planTeams=t=>TEAMS.filter(tm=>(t.staffIds||[]).some(id=>teamOf(S.staff.find(s=>s.id===id))===tm.id)).map(tm=>tm.name).join(', ');
    const conf=allConflicts();
    const ws1=X.utils.aoa_to_sheet([title,isoXlsxRow('plan'),head,...tasks.map(t=>[t.date,TH_DAY_FULL[parseD(t.date).getDay()],lineNames(t),typeLabel(t),t.planNo||'',t.sale||'',t.customer||'',t.location||'',pName(t),t.timeNote||'',detailOf(t),t.request||'',t.remark||'',transportText(t),contactOf(t),teamNames(t).join(', '),planTeams(t),statusText(t),sumNeeded(t)?t.doneSum||'(ยังไม่สรุป)':'',attWant(t)?(t.doneTeam||[]).map(staffName).concat(t.doneGuests||[]).join(', '):'',attWant(t)?t.doneIn||'':'',attWant(t)?t.doneOut||'':'',attWant(t)&&attHours(t)?attNum(attHours(t)):'',conf.has(t.id)?confLabel(conf.get(t.id)):''])]);
    ws1['!cols']=[11,10,20,18,14,16,24,24,10,22,44,30,30,14,32,32,16,12,44,32,10,10,8,26].map(w=>({wch:w}));
    X.utils.book_append_sheet(wb,ws1,'แผนงาน');
    /* per person: every line (one shared team), so "ว่าง" is true */
    const staff=visibleStaff(all.filter(isWorking));
    const grid=[title,isoXlsxRow('plan'),['พนักงาน','ทีม','ตำแหน่ง',...days.map(d=>`${TH_DAY_FULL[d.getDay()]} ${fmtShort(d)}`)]];
    for(const s of staff.sort((a,b)=>teamRank(a)-teamRank(b)||roleRank(a)-roleRank(b)||sortPeople(a,b)))grid.push([s.name,teamOf(s)?teamName(teamOf(s)):'',s.role||'',...days.map(d=>{const l=all.filter(t=>t.date===ymd(d)&&isWorking(t)&&(t.staffIds||[]).includes(s.id)).sort(byTime);return daySummary(l).text+(l.length?'\n'+l.map(t=>`${pName(t)} ${typeLabel(t)}${t.planNo?' '+t.planNo:''}${t.customer?' ('+t.customer+')':''}`).join('\n'):'')})]);
    const ws2=X.utils.aoa_to_sheet(grid);ws2['!cols']=[{wch:22},{wch:14},{wch:14},...days.map(()=>({wch:30}))];
    X.utils.book_append_sheet(wb,ws2,'สรุปรายคน');
    /* the team's "Weekly plan calibration" sheet, same columns (Flow Meter plans of the week) */
    const cr=S.line==='ins'?[]:calWeekRows(tasks);
    if(cr.length){const ws3=X.utils.aoa_to_sheet([['Weekly plan calibration'],isoXlsxRow('plan'),[`${fmtShort(S.week)} – ${fmtShort(addDays(S.week,6))} ${be(addDays(S.week,6))}`],CAL_HEAD,...cr.map(calRowCells)]);
      ws3['!cols']=[12,5,14,26,20,18,8,20,14,18,24,16,14,9,14,9,30].map(w=>({wch:w}));ws3['!merges']=[{s:{r:0,c:0},e:{r:0,c:CAL_HEAD.length-1}}];
      X.utils.book_append_sheet(wb,ws3,'Weekly plan calibration')}
    /* "Weekly plan instrument": the rows, then their certificates */
    const ir=S.line==='fm'?[]:insWeekRows(tasks);
    if(ir.length){const span=`${fmtShort(S.week)} – ${fmtShort(addDays(S.week,6))} ${be(addDays(S.week,6))}`;
      const ws4=X.utils.aoa_to_sheet([['Weekly plan instrument'],isoXlsxRow('plan'),[span],INS_HEAD,...ir.map(insRowCells)]);
      ws4['!cols']=[12,16,9,24,10,22,12,30,9,9,9,6,16,16,6,7,16].map(w=>({wch:w}));X.utils.book_append_sheet(wb,ws4,'Weekly plan instrument');
      const cr2=ir.flatMap(insCertCells);
      if(cr2.length){const ws5=X.utils.aoa_to_sheet([['Certificates · Weekly plan instrument'],isoXlsxRow('plan'),[span],INS_CERT_HEAD,...cr2]);ws5['!cols']=[20,6,18,16,18,30,24,10,14,24].map(w=>({wch:w}));X.utils.book_append_sheet(wb,ws5,'Certificates')}}
    const buf=X.write(wb,{type:'array',bookType:'xlsx'});
    await saveFile(fileWeek()+pickFile(only)+'.xlsx',buf);
  }catch(e){toast('สร้างไฟล์ Excel ไม่สำเร็จ ตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่')}
  finally{btn.disabled=false;btn.textContent=old}
}
/* the company logo on every print / PDF and in the app (user, 15 Oct 2026: "เอาโลโก้บริษัทใส่ในเอกสารเวลากดพิมพ์ และ pdf ทั้งหมด");
   an absolute URL, so print windows (about:blank), the PDF iframe and downloaded copies all load it */
const ORG_NAME='FLOWLAB & SERVICE CO., LTD.';
const ORG_LOGO_SRC='assets/flowlab-logo.png';
const orgLogoUrl=()=>{const v=typeof APP_VERSION!=='undefined'?'?v='+APP_VERSION:'';try{return new URL(ORG_LOGO_SRC,document.baseURI).href+v}catch(e){return ORG_LOGO_SRC+v}};
const orgLogo=h=>`<img src="${orgLogoUrl()}" alt="FLOWLAB &amp; SERVICE" style="height:${h||40}px;width:auto;display:block;flex:none">`;
/* "← กลับ" on every print page (user, 16 Oct 2026: "เวลากดพิมพ์ใน mobile แล้วออกไม่ได้"): a print window opened from a phone, above all
   from the app added to the home screen, has no tab bar to close it. The button closes the window it is (opened by the app), else
   goes back to the app's address (a downloaded copy, or a browser that refuses window.close). The bar stays on top while scrolling. */
function printBackHtml(){
  let app='';try{app=location.origin+location.pathname}catch(e){}
  return `<style>.bar{position:sticky;top:0;z-index:5;flex-wrap:wrap}@media print{.bar{display:none!important}}</style><button type="button" onclick="try{window.close()}catch(e){}setTimeout(function(){try{location.replace(${esc(JSON.stringify(app))})}catch(e){}},300)" style="font:inherit;font-weight:600;padding:6px 14px;border-radius:6px;border:1px solid #1462d0;background:#fff;color:#1462d0;cursor:pointer">← กลับ</button>`;
}
/* every print page = a sheet of its own paper on a grey desk (user, 29 Nov 2026: "ปรับทุกเอกสารในระบบ ให้เป็นหน้าจอเป็นแผ่น A4 กลางจอ … ตัวหนังสือ
   ใหญ่ขึ้น … ตาราง / กล่องเท่ากัน เส้นตรงกัน"; chose each document on its own paper — A4 portrait / A4 landscape / A3 landscape — and a new
   layout for every one). The page's content goes in <div class="sheet">: the paper's width with the @page margin as padding, so lines wrap
   on screen where they wrap on paper; small windows shrink it (--fit, set only in a top-level window — pdfExport's iframe resets .sheet);
   printing drops the desk; a document of several pages is one long sheet on screen. The pk-* classes are the shared print kit: head
   (.pk-hd = logo · title · number box), boxed sections with a title band (.pk-sec / .pk-sh / .pk-bd), label / value rows (table.pk-kv),
   equal signature boxes (.pk-sig) and the foot line (.pk-ft). FLS-F-018 (jobs.js) has the same desk written in its own page. */
const PAPER_MM={a4p:[210,297],a4l:[297,210],a3l:[420,297]};
/* the sheet on phones (user, 1 Dec 2026: "การแสดงเอกสาร ให้โชว์สัดส่วนที่สมส่วนใน mobile layout ด้วย"; chose the real paper + zoom buttons):
   mobile browsers must not enlarge parts of the text on their own (text-size-adjust, and the max-height trick that turns Chrome's
   font boosting off), the sheet opens fitted to the screen and a zoom bar (− · % · + · พอดีจอ · 100%) shows while the paper is wider
   than the window; pinch zoom still works; the button bar is tighter on phones. Top-level window only (pdfExport's iframe and print
   reset .sheet). px = the paper width in CSS px. Used by sheetHead and FLS-F-018 (jobs.js). */
function sheetZoom(px){
  return `<style>html{-webkit-text-size-adjust:100%;text-size-adjust:100%}.sheet,.sheet *{max-height:1000000px}
.pk-zm{position:fixed;right:10px;bottom:12px;z-index:20;display:flex;align-items:center;gap:4px;padding:5px;border-radius:999px;background:#0b1b33;box-shadow:0 4px 16px rgba(11,27,51,.35);font:600 13px/1 "IBM Plex Sans Thai",Tahoma,sans-serif}
.pk-zm[hidden]{display:none}.pk-zm button{font:inherit;min-width:36px;height:34px;padding:0 10px;border-radius:999px;border:0;background:#1f3456;color:#fff;cursor:pointer}.pk-zm button.on{background:#1462d0}
.pk-zm span{min-width:44px;text-align:center;color:#fff;font-family:"IBM Plex Mono",monospace;font-size:12px}
@media (max-width:640px){html body{padding:8px 8px 70px}html body>.bar{gap:6px;padding:6px 8px;margin-bottom:8px;font-size:11.5px}html body>.bar button{padding:5px 10px}}
@media print{.pk-zm{display:none!important}}</style>
<script>(function(){if(window.top!==window)return;var PX=${px},z=null,el=null;
function fit(){var w=document.documentElement.clientWidth-(innerWidth<=640?16:24);return w<PX?w/PX:1}
function ap(){var f=fit(),v=z==null?f:z;document.documentElement.style.setProperty('--fit',v.toFixed(3));
  if(el){el.hidden=f>=1&&z==null;el.querySelector('span').textContent=Math.round(v*100)+'%';el.querySelector('[data-z=fit]').className=z==null?'on':'';el.querySelector('[data-z="1"]').className=z===1?'on':''}}
function mk(){if(el||!document.body)return;el=document.createElement('div');el.className='pk-zm';el.setAttribute('role','toolbar');el.setAttribute('aria-label','ซูมเอกสาร');
  el.innerHTML='<button type="button" data-z="-" aria-label="ย่อ">−</button><span aria-live="polite"></span><button type="button" data-z="+" aria-label="ขยาย">+</button><button type="button" data-z="fit">พอดีจอ</button><button type="button" data-z="1">100%</button>';
  document.body.appendChild(el);el.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;var k=b.getAttribute('data-z'),c=z==null?fit():z;
    z=k==='fit'?null:k==='1'?1:Math.min(2,Math.max(.2,Math.round((c+(k==='+'?.15:-.15))*100)/100));ap()});ap()}
ap();addEventListener('resize',ap);if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mk);else mk()})()<\/script>`;
}
function sheetHead(paper,margin,accent){
  const [w,h]=PAPER_MM[paper]||PAPER_MM.a4p;const px=Math.round(w/25.4*96);const ac=accent||'#1462d0';
  return `<style>html{background:#d5dce6}html body{margin:0;padding:12px 12px 28px;max-width:none}html body>.bar{max-width:${w}mm;margin:0 auto 10px}
.sheet{width:${w}mm;min-height:${h}mm;margin:0 auto;background:#fff;padding:${margin}mm;box-shadow:0 3px 18px rgba(11,27,51,.22);zoom:var(--fit,1)}
.pk-hd{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:14px;align-items:center;padding-bottom:6px;border-bottom:2px solid #0b1b33;margin-bottom:8px}
.pk-lg{display:flex;align-items:center;gap:10px}.pk-lg img:not(.qr){max-height:50px}
.pk-tt small{display:block;font-size:.8em;font-weight:600;letter-spacing:.06em;color:${ac};text-transform:uppercase}.pk-tt h1{margin:1px 0 0;font-size:1.7em;line-height:1.22}.pk-tt p{margin:2px 0 0;color:#4a5b75}
.pk-box{border:1.5px solid #0b1b33;border-radius:3px;padding:4px 10px 6px;min-width:52mm}.pk-box>span{display:block;font-size:.78em;font-weight:700;color:#4a5b75;letter-spacing:.05em}
.pk-no{font:700 1.55em/1.3 "IBM Plex Mono",monospace;color:${ac};white-space:nowrap}.pk-box dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:1px 10px;margin:3px 0 0}.pk-box dt{font-weight:600;color:#4a5b75}.pk-box dd{margin:0}
.pk-sec{border:1px solid #0b1b33;margin-top:7px;break-inside:avoid}.pk-sec.split{break-inside:auto}.pk-sh{background:#e8eef7;border-bottom:1px solid #0b1b33;padding:3px 9px;font-weight:700;display:flex;justify-content:space-between;gap:10px;align-items:baseline;break-after:avoid}.pk-sh small{font-weight:400;color:#4a5b75}
.pk-bd{padding:5px 9px}
table.pk-kv{border-collapse:collapse;width:100%;margin:0}table.pk-kv th,table.pk-kv td{border:0;border-bottom:1px solid #c9d3e1;padding:4px 9px;text-align:left;vertical-align:top}table.pk-kv tr:last-child>*{border-bottom:0}
table.pk-kv th{background:#f5f8fc;font-weight:600;color:#34496b;width:19%}table.pk-kv td+th{border-left:1px solid #c9d3e1}table.pk-kv td{white-space:pre-line;overflow-wrap:anywhere}
.pk-sig{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:10px;margin-top:10px;break-inside:avoid}.pk-sig>div{border:1px solid #0b1b33;padding:5px 9px 6px;display:grid;grid-template-rows:auto 1fr auto;min-height:25mm;text-align:center}
.pk-sig b{font-size:.95em}.pk-sig i{align-self:end;border-bottom:1px solid #0b1b33;margin:0 8px}.pk-sig span{color:#4a5b75;font-size:.86em;margin-top:3px}
.pk-ft{display:flex;justify-content:space-between;gap:16px;margin-top:7px;padding-top:3px;border-top:1px solid #9fb0c8;color:#4a5b75;font-size:.86em}
@media print{html{background:#fff}html body{padding:0}.sheet{width:auto;min-height:0;padding:0;box-shadow:none;zoom:1}}</style>
${sheetZoom(px)}`;
}
/* the print kit's head: logo (+ QR) · small line + title (+ sub line) · number box (label, big number, dt / dd rows) */
const pkHead=(o)=>`<div class="pk-hd"><div class="pk-lg">${o.qr||''}${orgLogo(o.logo||46)}</div><div class="pk-tt">${o.org?`<small>${o.org}</small>`:''}<h1>${o.title}</h1>${o.sub?`<p>${o.sub}</p>`:''}</div>${o.box?`<div class="pk-box"><span>${o.box.label}</span>${o.box.no!=null?`<div class="pk-no">${o.box.no}</div>`:''}${o.box.rows&&o.box.rows.length?`<dl>${o.box.rows.map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`:''}</div>`:''}</div>`;
const pkSig=names=>`<div class="pk-sig">${names.map(n=>`<div><b>${n}</b><i></i><span>วันที่ ........ / ........ / ........</span></div>`).join('')}</div>`;
/* the app's own mark (the blue "BU1" square of the sidebar), drawn as SVG; prints used it until the company logo came (15 Oct 2026) */
const LOGO_MARK='<svg width="40" height="40" viewBox="0 0 48 48" role="img" aria-label="BU1"><defs><linearGradient id="rp-bu1" x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#7FE0FF"/><stop offset=".5" stop-color="#2F8BFF"/><stop offset="1" stop-color="#1D5BE0"/></linearGradient></defs><rect x="1" y="1" width="46" height="46" rx="13" fill="url(#rp-bu1)"/><rect x="1.5" y="1.5" width="45" height="45" rx="12.5" fill="none" stroke="#fff" stroke-opacity=".35"/><text x="24" y="29.6" text-anchor="middle" font-family="IBM Plex Sans Thai,Segoe UI,Arial,sans-serif" font-weight="700" font-size="16" letter-spacing=".3" fill="#fff">BU1</text></svg>';
/* Print / PDF: the Weekly Plan of the open week as the board shows it — rows = หัวข้องาน (or ลูกค้า, as on screen; ลา last),
   columns = days — on A3 landscape; page 2 = สรุปรายคนรายวัน with signature lines. Opens a print window at once
   (the page prints itself when its fonts are ready); if the browser blocks the window, the same page is downloaded instead. */
async function exportReport(only){
  if(only&&!Array.isArray(only))only=null;
  const days=weekDays();const all=only||shownTasks();const tasks=all.filter(lineMatch);const conf=allConflicts();const wn=weekName(S.week);const last=days[days.length-1];
  const staff=visibleStaff(all.filter(isWorking));const now=new Date();const today=ymd(now);/* page 2: every line (one shared team) */
  const groups=planGroups(tasks);
  const work=tasks.filter(t=>isWorking(t)&&!isLeave(t));const cnt=s=>work.filter(t=>(t.status||'planned')===s).length;
  const cardH=t=>{const ty=typeOf(t);const c=conf.get(t.id);const st=t.status||'planned';
    const det=detailOf(t).split('\n').map(x=>x.trim()).filter(Boolean).slice(0,3).join('\n');const tr=transportText(t);
    return `<div class="cd st-${esc(st)}" style="--c:${planColor(t)}">
      <div class="ct"><b class="pn">${!lineSel().length?linesOf(t).map(x=>`<span class="ln" style="background:${LINE_ANY[x].color}">${LINE_ANY[x].tag}</span>`).join(''):''}${esc(t.planNo||typeLabel(t))}</b><i class="dot" title="${esc(stTh(st))}"></i></div>
      <div class="cs"><span class="per">${esc(pName(t))}</span>${esc([t.planNo?typeLabel(t):'',t.timeNote].filter(Boolean).join(' · '))}</div>
      ${t.location?`<div class="cl">L : <b>${esc(t.location)}</b></div>`:''}${t.customer&&S.pf.by!=='cust'?`<div class="cc">${esc(t.customer)}</div>`:''}
      ${det?`<div class="cdet">${esc(det)}</div>`:''}${t.remark?`<div class="cnote">📌 ${esc(t.remark)}</div>`:''}${tr?`<div class="ctr">🚗 ${esc(tr)}</div>`:''}
      ${teamNames(t).length?`<div class="cpp">${teamNames(t).map(n=>`<span>${esc(n)}</span>`).join('')}</div>`:''}
      ${NEEDS_REASON.has(st)?`<div class="w">${esc(statusFlag(st))}${t.statusNote?': '+esc(t.statusNote):''}</div>`:''}${c?`<div class="w">⚠ ${esc(confLabel(c))}</div>`:''}</div>`};
  const head=days.map(d=>{const k=ymd(d);const n=dayJobs(tasks,k);/* without leave */const hol=holidayOf(k);
    return `<th class="${isOffDay(d)?'we':''}${k===today?' td':''}"><b>${EN_DAY[d.getDay()]}</b><span>${TH_DAY_FULL[d.getDay()]} ${fmtShort(d)}</span>${hol?`<em>${esc(hol)}</em>`:''}<small>${n} แผน</small></th>`}).join('');/* no "/20" by the date (user, 14 Oct 2026) */
  const body=groups.map(g=>`<tr><th class="gh" style="--c:${safeColor(g.color)}"><b>${esc(g.label)}</b><small>${g.tasks.length} แผน</small></th>${days.map(d=>{const k=ymd(d);
    return `<td class="${isOffDay(d)?'we':''}">${g.tasks.filter(t=>t.date===k).sort(byTime).map(cardH).join('')}</td>`}).join('')}</tr>`).join('')
    ||`<tr><td colspan="${days.length+1}" class="empty">ยังไม่มีแผนในสัปดาห์นี้</td></tr>`;
  const legend=`<span><i style="background:#8a979c"></i>วางแผน ${cnt('planned')}</span><span><i style="background:#0ca30c"></i>เสร็จ ${cnt('done')}</span><span><i style="background:#fab219"></i>เลื่อน ${cnt('postponed')}</span>${cnt('notdone')?`<span><i style="background:#d03b3b"></i>ไม่เสร็จ ${cnt('notdone')}</span>`:''}${conf.size?`<span class="alert">⚠ จัดชน ${tasks.filter(t=>conf.has(t.id)).length}</span>`:''}`;
  const html=`<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Weekly Plan${esc(lineTitle())} ${esc(wn)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500;600&display=swap">
<style>@page{size:A3 landscape;margin:7mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font:10.5px/1.4 "IBM Plex Sans Thai","Leelawadee UI",Tahoma,sans-serif;color:#0b1b33;margin:12px}
.bar{display:flex;gap:10px;align-items:center;margin-bottom:10px;padding:10px 12px;background:#eef3fa;border-radius:8px;font-size:13px}.bar button{font:inherit;font-weight:600;padding:6px 14px;border-radius:6px;border:0;background:#1462d0;color:#fff;cursor:pointer}
.hd{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:2px solid #1462d0;padding-bottom:5px;margin-bottom:6px}.hd h1{font-size:20px;margin:0;line-height:1.25}.hd p{margin:0;color:#34496b;font-size:11px}
.lg{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0 0 6px;color:#34496b;font-size:10.5px}.lg i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:4px;vertical-align:-1px}.lg .alert{color:#b42323;font-weight:600}
table.wp{border-collapse:collapse;width:100%;table-layout:fixed}
.wp col.g{width:24mm}.wp th,.wp td{border:1px solid #c6d3e4;vertical-align:top;padding:1.5mm}
.wp thead th{background:#0a2150;color:#fff;text-align:center;padding:1.5mm 1mm}.wp thead th b{display:block;font-size:13px;letter-spacing:.06em}.wp thead th span{display:block;font-size:10.5px;opacity:.9}
.wp thead th small{display:inline-block;margin-top:2px;padding:0 6px;border-radius:99px;background:rgba(255,255,255,.18);font-size:9px}.wp thead th em{display:block;font-style:normal;font-size:9px;color:#ffd6d6}
.wp thead th.we{background:#33476b}.wp thead th.td{background:#1462d0}.wp thead th.corner{text-align:left;font-size:9.5px;font-weight:500}
.wp td.we{background:#f7f4ee}.wp tr{break-inside:avoid;page-break-inside:avoid}
.gh{background:#f5f8fd;text-align:left;border-left:3px solid var(--c)!important}.gh b{display:block;font-size:12px;font-weight:600}.gh small{color:#62738f}
.cd{border:1px solid #b9c6d8;border-left:3px solid var(--c);border-radius:4px;padding:1.2mm 1.5mm;margin-bottom:1.5mm;background:#fff;break-inside:avoid;page-break-inside:avoid}
.cd.st-cancelled{opacity:.5}.cd.st-done{background:#f1faf1}
.ct{display:flex;justify-content:space-between;align-items:center;gap:4px}.pn{font:600 10.5px/1.3 "IBM Plex Mono","IBM Plex Sans Thai",monospace;overflow-wrap:anywhere}
.ln{display:inline-block;margin-right:3px;padding:0 3px;border-radius:3px;color:#fff;font-size:8px;font-weight:700;vertical-align:1px}
.dot{width:7px;height:7px;border-radius:50%;background:#8a979c;flex:none}.st-done .dot{background:#0ca30c}.st-postponed .dot{background:#fab219}.st-notdone .dot{background:#d03b3b}.st-cancelled .dot{background:#c6d3e4}
.cs{color:#34496b;font-size:10px}.per{display:inline-block;margin-right:4px;padding:0 4px;border-radius:3px;background:#e6f1fd;color:#1462d0;font-weight:600}
.cl{font-size:10px}.cc{font-weight:600;font-size:10.5px}.cdet{white-space:pre-line;font-size:10px;color:#34496b;overflow-wrap:anywhere}.ctr{font-size:10px;color:#6d46c8}.cnote{font-size:10px;color:#875800;background:#fff6dd;border-radius:3px;padding:0 3px;white-space:pre-line;overflow-wrap:anywhere}
.cpp{display:flex;flex-wrap:wrap;gap:2px;margin-top:1px}.cpp span{padding:0 4px;border-radius:3px;background:#eef3fa;font-size:10px}
.w{margin-top:1px;background:#fbeae9;color:#b42323;font-weight:600;padding:1px 3px;border-radius:3px;font-size:8.5px}
.cwt{font-size:18px;text-align:center;margin:0 0 2px}.cws{text-align:center;margin:0 0 6px;color:#34496b}
.cw{border-collapse:collapse;width:100%}.cw th,.cw td{border:1px solid #6b7f99;padding:3px 5px;font-size:10.5px;vertical-align:top;overflow-wrap:anywhere}
.cw th{background:#8fd0ef;font-weight:600;text-align:center}.cw th.y{background:#f5e50a}.cw td.c{text-align:center}.cw tr{break-inside:avoid}
.iw .ih th{background:#92d050;color:#1a3fa0;font-style:italic}.iw .ih th.y{background:#92d050}.iw td.y{background:#ffff00}
.iw .idt td{background:#ffff00;color:#1a3fa0;font-size:11px;padding:4px 6px}.iw .icw{background:#dce9f7;padding:3px 3px 3px 24px}
.ic th{background:#fff;color:#1a3fa0;text-align:left}.ic td{background:#fff}
.empty{text-align:center;padding:10mm;color:#62738f}.pb{break-before:page;page-break-before:always}
.sm{border-collapse:collapse;width:100%}.sm th,.sm td{border:1px solid #c6d9f1;padding:3px 5px;text-align:left;vertical-align:top;font-size:11px}.sm thead th{background:#e6f1fd}.fr{color:#006300;font-weight:600}.lv{color:#875800;font-weight:600}
.sig{display:flex;gap:40px;margin-top:30px}.sig div{flex:1;text-align:center}.sig span{display:block;border-top:1px solid #0b1b33;margin:30px 16px 4px}
@media print{.bar{display:none}body{margin:0}}${isoPageCss('plan')}</style>${sheetHead('a3l',7)}</head><body>
<div class="bar">${printBackHtml()}<button type="button" onclick="window.print()">พิมพ์ / บันทึกเป็น PDF</button><span>ตั้งค่า: กระดาษ A3 · แนวนอน (Landscape) · ติ๊ก Background graphics</span></div>
<div class="sheet">${pkHead({org:'BU1 Lab · Weekly Planning'+esc(lineTitle()+pickTitle(only)),title:esc(`${fmtShort(S.week)} – ${fmtShort(last)} ${be(last)}`),sub:esc(`${work.length} แผนงาน`),box:{label:'WEEKLY PLAN',no:esc(`W${isoWeek(S.week)}`),rows:[['สัปดาห์',esc(wn)],['พิมพ์เมื่อ',`${fmtShort(now)} ${be(now)} ${pad(now.getHours())}:${pad(now.getMinutes())} น.`]]}})}${isoHeadHtml('plan')}
<div class="lg">${legend}</div>
<table class="wp"><colgroup><col class="g">${days.map(()=>'<col>').join('')}</colgroup><thead><tr><th class="corner">${S.pf.by==='cust'?'ลูกค้า':'หัวข้องาน'} \\ วัน</th>${head}</tr></thead><tbody>${body}</tbody></table>
${(()=>{const cr=S.line==='ins'?[]:calWeekRows(tasks);if(!cr.length)return '';
  return `<h2 class="pb cwt">Weekly plan calibration</h2><p class="cws">${esc(`${fmtShort(S.week)} – ${fmtShort(last)} ${be(last)} · ${cr.length} เครื่อง`)}</p>
  <table class="cw"><thead><tr>${CAL_HEAD.map((h,i)=>`<th class="${CAL_YELLOW.includes(i)?'y':''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${cr.map(r=>`<tr>${calRowCells(r).map((v,i)=>`<td class="${CAL_YELLOW.includes(i)?'y':''}${i===1?' c':''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`})()}
${(()=>{const ir=S.line==='fm'?[]:insWeekRows(tasks);if(!ir.length)return '';let day='';const n=INS_HEAD.length-1;
  const hd=`<tr class="ih">${INS_HEAD.slice(1).map((h,i)=>`<th class="${INS_YELLOW_I.includes(i+1)?'y':''}">${esc(h)}</th>`).join('')}</tr>`;
  return `<h2 class="pb cwt">Weekly plan instrument</h2><p class="cws">${esc(`${fmtShort(S.week)} – ${fmtShort(last)} ${be(last)} · ${ir.length} รายการ`)}</p><table class="cw iw">${ir.map(r=>{let h='';
    if(r.t.date!==day){day=r.t.date;h+=`<tr class="idt"><td colspan="${n}"><b>${esc(insDayBar(day))}</b>&nbsp;&nbsp;&nbsp;วัน${TH_DAY_FULL[parseD(day).getDay()]}</td></tr>${hd}`}
    h+=`<tr>${insRowCells(r).slice(1).map((v,i)=>`<td class="${INS_YELLOW_I.includes(i+1)?'y c':''}">${esc(v)}</td>`).join('')}</tr>`;
    const cc=insCertCells(r);if(cc.length)h+=`<tr><td colspan="${n}" class="icw"><table class="cw ic"><tr>${INS_CERT_HEAD.slice(1).map(x=>`<th>${esc(x)}</th>`).join('')}</tr>${cc.map(c=>`<tr>${c.slice(1).map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</table></td></tr>`;
    return h}).join('')}</table>`})()}
<h2 class="pb" style="font-size:14px;margin:0 0 6px">สรุปรายคนรายวัน · ${esc(wn)}</h2>
<table class="sm"><thead><tr><th>พนักงาน</th>${days.map(d=>`<th>${TH_DAY_FULL[d.getDay()]} ${fmtShort(d)}</th>`).join('')}</tr></thead><tbody>${staff.map(s=>`<tr><th>${esc(s.name)}<br><span style="font-weight:400;color:#62738f">${esc(s.role||'')}</span></th>${days.map(d=>{const l=all.filter(t=>t.date===ymd(d)&&isWorking(t)&&(t.staffIds||[]).includes(s.id)).sort(byTime);const r2=daySummary(l);
  return `<td>${r2.free?'<span class="fr">ว่าง</span>':`${r2.jobs?`<b>${r2.jobs} งาน</b> แรก ${esc(r2.first)} · สุดท้าย ${esc(r2.last)}`:''}${r2.leave?` <span class="lv">ลา ${esc(r2.leave)}</span>`:''}<br>${l.filter(t=>!isLeave(t)).map(t=>esc(`${pName(t)} ${typeLabel(t)}${t.planNo?' '+t.planNo:''}`)).join('<br>')}`}</td>`}).join('')}</tr>`).join('')}</tbody></table>
${pkSig(['ผู้จัดทำ','หัวหน้า Lab / ผู้ตรวจสอบ'])}</div>
<script>/* opened from the app: print once the Thai font is ready (a downloaded copy just shows the button) */
if(window.opener)window.addEventListener('load',function(){(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){setTimeout(function(){window.print()},300)})});</script></body></html>`;
  let w=null;try{w=window.open('','_blank')}catch(e){}
  if(w&&w.document){w.document.open();w.document.write(html);w.document.close();return}
  await saveFile(fileWeek()+pickFile(only)+'_A3.html',html,'ดาวน์โหลดแล้ว เปิดไฟล์แล้วกด "พิมพ์ / บันทึกเป็น PDF" เลือก A3 แนวนอน');
}
