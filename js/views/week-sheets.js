'use strict';
/* Weekly Cal / Ins (user, 16 Oct 2026: "แยกแผนของหน้า weekly plan ของ master plan flow meter กับ master plan instrument แยกเป็นอีก 1 หน้า";
   chose both: this page + Master Plan as two pages). The two week sheets that sat under the Weekly Plan board — Weekly plan calibration
   (Flow Meter calItems) and Weekly plan instrument (insItems) — live here with their own tabs (S.ws.tab, first = the open สายงาน);
   the week is S.week, changed with #weekbar (same week as Weekly Plan). Every plan of the week is used (the board's filters are not).
   Weekly Plan keeps a link bar (wsLinkHtml) when the week has rows.

   v4.66.0 (user, 1 Dec 2026: "เมื่อเซลล์กรอก ใบคำร้อง และข้อมูลถูกส่งไปที่ master plan แล้วก็ไปที่ weekly cal / ins และ ในหน้า weekly cal / ins
   เพิ่ม filter ข้อมูล และเพิ่มข้อมูลการ location cal ด้วย แล้วก็การใส่ job no."; chose: Master Plan rows land in the week of their day cells
   (a code / count), else the request's date (FM = วันที่ลูกค้าต้องการ, INS = the meter's Cal date) · Location Cal = In-Lab / On-site / Mobile
   (default from the request's service type) + a place · JOB No. shown and editable, the same value in the request, Master Plan and here ·
   filters: text, customer, Sale, Lab, Location Cal, status, result, day).
   Rows = the plans' meters (src 'plan', as before) + Master Plan rows of the week's months (src 'mp', read with mpRangeRows) that no plan
   row of the week already holds (same PN + Tag). Plan rows save into calItems / insItems (fields jobNo / locCal / locText added);
   Master Plan rows save into their own mpfm / mpins row (FM rows gain lab / status / result, both gain locCal / locText / actual).
   A JOB No. typed here goes to the request's meter, the Master Plan row and the plan row (format JB_JOBNO_RE, not used by another meter). */
S.ws={tab:'',f:{q:'',cust:'',sale:'',lab:'',loc:'',st:'',res:'',day:'',k:''},view:''};
const WS_F0=()=>({q:'',cust:'',sale:'',lab:'',loc:'',st:'',res:'',day:'',k:''});
const wsTab=()=>S.ws.tab||(S.line==='ins'?'ins':'fm');
const WS_LOC=[['lab','In-Lab'],['onsite','On-site'],['mobile','Mobile']];
const wsLocTh=v=>(WS_LOC.find(x=>x[0]===v)||[])[1]||'';
/* a request with one service ticked gives the meter's Location Cal; several ticked = picked per meter (v4.67.1) */
const wsLocOfSvc=s=>{if(s==='cal')return 'lab';if(s==='site')return 'onsite';if(s==='both')return '';/* Cal + ไปหน้างาน = picked per meter */const l=typeof jbSvcList==='function'?jbSvcList(s):[s];
  return l.length!==1?'':l[0]==='inhouse'?'lab':l[0]};
const wsPn=v=>String(v||'').trim().toUpperCase();
const wsJob=(pn,jobId)=>{pn=wsPn(pn);return (pn&&S.jobs.find(j=>j.state!=='cancelled'&&wsPn(j.planNo)===pn))||(jobId&&typeof jbById==='function'?jbById(jobId):null)||null};
const wsItem=(j,tag,kind)=>j&&tag?(j.items||[]).find(it=>mdKey(it.tag)===mdKey(tag)&&jbItemKind(it,j)===kind)||null:null;
const wsWeek=()=>{const a=ymd(S.week);return [a,ymd(addDays(S.week,6))]};
const wsIn=k=>{const [a,b]=wsWeek();return !!k&&k>=a&&k<=b};
/* the day cells of a Master Plan row inside this week: [{k:'YYYY-MM-DD', v}] */
const wsCells=m=>Object.entries(m.days||{}).map(([n,v])=>({k:`${m.month}-${pad(Number(n))}`,v:String(v==null?'':v).trim()})).filter(c=>c.v&&wsIn(c.k)).sort((a,b)=>a.k.localeCompare(b.k));

/* ---------- the rows of the week ---------- */
function wsRows(tab){
  const out=[];const have=new Set();const [a,b]=wsWeek();
  const base=(t,x,pn,job,item)=>{const loc=x.locCal||wsLocOfSvc(job&&job.svcType)||'';
    return {pn,job,item,jobNo:(item&&item.jobNo)||x.jobNo||'',loc,locText:x.locText||(loc&&loc!=='lab'?(t.location||''):''),cust:t.customer||'',sale:t.sale||''}};
  if(tab==='fm')calWeekRows(S.tasks).forEach(r=>{const pn=wsPn(reqOf(r.t,r.x));const job=wsJob(pn,r.t.jobId);const item=wsItem(job,r.x.tag,'fm');
    have.add(pn+'|'+mdKey(r.x.tag));
    out.push(Object.assign(base(r.t,r.x,pn,job,item),{src:'plan',t:r.t,x:r.x,date:r.t.date,tag:r.x.tag,size:r.x.size,type:r.x.type,fluid:r.x.fluid,range:r.x.range,points:r.x.points,round:r.x.round,
      lab:r.x.lab,status:r.x.status||'add',result:r.x.result||'',detail:r.x.detail}))});
  else insWeekRows(S.tasks).forEach(r=>{const pn=wsPn(insReq(r.t,r.x));const job=wsJob(pn,r.t.jobId);const item=wsItem(job,r.x.tag,'ins');
    have.add(pn+'|'+mdKey(r.x.tag));
    out.push(Object.assign(base(r.t,r.x,pn,job,item),{src:'plan',t:r.t,x:r.x,date:r.t.date,tag:r.x.tag,plant:r.x.plant,type:r.x.type,range:r.x.range,remove:r.x.remove,cal:r.x.cal,install:r.x.install,bu:r.x.bu,
      lab:r.x.lab,plan:r.x.plan,actual:r.x.actual,remark:r.x.remark,contact:contactName(contactOf(r.t))}))});
  const mp=mpRangeAll(a,b);/* v4.83.0: one Master Plan — this tab's kind of row (an older Instrument row from mpins too) */
  (mp||[]).filter(m=>mpKind(m)===tab).forEach(m=>{const pn=wsPn(m.reqNo);if(!String(m.tag||'').trim()||have.has(pn+'|'+mdKey(m.tag)))return;
    const job=wsJob(pn);const item=wsItem(job,m.tag,tab);const cells=wsCells(m);
    const date=cells.length?cells[0].k:(tab==='ins'&&item&&/^\d{4}-\d{2}-\d{2}$/.test(item.cal||'')?item.cal:job&&job.wantFrom)||'';
    if(!wsIn(date))return;have.add(pn+'|'+mdKey(m.tag));
    const loc=m.locCal||(job?wsLocOfSvc(job.svcType):wsLocOfSvc(m.svc))||'';
    const r={src:'mp',m,pn,job,item,date,cells,jobNo:wsPn(m.jobNo)||(item&&item.jobNo)||'',loc,locText:m.locText||(loc&&loc!=='lab'?(tab==='ins'?(m.plant||(job&&job.location)||''):((job&&job.location)||'')):''),
      cust:m.cust||(job&&job.customer)||'',sale:m.sale||(job&&job.sale)||'',tag:m.tag,type:m.type||(item&&item.type)||'',range:m.range||(item&&item.range)||''};
    if(tab==='fm')Object.assign(r,{size:m.size||(item&&item.size)||'',fluid:'',points:(item&&item.points)||'',round:(item&&item.round)||'',lab:m.lab||(item&&item.lab)||'',status:m.status||'add',result:m.result||'',detail:m.remark||''});
    else Object.assign(r,{plant:m.plant||'',remove:m.remove||'',cal:m.cal||'',install:m.install||'',bu:m.bu||'',lab:m.lab||(item&&item.lab)||'',
      plan:m.booking||String(Object.values(m.days||{}).reduce((s,v)=>s+mpInsCal(v),0)||''),/* older counts + C / W codes (v4.83.0) */actual:m.actual||'',remark:m.remark||'',contact:m.contact||''});
    out.push(r)});
  out.sort((x,y)=>String(x.date).localeCompare(String(y.date))||(x.src===y.src?0:x.src==='plan'?-1:1));
  out.forEach((r,i)=>{r.no=i+1});
  return {rows:out,loading:!mp};
}
/* ---------- filters ---------- */
const wsDone=r=>/complete/i.test(r.remark||'');
function wsMatch(r,tab,skip){
  const f=S.ws.f;const q=norm(f.q);
  if(q&&!norm([r.pn,r.jobNo,r.tag,r.cust,r.sale,r.type,r.plant,r.locText,r.lab].join(' ')).includes(q))return false;
  if(skip!=='cust'&&f.cust&&r.cust!==f.cust)return false;
  if(skip!=='sale'&&f.sale&&r.sale!==f.sale)return false;
  if(skip!=='lab'&&f.lab&&(f.lab==='-'?!!r.lab:r.lab!==f.lab))return false;
  if(skip!=='loc'&&f.loc&&(f.loc==='-'?!!r.loc:r.loc!==f.loc))return false;
  if(skip!=='day'&&f.day&&r.date!==f.day)return false;
  if(skip!=='st'&&f.st&&(tab==='ins'?(f.st==='done')!==wsDone(r):calStId(r.status)!==f.st))return false;
  if(tab==='fm'&&skip!=='res'&&f.res&&(f.res==='none'?!!r.result:r.result!==f.res))return false;
  if(skip!=='k'&&f.k&&!wsK(r,f.k))return false;
  return true;
}
/* v4.73.0 counters (they filter, S.ws.f.k): FM ทั้งหมด · รอผล · PASS · FAIL · ยังไม่เปิด JOB · ยังไม่ระบุ Location; INS ยังไม่เสร็จ / Completed instead of the results */
const WS_K={fm:[['','ทั้งหมด'],['wait','รอผล'],['pass','PASS'],['fail','FAIL'],['nojob','ยังไม่เปิด JOB'],['noloc','ยังไม่ระบุ Location']],
  ins:[['','ทั้งหมด'],['open','ยังไม่เสร็จ'],['done','Completed'],['nojob','ยังไม่เปิด JOB'],['noloc','ยังไม่ระบุ Location']]};
const wsK=(r,k)=>k==='wait'?!r.result&&calStId(r.status)!=='cancelled':k==='pass'||k==='fail'?r.result===k:k==='done'?wsDone(r):k==='open'?!wsDone(r):k==='nojob'?!r.jobNo:k==='noloc'?!r.loc:true;
/* the counters (filter f.k), the day chips (f.day) and the dropdowns, each counted with the other filters applied */
function wsStatsHtml(all,tab){
  return WS_K[tab].map(([k,l])=>{const n=all.filter(r=>wsMatch(r,tab,'k')&&(!k||wsK(r,k))).length;
    const warn=(k==='fail'||k==='nojob'||k==='noloc')&&n;
    return `<button type="button" role="tab" class="jbl-st wsr-st s-${k||'all'}${warn&&k==='fail'?' alert':''}" data-ws-k="${k}" aria-selected="${S.ws.f.k===k}"><b>${n}</b><span>${l}</span></button>`}).join('');
}
function wsDaysHtml(all,tab){
  const [a]=wsWeek();const td=ymd(new Date());const n=k=>all.filter(r=>wsMatch(r,tab,'day')&&(!k||r.date===k)).length;
  const days=[...Array(7)].map((_,i)=>ymd(addDays(parseD(a),i)));
  return `<button type="button" class="wsr-dc all" data-ws-day="" aria-pressed="${!S.ws.f.day}"><b>ทั้งสัปดาห์</b><span>${n('')}</span></button>`
    +days.map(k=>{const d=parseD(k);const c=n(k);return `<button type="button" class="wsr-dc${k===td?' today':''}${isOffDay(d)?' off':''}${c?'':' none'}" data-ws-day="${k}" aria-pressed="${S.ws.f.day===k}" title="${esc(`${TH_DAY_FULL[d.getDay()]} ${fmtDay(k)}${holidayOf(k)?' · '+holidayOf(k):''}`)}"><b>${TH_DAY[d.getDay()]} ${d.getDate()}</b><span>${c}</span></button>`}).join('');
}
function wsFilterHtml(all,tab){
  const f=S.ws.f;
  const sel=(k,label,opts)=>{const n=v=>all.filter(r=>wsMatch(r,tab,k)&&opts.find(o=>o[0]===v)[2](r)).length;
    return `<label class="ws-f${f[k]?' on':''}"><span>${label}</span><select data-wsf="${k}"><option value="">ทั้งหมด</option>${opts.map(([v,l])=>`<option value="${esc(v)}"${f[k]===v?' selected':''}>${esc(l)} (${n(v)})</option>`).join('')}</select></label>`};
  const uniq=fn=>[...new Set(all.map(fn).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'th'));
  const on=Object.entries(f).some(([k,v])=>v&&!(tab==='ins'&&k==='res'));
  return `${sel('cust','ลูกค้า',uniq(r=>r.cust).map(v=>[v,v,r=>r.cust===v]))}
    ${sel('sale','Sale',uniq(r=>r.sale).map(v=>[v,v,r=>r.sale===v]))}
    ${sel('lab','Lab',uniq(r=>r.lab).map(v=>[v,tab==='fm'?'Lab '+v:v,r=>r.lab===v]).concat([['-','ยังไม่เลือก Lab',r=>!r.lab]]))}
    ${sel('loc','Location Cal',WS_LOC.map(([v,l])=>[v,l,r=>r.loc===v]).concat([['-','ยังไม่ระบุ',r=>!r.loc]]))}
    ${tab==='fm'?sel('st','สถานะ',CAL_STATUS.map(s=>[s.id,s.th,r=>calStId(r.status)===s.id])):''}
    ${on?'<button type="button" class="btn sm ghost" data-ws-clear>ล้างตัวกรอง</button>':''}`;
}
/* ---------- the table ---------- */
function wsTableHtml(rows,tab){
  const {ed,fm,sel,inp,src,pn,loc,jn,dt}=wsKit(tab);
  const head=fm?`<th class="c-date" colspan="2">DATE</th><th class="c-no">No.</th><th>ที่มา</th><th>Request No.</th><th>JOB No.</th><th>Customer</th><th>Tag/SN:</th><th>Size</th><th>Type</th><th>Process Fluid</th><th>Range for Customer</th><th>Point cal</th><th>Round</th><th>Sale</th><th class="y">Location Cal</th><th class="y">Lab</th><th class="y">Status</th><th class="y">Pass/Fail</th><th>Detail</th>`
    :`<th class="c-date" colspan="2">Date</th><th class="c-no">No.</th><th>ที่มา</th><th>Request No.</th><th>JOB No.</th><th class="y">LAB</th><th>Customer</th><th>Plant</th><th>TAG / SN.</th><th>Type</th><th>Range / Set Point</th><th>Remove</th><th>Cal</th><th>install</th><th>BU</th><th>SALE</th><th class="y">Location Cal</th><th>Plan</th><th class="y">Actual</th><th class="y">Remark</th>`;
  const body=wsTableBody(rows,{ed,fm,sel,inp,src,pn,loc,jn,dt});
  return `<div class="cal-scroll"><table class="cal-tbl week ws-tbl${fm?'':' ins'}${ed?' ed':''}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
/* the cells every view draws (table + cards, v4.73.0): selects / inputs keep data-wse = "plan|task|item|field" or "mp|ent|row|field" */
function wsKit(tab){
  const ed=S.canWrite;const fm=tab==='fm';
  const key=r=>r.src==='plan'?`plan|${r.t.id}|${r.x.id}`:`mp|${mpRowEnt(r.m)}|${r.m.id}`;
  const sel=(r,f,html,lbl)=>ed?`<select class="cal-sel" data-wse="${esc(key(r))}|${f}" aria-label="${lbl} ของ ${esc(r.tag||'แถว '+r.no)}">${html}</select>`:'';
  const inp=(r,f,v,lbl,ph,cls)=>ed?`<input class="ws-in${cls?' '+cls:''}" data-wse="${esc(key(r))}|${f}" value="${esc(v||'')}" maxlength="${f==='jobNo'?24:120}" placeholder="${esc(ph||'')}" aria-label="${lbl} ของ ${esc(r.tag||'แถว '+r.no)}" autocomplete="off">`:esc(v||'–');
  const src=r=>r.src==='plan'?`<button type="button" class="ws-src plan" data-edit="${esc(r.t.id)}" title="เปิดแผนงาน">แผนงาน</button>`
    :`<span class="ws-src mp" title="จาก Master Plan${r.cells.length?'':' · ยังไม่มีรหัสในช่องวัน ใช้วันที่จากใบรับคำร้อง'}">Master Plan${r.cells.length?`<small>${r.cells.map(c=>`${EN_DAY[parseD(c.k).getDay()]} ${esc(c.v)}`).join(' · ')}</small>`:'<small>วันที่ตามใบคำร้อง</small>'}</span>`;
  const pn=r=>r.job?`<button type="button" class="lnk mono" data-job-open="${esc(r.job.id)}" title="เปิดใบรับคำร้อง">${esc(r.pn)}</button>`:esc(r.pn||'–');
  const loc=r=>`${ed?sel(r,'locCal',calOpts(WS_LOC,r.loc,'—'),'Location Cal'):`<b>${esc(wsLocTh(r.loc)||'–')}</b>`}${r.loc&&r.loc!=='lab'||r.locText?inp(r,'locText',r.locText,'สถานที่ Cal','สถานที่ / Plant','ws-loc'):''}`;
  const jn=r=>`<span class="ws-jn">${inp(r,'jobNo',r.jobNo,'JOB No.','ยังไม่เปิด JOB','mono')}${ed&&!r.jobNo&&r.lab&&(typeof jbCanOpen!=='function'||jbCanOpen())?`<button type="button" class="btn sm" data-ws-jobno="${esc(key(r))}" data-lab="${esc(r.lab)}" title="เปิด JOB · ออกเลข JOB No. ถัดไปตาม Lab">เปิด JOB</button>`:''}</span>`;
  const dt=(r,k)=>r.src==='plan'&&ed?`<label class="iw-dt${r[k]?'':' empty'}" title="เลือกวันที่"><span>${esc(insDM(r[k])||'+ วันที่')}</span><input class="iw-in" type="date" data-vins="${esc(r.t.id)}|${esc(r.x.id)}|${k}" value="${esc(r[k]||'')}" aria-label="${k}"></label>`
    :esc((/^\d{4}-\d{2}-\d{2}$/.test(r[k]||'')?insDM(r[k]):r[k])||'–');
  return {ed,fm,key,sel,inp,src,pn,loc,jn,dt};
}
function wsTableBody(rows,{ed,fm,sel,inp,src,pn,loc,jn,dt}){
  return rows.map((r,k)=>{const d=parseD(r.date);const first=k===0||rows[k-1].date!==r.date;
    const date=`<td class="c-d${first?'':' rep'}"><span>${EN_DAY[d.getDay()]}</span></td><td class="c-d2${first?'':' rep'}" data-l="DATE"><span><i class="ph-only">${EN_DAY[d.getDay()]} </i>${esc(fmtShort(d))}</span></td>`;
    const lead=`${date}<td class="c-no num" data-l="No.">${r.no}</td><td data-l="ที่มา">${src(r)}</td><td class="mono" data-l="Request No.">${pn(r)}</td><td class="jn" data-l="JOB No.">${jn(r)}</td>`;
    if(fm)return `<tr class="ws-row ${r.src}${first&&k?' day-first':''}${r.status==='cancelled'?' cx':''}">${lead}
      <td data-l="Customer"><b>${esc(r.cust||'–')}</b></td><td class="mono tag" data-l="Tag/SN">${esc(r.tag||'–')}</td><td data-l="Size">${esc(r.size||'–')}</td><td data-l="Type">${esc(r.type||'–')}</td><td data-l="Process Fluid">${esc(r.fluid||'–')}</td>
      <td data-l="Range">${esc(r.range||'–')}</td><td data-l="Point cal">${esc(r.points||'–')}</td><td data-l="Round">${esc(r.round||'–')}</td><td data-l="Sale">${esc(r.sale||'–')}</td>
      <td class="y loc" data-l="Location Cal">${loc(r)}</td>
      <td class="y" data-l="Lab">${ed?sel(r,'lab',labOpts(r.lab),'Lab'):esc(r.lab||'–')}</td>
      <td class="y" data-l="Status">${ed?sel(r,'status',stOpts(r.status),'Status'):`<span class="cst" style="--c:${CAL_ST[calStId(r.status)].c}"><i></i>${esc(calStTh(r.status))}</span>`}</td>
      <td class="y" data-l="Pass/Fail">${ed?sel(r,'result',resOpts(r.result),'Pass/Fail'):`<span class="cres ${esc(r.result||'')}">${calResTh(r.result)}</span>`}</td>
      <td class="det" data-l="Detail">${esc(r.detail||'')}</td></tr>`;
    return `<tr class="ws-row ${r.src}${first&&k?' day-first':''}">${lead}
      <td class="y" data-l="LAB">${ed?sel(r,'lab',labOpts(r.lab),'LAB'):esc(r.lab||'–')}</td><td data-l="Customer"><b>${esc(r.cust||'–')}</b></td><td data-l="Plant">${esc(r.plant||'–')}</td>
      <td class="mono tag" data-l="TAG / SN.">${esc(r.tag||'–')}</td><td data-l="Type">${esc(r.type||'–')}</td><td data-l="Range">${esc(r.range||'–')}</td>
      <td data-l="Remove">${dt(r,'remove')}</td><td data-l="Cal">${dt(r,'cal')}</td><td data-l="install">${dt(r,'install')}</td><td class="c" data-l="BU">${esc(r.bu||'-')}</td><td data-l="SALE">${esc(r.sale||'–')}</td>
      <td class="y loc" data-l="Location Cal">${loc(r)}</td><td class="c num" data-l="Plan">${esc(r.plan||'–')}</td>
      <td class="y c num" data-l="Actual">${inp(r,'actual',r.actual,'Actual','0','num')}</td><td class="y rm${wsDone(r)?' ok':''}" data-l="Remark">${inp(r,'remark',r.remark,'Remark','เช่น Completed')}</td></tr>`}).join('');
}
/* ---------- page (v4.73.0 redesign, user 1 Dec 2026: "ปรับ design หน้า weekly cal / ins ใหม่หมดจด" — page 2 of 4, the language of the new
   ใบรับคำร้อง / Master Plan): one bar = Flow Meter | Instrument · the week ‹ › (the shared #weekbar is hidden here) · counters (f.k) ·
   day chips (f.day) · search + การ์ด / ตาราง (S.ws.view, kept in this browser; phones open on cards) · dropdowns; cards by day ---------- */
const WS_VIEWS=['card','sheet'];
function wsView(){if(WS_VIEWS.includes(S.ws.view))return S.ws.view;let v='';try{v=localStorage.getItem('bu1wp.wsView')||''}catch(e){}
  return WS_VIEWS.includes(v)?v:(window.innerWidth<=760?'card':'sheet')}
function wsBodyHtml(tab){
  const {rows:all,loading}=wsRows(tab);const rows=all.filter(r=>wsMatch(r,tab));
  const nMp=rows.filter(r=>r.src==='mp').length;
  let figs='';
  if(rows.length&&tab==='fm'){const s=calStats(rows.map(r=>({status:r.status,result:r.result})));
    figs=`<span class="mpr-fig"><b>${s.n}</b>เครื่อง</span><span class="mpr-fig ok"><b>${s.pass}</b>PASS</span><span class="mpr-fig${s.fail?' bad':''}"><b>${s.fail}</b>FAIL</span><span class="mpr-fig"><b>${s.pending}</b>รอผล</span>${s.problem?`<span class="mpr-fig bad"><b>${s.problem}</b>Problem</span>`:''}`}
  else if(rows.length){const pl=rows.reduce((a,r)=>a+(parseFloat(r.plan)||0),0),ac=rows.reduce((a,r)=>a+(parseFloat(r.actual)||0),0);
    figs=`<span class="mpr-fig"><b>${rows.length}</b>รายการ</span><span class="mpr-fig"><b>${pl}</b>Plan</span><span class="mpr-fig ok"><b>${ac}</b>Actual</span><span class="mpr-fig ok"><b>${rows.filter(wsDone).length}</b>Completed</span>`}
  const meta=`<div class="mpr-figs wsr-meta">${figs}<span class="mpr-fig q">${loading?'กำลังโหลด Master Plan… · ':''}แสดง <b>${rows.length}</b> จาก ${all.length}${nMp?` · จาก Master Plan ${nMp}`:''}</span></div>`;
  if(!rows.length)return `${meta}<div class="jbl-empty"><b>${all.length?'ไม่มีรายการที่ตรงกับตัวกรอง':'ยังไม่มีรายการในสัปดาห์นี้'}</b><span>${all.length?'ลองเปลี่ยนตัวเลข / วัน / ตัวกรองด้านบน':`เครื่องจากใบรับคำร้องเข้ามาเองผ่าน Master Plan (ตามช่องวัน หรือวันที่ในใบคำร้อง) หรือกรอกในแผนงาน${S.canWrite?` · <button type="button" class="lnk" data-action="add" data-line="${tab}">+ เพิ่มแผนงาน</button>`:''}`}</span></div>`;
  return meta+(wsView()==='card'?wsCardsHtml(rows,tab):`<section class="mp-card wsr-sheet">${wsTableHtml(rows,tab)}</section>`);
}
/* card view: the week's days, each with its meters as cards (the same cells as the table, so every edit saves the same way) */
function wsCardsHtml(rows,tab){
  const K=wsKit(tab);const {ed,fm,sel,inp,src,pn,loc,jn,dt}=K;const td=ymd(new Date());
  const days=[...new Set(rows.map(r=>r.date))].sort();
  const kv=(l,v,cls)=>`<div class="${cls||''}"><dt>${l}</dt><dd>${v}</dd></div>`;
  const card=r=>{const res=fm?(r.result||''):(wsDone(r)?'pass':'');const cx=fm&&calStId(r.status)==='cancelled';
    const sub=(fm?[r.size?String(r.size).replace(/"+$/,'')+'"':'',r.type,r.range,r.points?'Point '+r.points:'',r.round]:[r.type,r.plant?'Plant '+r.plant:'',r.range]).filter(Boolean).map(esc).join(' · ');
    return `<article class="wsr-card res-${res||'none'}${cx?' cx':''}" data-ws-row="${esc(r.src)}">
      <header><b class="mono wsr-tag">${esc(r.tag||'–')}</b>${src(r)}<span class="grow"></span><span class="wsr-pn">${pn(r)}</span></header>
      <div class="wsr-cust"><b>${esc(r.cust||'–')}</b>${sub?`<span>${sub}</span>`:''}${r.sale?`<small>Sale ${esc(r.sale)}</small>`:''}</div>
      <dl class="wsr-kv">
        ${kv('JOB No.',jn(r),'w2')}
        ${kv('Location Cal',loc(r),'w2 loc')}
        ${kv('Lab',ed?sel(r,'lab',labOpts(r.lab),'Lab'):esc(r.lab||'–'))}
        ${fm?kv('Status',ed?sel(r,'status',stOpts(r.status),'Status'):`<span class="cst" style="--c:${CAL_ST[calStId(r.status)].c}"><i></i>${esc(calStTh(r.status))}</span>`)
          +kv('Pass / Fail',ed?sel(r,'result',resOpts(r.result),'Pass/Fail'):`<span class="cres ${esc(r.result||'')}">${calResTh(r.result)}</span>`,'res')
          :kv('Remove',dt(r,'remove'))+kv('Cal',dt(r,'cal'))+kv('Install',dt(r,'install'))+kv('Plan / Actual',`<span class="wsr-pa"><b>${esc(r.plan||'–')}</b> / ${inp(r,'actual',r.actual,'Actual','0','num')}</span>`)
            +kv('Remark',inp(r,'remark',r.remark,'Remark','เช่น Completed'),'w2')}
      </dl>${fm&&r.detail?`<p class="wsr-det">${esc(r.detail)}</p>`:''}</article>`};
  return days.map(k=>{const d=parseD(k);const list=rows.filter(r=>r.date===k);const pass=fm?list.filter(r=>r.result==='pass').length:list.filter(wsDone).length;
    return `<section class="wsr-day${k===td?' today':''}"><h3><b>${TH_DAY_FULL[d.getDay()]} ${d.getDate()} ${TH_MON[d.getMonth()]}</b>${k===td?'<i>วันนี้</i>':''}<span>${list.length} ${fm?'เครื่อง':'รายการ'} · ${fm?'PASS':'Completed'} ${pass}</span>${holidayOf(k)?`<small>${esc(holidayOf(k))}</small>`:''}</h3>
      <div class="wsr-grid">${list.map(card).join('')}</div></section>`}).join('');
}
function renderWsheet(){
  if(notReady())return loading();
  const tab=wsTab();const all=wsRows(tab).rows;const view=wsView();
  const [a,b]=wsWeek();const isNow=a===ymd(mondayOf(new Date()));
  const tabs=`<div class="mpr-tabs" role="tablist" aria-label="ตารางรายสัปดาห์">${LINES.map(l=>`<button type="button" role="tab" class="mpr-tab${tab===l.id?' on':''}" data-ws-tab="${l.id}" aria-selected="${tab===l.id}" style="--lc:${l.color}" title="${l.id==='fm'?'Weekly plan calibration':'Weekly plan instrument'}">${l.icon}<span>${esc(l.name)}</span></button>`).join('')}</div>`;
  return `<div class="mpr wsr" style="--lc:${LINE[tab].color}">
    <section class="jbl-bar mpr-bar">
      <div class="mpr-top">${tabs}
        <div class="mpr-mon"><button type="button" class="icon-btn" data-action="prev" aria-label="สัปดาห์ก่อน">‹</button>
          <div class="mpr-mt"><b>${esc(fmtShort(parseD(a)))} – ${esc(fmtShort(parseD(b)))} ${be(parseD(b))}</b><span>${isNow?'สัปดาห์นี้':'<button type="button" class="lnk" data-action="thisweek">กลับสัปดาห์นี้</button>'}</span></div>
          <button type="button" class="icon-btn" data-action="next" aria-label="สัปดาห์ถัดไป">›</button>
          <label class="mp-pick" title="เลือกวันที่ (ไปสัปดาห์นั้น)"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg><input type="date" id="ws-jump" value="${esc(a)}" aria-label="เลือกวันที่"></label></div>
        <span class="grow"></span>
        <p class="wsr-src">เครื่องจาก <b>แผนงาน</b> + <b>Master Plan</b> (ใบรับคำร้อง)</p></div>
      <div class="jbl-stats" id="wsStats" role="tablist" aria-label="กรองตามผล / สถานะ">${wsStatsHtml(all,tab)}</div>
      <div class="wsr-days" id="wsDays" role="group" aria-label="กรองตามวัน">${wsDaysHtml(all,tab)}</div>
      <div class="jbl-tools">
        <label class="jbl-q"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg><input type="search" id="ws-q" value="${esc(S.ws.f.q)}" placeholder="ค้นหา PN · JOB No. · Tag · ลูกค้า · Sale · Plant" autocomplete="off" aria-label="ค้นหาเครื่องของสัปดาห์"></label>
        <div class="jbl-view" role="group" aria-label="มุมมอง"><button type="button" data-ws-view="card" aria-pressed="${view==='card'}">การ์ด</button><button type="button" data-ws-view="sheet" aria-pressed="${view==='sheet'}">ตาราง</button></div>
      </div>
      <div class="wsr-fs" id="wsFs" role="search">${wsFilterHtml(all,tab)}</div>
    </section>
    <div id="wsBody" class="wsr-body ${tab==='ins'?'ins':'fm'}">${wsBodyHtml(tab)}</div>
  </div>`;
}
/* typing in the search box: only the body, counters and day chips are drawn again (the box keeps its focus) */
const wsRedraw=()=>{const tab=wsTab();const b=$('#wsBody');if(!b)return;b.innerHTML=wsBodyHtml(tab);const all=wsRows(tab).rows;
  const s=$('#wsStats');if(s)s.innerHTML=wsStatsHtml(all,tab);const d=$('#wsDays');if(d)d.innerHTML=wsDaysHtml(all,tab)};

/* ---------- saving ---------- */
async function wsSave(el,val){
  const [src,id1,id2,f]=el.dataset.wse.split('|');const tab=wsTab();let v=String(val!=null?val:el.value).trim();if(!S.canWrite)return;
  if(f==='jobNo')return wsJobNo(el,v);
  el.disabled=true;const now=new Date().toISOString();
  try{
    if(src==='plan'){const t=(editing&&editing.id===id1)?editing:findTask(id1);if(!t)return;
      const k=tab==='fm'?'calItems':'insItems';const list=(tab==='fm'?calOf(t):insOf(t)).map(x=>x.id===id2?Object.assign({},x,{[f]:v}):x);
      await Store.update('tasks',id1,Object.assign({[k]:list},meta()))}
    else{await Store.update(id1,id2,{[f]:v,updatedAt:now,updatedBy:S.me||null});wsMpPatch(id2,{[f]:v});mpInvalidate()}
    toast(`บันทึก ${{locCal:'Location Cal',locText:'สถานที่ Cal',lab:'Lab',status:'Status',result:'Pass/Fail',actual:'Actual',remark:'Remark'}[f]||f} แล้ว`);
    if(f==='locCal')render();else wsRedraw()}
  catch(err){toast(errText(err));noteWriteError(err);render()}
  finally{el.disabled=false}
}
/* the cached Master Plan row changes at once (the next read confirms it) */
function wsMpPatch(id,patch){RC.forEach((e,k)=>{if(k.startsWith('mp|')&&Array.isArray(e.data))e.data.forEach(r=>{if(r.id===id)Object.assign(r,patch)})})}
/* JOB No.: one value for the request's meter, the Master Plan row and the plan row */
async function wsJobNo(el,v){
  const [src,id1,id2]=el.dataset.wse.split('|');const tab=wsTab();v=v.toUpperCase();el.value=v;
  const r=wsRows(tab).rows.find(x=>src==='plan'?x.src==='plan'&&x.t.id===id1&&x.x.id===id2:x.src==='mp'&&x.m.id===id2);if(!r)return;
  if(v&&!JB_JOBNO_RE.test(v)){toast('JOB No. ต้องเป็นรูปแบบ JB26-LAB3-0001');el.value=r.jobNo;return}
  if(v&&!mpjJobNoFree(v,r.item&&r.item.id)){toast(`JOB No. ${v} ใช้กับเครื่องอื่นแล้ว`);el.value=r.jobNo;return}
  /* เปิด JOB (v4.71.0): only the Planner / Lab, and before the meter's date only the Planner (jbJobNoGate, jobs.js) */
  const g=typeof jbJobNoGate==='function'?jbJobNoGate(r.pn,r.tag,tab,v,r.jobNo):{ok:true};if(g.err){toast(g.err);el.value=r.jobNo||'';return}
  el.disabled=true;const now=new Date().toISOString();const done=new Set();
  try{
    /* this row first, then every other place of the meter (request · Master Plan of every month · plans of the PN): jobNoLink (mp-jobs.js) */
    const ent=r.src==='mp'?mpRowEnt(r.m):'mpfm';
    if(r.src==='mp'){if(wsPn(r.m.jobNo)!==v){await Store.update(ent,r.m.id,{jobNo:v,updatedAt:now,updatedBy:S.me||null});wsMpPatch(r.m.id,{jobNo:v});mpInvalidate();done.add('Master Plan')}}
    else{const t=findTask(r.t.id);const k=tab==='fm'?'calItems':'insItems';
      const list=(tab==='fm'?calOf(t):insOf(t)).map(x=>x.id===r.x.id?Object.assign({},x,{jobNo:v}):x);
      await Store.update('tasks',r.t.id,Object.assign({[k]:list},meta()));done.add('แผนงาน')}
    if(r.pn&&typeof jobNoLink==='function')(await jobNoLink({pn:r.pn,tag:r.tag,kind:tab,jobNo:v,skip:r.src==='mp'?{mp:r.m.id}:{task:r.t.id},open:g.open||null})).forEach(x=>done.add(x));
    toast(v?`JOB No. ${v} · บันทึกที่ ${[...done].join(' · ')||'—'} แล้ว`:`ล้าง JOB No. แล้ว`);wsRedraw()}
  catch(err){toast(errText(err));noteWriteError(err);render()}
  finally{el.disabled=false}
}

/* under the Weekly Plan board: where the sheets went, with this week's counts */
function wsLinkHtml(){
  if(typeof isGA==='function'&&isGA())return '';/* GA has no Weekly Cal / Ins page */
  const cr=calWeekRows(S.tasks).length,ir=insWeekRows(S.tasks).length;if(!cr&&!ir)return '';
  const b=(tab,t,n,u)=>n?`<button type="button" class="ws-go" data-ws-go="${tab}"><b>${t}</b><span>${n} ${u}</span>›</button>`:'';
  return `<nav class="ws-link" aria-label="ตารางรายสัปดาห์"><span>ตารางสัปดาห์นี้</span>${b('fm','Weekly plan calibration',cr,'เครื่อง')}${b('ins','Weekly plan instrument',ir,'รายการ')}</nav>`;
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-ws-tab]');if(b){if(S.ws.tab!==b.dataset.wsTab){S.ws.tab=b.dataset.wsTab;Object.assign(S.ws.f,{st:'',res:'',k:''});S.anim='view';render()}return}
  const g=e.target.closest('[data-ws-go]');if(g){S.ws.tab=g.dataset.wsGo;goView('wsheet');window.scrollTo(0,0);return}
  if(e.target.closest('[data-ws-clear]')){S.ws.f=WS_F0();render();return}
  /* v4.73.0: counters · day chips · การ์ด / ตาราง */
  const k=e.target.closest('[data-ws-k]');if(k){S.ws.f.k=k.dataset.wsK;render();return}
  const dy=e.target.closest('[data-ws-day]');if(dy){S.ws.f.day=S.ws.f.day===dy.dataset.wsDay?'':dy.dataset.wsDay;render();return}
  const vw=e.target.closest('[data-ws-view]');if(vw){S.ws.view=vw.dataset.wsView;try{localStorage.setItem('bu1wp.wsView',S.ws.view)}catch(err){}S.anim='view';render();return}
  const jb=e.target.closest('[data-ws-jobno]');if(jb){const inp=jb.parentElement.querySelector('input[data-wse]');if(inp){wsSave(inp,jbNextJobNo(jb.dataset.lab))}return}
});
document.addEventListener('input',e=>{if(e.target.id==='ws-q'){S.ws.f.q=e.target.value;wsRedraw()}});
document.addEventListener('change',e=>{const t=e.target;
  if(t.dataset&&t.dataset.wsf){S.ws.f[t.dataset.wsf]=t.value;t.blur();render();return}
  if(t.id==='ws-jump'&&/^\d{4}-\d{2}-\d{2}$/.test(t.value)){const w=mondayOf(parseD(t.value));t.blur();if(+w!==+S.week){S.anim=w>S.week?'next':'prev';S.week=w;if(typeof subscribeWeek==='function')subscribeWeek();render()}return}
  if(t.matches&&t.matches('#view [data-wse]'))wsSave(t);
});
