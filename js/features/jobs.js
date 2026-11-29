'use strict';
/* BU1 Weekly Plan · ใบรับคำร้องขอรับบริการสอบเทียบ (user, 15 Oct 2026 — ISO 9001 project, stage 1: "Sale ส่งคำร้อง → Planner รับงาน (ออก PN No.) → กระจายเป็น Weekly";
   chose: the booking is the one source the daily plans are made from · in-app notices only)
   collection "jobs" ↔ app_settings rows bu1wp_job:<id> = {jobNo JB-YY-MMNNN, state pending | accepted | cancelled,
     customer, location, contact, contactTel, sale, jobType, jobTypeOther, line, wantFrom, wantTo, period, teamNeed, qty, poNo,
     detail, note, urgent, bookedAt / bookedBy (set by the system), planNo, acceptedAt / acceptedBy, acceptNote,
     review {at, by, ch:[[field, from, to]]} + reviewedAt / reviewedBy (Sale changed it after the PN; the Planner confirms),
     cancelReason, cancelledAt / cancelledBy, createdAt/By, updatedAt/By, history (ISO 9001)}.
   Plans made from a booking carry task.jobId (↔ data.bu1wp.jobId) and its PN. Status of each step: Delay / On Process / Timely. */
S.jobs=[];S.jobsReady=false;S.jbF={tab:'open',q:'',mine:false,ins:false};
/* the team's request form FLS-F-018 "ใบรับคำร้องขอรับบริการสอบเทียบ" (user, 15 Oct 2026: "ข้อมูลให้อ้างอิงตามไฟล์ที่แนบไป") */
const JB_SVC=[['inhouse','In-house calibration','สอบเทียบในห้องปฏิบัติการ'],['onsite','On-site calibration','สอบเทียบนอกสถานที่'],['mobile','Mobile calibration','รถสอบเทียบเคลื่อนที่']];
const JB_REPORTS=['Calibration certificate','Loop test transmitter report','Before calibration result','Input to flow computer (support technical data)','Gas meter calibration certificate','Configuration (support technical data)','Pressure / Temperature calibration certificate'];
const JB_METHODS=['1 · ISO 4185:1980 (Weighing Method)','2 · API Chapter 4 Section 5 (Master meter Method)','3 · DKD-R6-1 (Pressure)','4 · Comparison technique (Temperature)'];
const JB_WITNESS=[['customer','Customer'],['excise','Excise'],['wm','W&M'],['customs','Customs'],['other','Other']];
const JB_MATERIALS=['Blind plate','Blind flange','Gasket'];
const JB_OUTPUTS=['4-20 mA','Pulse','Frequency','HART','Modbus','Profibus'];
const JB_BY={flowlab:'BY FLOWLAB',customer:'BY CUSTOMER'};
const jbItemText=it=>it&&it.kind==='ins'?[it.tag,'Instrument',it.type,it.plant?'Plant '+it.plant:'',it.range].filter(Boolean).join(' · ')
  :[it.tag,it.product,it.type,it.size?it.size+'"':'',it.cls?'Class '+it.cls:'',it.range].filter(Boolean).join(' · ');
const JB_LABEL={svcType:'ความต้องการรับบริการ',customer:'ลูกค้า',address:'ที่อยู่',location:'สถานที่',contact:'ผู้ติดต่อ',contactTel:'เบอร์ติดต่อ',email:'Email',reqEmail:'E-mail ผู้ขอ (หัวใบ)',certSame:'ใบ Cert ใช้ข้อมูลเดียวกับลูกค้า',certName:'ชื่อบริษัทในใบ Cert',certAddress:'ที่อยู่ในใบ Cert',
  sale:'Sale',jobType:'หัวข้องาน',jobTypeOther:'หัวข้องาน (อื่นๆ)',line:'สายงาน',items:'รายการเครื่อง (UUT)',reports:'Require report',reportOther:'Require report (อื่นๆ)',materialBy:'Material',materials:'Material ที่ใช้',
  adjust:'Left FLOWLAB adjust to meter',adjustPoints:'จุดที่ปรับ (As found)',highPressure:'High Pressure Flow meter',installBy:'Disconnect & Install',disconnectDate:'วันที่ถอด',installDate:'วันที่ติดตั้ง',
  transportBy:'Transportation',receiveDate:'วันที่รับเครื่อง',returnDate:'วันที่ส่งคืน',
  wantFrom:'วันที่ลูกค้าต้องการ',wantTo:'ถึงวันที่',period:'ช่วงเวลา',teamNeed:'จำนวนคนที่ใช้',qty:'จำนวนเครื่อง / จุด',poNo:'เลขที่ PO / ใบเสนอราคา',detail:'รายละเอียดงาน',note:'หมายเหตุถึง Planner',urgent:'งานด่วน'};
const JB_FIELDS=Object.keys(JB_LABEL);
const JB_SHARED=['customer','location','contact','contactTel','sale'];
const JB_ITEM_F=['tag','product','type','size','cls','output','range','points','acc','interval','method','accr','round','refer','lab','jobNo','kind','plant','remove','cal','install','bu','rs'];/* accr = ISO/IEC 17025 accredit yes | no (user, 27 Nov 2026); lab + jobNo = the lab's JOB No. (v4.56.0); kind + plant … rs = Instrument meters (v4.57.0) */
/* Instrument meters in a request (user, 27 Nov 2026: "ใบคำร้อง ให้มีข้อมูล ของ instrument ด้วย"; chose the kind per meter · Plant · Instrument
   types · Remove / Cal / Install dates · BU and รับ/ส่ง · planning puts them in Weekly plan instrument). kind 'fm' | 'ins'; a meter
   without one takes its request's line (older Instrument requests). The request's line = the kinds it holds ('fm', 'ins', 'fm,ins'). */
const JB_INS_TYPES=['PT','DPT','DP','TT','TE','PG','TG','LT','Level','PS','TS','Humidity','Thermometer'];
const JB_INS_RS=['ลูกค้าส่งเอง','เซลล์จองรถ','ทีมถอด','มีใบนำของเข้า'];/* the same list as Master Plan · INS รับ/ส่ง */
const jbItemKind=(it,j)=>it&&(it.kind==='ins'||it.kind==='fm')?it.kind:(j&&j.line==='ins'?'ins':'fm');
const jbLineOfItems=(items,fallback)=>{const k=[...new Set((items||[]).map(it=>jbItemKind(it,{line:fallback})))];return k.length?lineList(k.join(',')).join(','):(fallback||'fm')};
const jbLineName=j=>lineList(j&&j.line).filter(x=>LINE[x]).map(x=>LINE[x].name).join(' + ')||'Flow Meter';
/* JOB No. of a meter (user, 27 Nov 2026: "รายการเครื่องที่ส่งสอบเทียบ … JOB No. เป็น JB26-XXXX-XXXX"; chose the system issues it, editable ·
   the middle part = the lab picked for the meter · the last 4 digits run on through the year, every lab sharing one count):
   JB<YY>-<LAB1 | LAB3 | LAB3.1 … | INS7>-<NNNN>. Picking a lab issues the next number (or changes the lab part of the one there); the
   number continues from the highest of the year in every request, so typing the first one by hand (e.g. JB26-LAB3-1112) sets the start. */
const JB_JOBNO_RE=/^JB(\d{2})-([A-Z0-9.]+)-(\d{4,})$/;
const jbLabCode=l=>{l=String(l||'').trim();if(!l)return '';return /^ins/i.test(l)?'INS'+l.replace(/^ins\.?\s*/i,''):'LAB'+l};
function jbNextJobNo(lab){
  const yy=String(new Date().getFullYear()).slice(2);
  const all=S.jobs.flatMap(j=>(j.items||[]).map(it=>it.jobNo)).concat((typeof jbEdit!=='undefined'&&jbEdit?jbEdit.items:[]).map(it=>it.jobNo));
  const max=all.map(x=>{const m=JB_JOBNO_RE.exec(String(x||'').trim().toUpperCase());return m&&m[1]===yy?Number(m[3]):0}).reduce((a,b)=>Math.max(a,b),0);
  return `JB${yy}-${jbLabCode(lab)}-${String(max+1).padStart(4,'0')}`;
}
/* a JOB No. with its lab part changed to a new lab (the number stays) */
const jbJobNoLab=(no,lab)=>{const m=JB_JOBNO_RE.exec(String(no||'').trim().toUpperCase());return m?`JB${m[1]}-${jbLabCode(lab)}-${m[3]}`:no};/* copied to the plans made from it when the Planner accepts a change */
const JB_STATE={pending:{th:'รอ Planner รับงาน',c:'var(--warn)'},accepted:{th:'รับงานแล้ว',c:'var(--good)'},cancelled:{th:'ยกเลิก',c:'var(--muted)'}};
const jbKpi=()=>Object.assign({acceptDays:1,urgentDays:3},(S.cfg&&S.cfg.jobKpi)||{});
const isPlanner=()=>can('master');/* ผู้ดูแลระบบ / ผู้วางแผน */
const canBook=()=>can('edit');
const jbById=id=>S.jobs.find(j=>j.id===id)||null;
/* เลขที่คำร้อง = the PN No. (user, 27 Nov 2026: "แก้ไขตรงเลขที่คำร้อง ให้ใช้ PN NO. แทน"; chose only the Planner issues it): "รอ PN" until
   the Planner accepts. The JB-YY-MMNNN jobNo is still made and stored (search, QR, ISO history) but no longer shown as the number. */
const jbNo=j=>j&&j.planNo?j.planNo:'รอ PN';
/* Flow Meter only since 16 Oct 2026 (user: "ใบจองงาน ให้เน้นไปที่ flow meter เป็นหลัก"; chose Flow Meter only): new requests are line fm,
   no line choice; Instrument requests made before stay readable but are left out of the list, the tiles and the KPI unless asked for */
const jbIsIns=j=>!!j&&j.line==='ins';
/* every request is listed again since v4.55.0 (user, 27 Nov 2026: Master Plan · Instrument makes Instrument requests "แสดงในรายการ") */
const jbFmJobs=()=>S.jobs;
const jbNeedsReview=j=>!!j&&j.state==='accepted'&&!!j.review&&!j.reviewedAt;

/* ---------- time: working days are Mon–Sat without public holidays (isWorkDay, js/core/holidays.js) ---------- */
const day0=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
/* the end of the n-th working day after d: the deadline to answer a booking */
function addWorkDays(d,n){let x=day0(d),k=0;while(k<n){x=addDays(x,1);if(isWorkDay(x))k++}return new Date(x.getFullYear(),x.getMonth(),x.getDate(),23,59,59)}
/* working days from date a to date b (b later = positive) */
function workDaysBetween(a,b){const s=day0(a),e=day0(b);if(e<=s)return -Math.round((s-e)/864e5);let n=0;for(let x=addDays(s,1);x<=e;x=addDays(x,1))if(isWorkDay(x))n++;return n}
const jbWhen=iso=>{const d=iso instanceof Date?iso:new Date(iso);return isNaN(d)?'—':`${fmtShort(d)} ${be(d)} ${pad(d.getHours())}:${pad(d.getMinutes())} น.`};
const jbDur=ms=>{const m=Math.max(0,Math.round(ms/6e4));if(m<60)return `${m} นาที`;const h=Math.floor(m/60);if(h<24)return `${h} ชม.${m%60?` ${m%60} นาที`:''}`;const d=Math.floor(h/24);return `${d} วัน${h%24?` ${h%24} ชม.`:''}`};
const jbDue=j=>addWorkDays(new Date(j.bookedAt||j.createdAt||Date.now()),jbKpi().acceptDays);
/* lead time: working days from booking to the day the customer wants; short = กระชั้น */
/* a request made by Master Plan (src mp) is written after the work was planned: no lead time / short-notice flag */
const jbLead=j=>j.src!=='mp'&&j.wantFrom&&j.bookedAt?workDaysBetween(new Date(j.bookedAt),parseD(j.wantFrom)):null;
const jbShort=j=>{const l=jbLead(j);return l!=null&&l<jbKpi().urgentDays};
const jbUrgent=j=>!!j&&(!!j.urgent||jbShort(j));

/* ---------- Delay / On Process / Timely (user: "ทุกระบบต้องมี สถานะ Delay / On Process / Timely") ---------- */
const FLOW={delay:{th:'Delay',sub:'ล่าช้า'},process:{th:'On Process',sub:'กำลังดำเนินการ'},timely:{th:'Timely',sub:'ทันเวลา'}};
const flowChip=f=>f?`<span class="jb-flow ${f[0]}" title="${esc(FLOW[f[0]].sub+(f[1]?' · '+f[1]:''))}">${FLOW[f[0]].th}</span>`:'';
/* the Planner's answer to a booking */
function acceptFlow(j){
  if(!j||j.state==='cancelled')return null;const due=jbDue(j);
  if(j.state==='pending')return Date.now()>due?['delay',`เลยกำหนดตอบรับ (${jbWhen(due)})`]:['process',`ตอบรับภายใน ${jbWhen(due)}`];
  const at=new Date(j.acceptedAt||0);const took=jbDur(at-new Date(j.bookedAt));
  return at<=due?['timely',`ตอบรับใน ${took}`]:['delay',`ตอบรับช้า · ใช้เวลา ${took}`];
}
/* one plan on its day */
function planFlow(t){
  if(!t||noStatus(t)||t.status==='cancelled')return null;const today=ymd(new Date());
  if(t.status==='done'){const d=t.doneAt?ymd(new Date(t.doneAt)):'';return d&&d>t.date?['delay',`ยืนยันเสร็จช้า (${fmtDay(d)})`]:['timely','เสร็จตามแผน']}
  if(t.status==='notdone')return t.cont?['process',`ไม่เสร็จ · งานต่อเนื่อง${t.contNext?` ทำต่อ ${fmtDay(t.contNext)}`:''}`]:['delay','ไม่เสร็จ'];/* งานต่อเนื่อง (no NCR) is still going on */
  if(t.status==='postponed')return ['delay','เลื่อน'];
  return t.date<today?['delay','เลยวันแล้ว ยังไม่ปิดงาน']:['process',t.date===today?'ทำวันนี้':'รอวันทำงาน'];
}
/* the whole booking: answer → plans → work */
function jobFlow(j,plans){
  if(!j||j.state==='cancelled')return null;
  if(j.state==='pending')return acceptFlow(j);
  const ps=(plans||jbPlans(j)).filter(t=>t.status!=='cancelled');
  if(!ps.length)return j.wantFrom&&j.wantFrom<ymd(new Date())?['delay','ยังไม่ลงแผน · เลยวันที่ลูกค้าต้องการ']:['process','รับงานแล้ว · รอลงแผน'];
  const f=ps.map(planFlow).filter(Boolean);
  if(f.some(x=>x[0]==='delay'))return ['delay',f.find(x=>x[0]==='delay')[1]];
  if(f.length&&f.every(x=>x[0]==='timely'))return ['timely','ทุกแผนเสร็จตามแผน'];
  return ['process',`ลงแผนแล้ว ${ps.length} แผน`];
}

/* ---------- plans made from a booking ---------- */
function jbPlans(j){
  if(!j)return [];const m=new Map();
  S.tasks.concat([...known.values()],ALL.data||[]).forEach(t=>{if(t&&t.jobId===j.id)m.set(t.id,t)});
  return [...m.values()].sort(byTime);
}
/* read the plans of its PN from the database (any week), so the list is complete */
async function jbLoadPlans(j){
  if(!j||!j.planNo)return;
  try{(await Store.where('tasks','planNo','==',j.planNo)).forEach(t=>known.set(t.id,normTask(t)))}catch(e){}
}

/* ---------- numbers ---------- */
function nextJobNo(d){
  d=d||new Date();const pre=`JB-${String(d.getFullYear()).slice(-2)}-${pad(d.getMonth()+1)}`;
  const max=S.jobs.map(j=>String(j.jobNo||'')).filter(x=>x.startsWith(pre)).map(x=>Number(x.slice(pre.length))||0).reduce((a,b)=>Math.max(a,b),0);
  return pre+String(max+1).padStart(3,'0');
}
/* the next free PN-YY-MMNNN of a month (plans and bookings seen so far): a suggestion, the Planner may type another */
function nextPlanNo(date){
  const d=date?parseD(date):new Date();const pre=`PN-${String(d.getFullYear()).slice(-2)}-${pad(d.getMonth()+1)}`;
  const nos=S.tasks.concat([...known.values()],ALL.data||[]).map(t=>t&&t.planNo).concat(S.jobs.map(j=>j.planNo));
  const max=nos.map(x=>String(x||'')).filter(x=>x.startsWith(pre)).map(x=>Number(x.slice(pre.length))||0).reduce((a,b)=>Math.max(a,b),0);
  return pre+String(max+1).padStart(3,'0');
}

/* ---------- page ---------- */
const JB_TABS=[['open','ต้องดำเนินการ'],['pending','รอรับงาน'],['review','รอ review'],['noplan','รอลงแผน'],['planned','ลงแผนแล้ว'],['cancelled','ยกเลิก'],['all','ทั้งหมด']];
function jbTabOf(j){if(j.state==='cancelled')return 'cancelled';if(j.state==='pending')return 'pending';if(jbNeedsReview(j))return 'review';return jbPlans(j).length?'planned':'noplan'}
function jbMatch(j,tab){const t=jbTabOf(j);return tab==='all'||(tab==='open'?t==='pending'||t==='review'||t==='noplan':t===tab)}
function jbFiltered(){
  const q=norm(S.jbF.q);const me=String(S.me||'').toLowerCase();
  return S.jobs.filter(j=>jbMatch(j,S.jbF.tab)&&(!S.jbF.mine||String(j.bookedBy||'').toLowerCase()===me)
      &&(!q||norm([j.jobNo,j.planNo,j.customer,j.location,j.sale,j.detail,j.poNo,jbTypeName(j),(j.items||[]).map(it=>[it.tag,it.jobNo].join(' ')).join(' ')].join(' ')).includes(q)))
    .sort((a,b)=>String(b.bookedAt||'').localeCompare(String(a.bookedAt||'')));
}
const jbTypeName=j=>j.jobType==='other'?(j.jobTypeOther||'อื่นๆ'):((jobTypes().find(t=>t.id===j.jobType)||{}).name||j.jobType||'—');
const jbWant=j=>j.wantFrom?(j.wantTo&&j.wantTo>j.wantFrom?`${fmtDay(j.wantFrom)} – ${fmtDay(j.wantTo)}`:fmtDay(j.wantFrom)):'—';
const jbStatePill=j=>{const s=JB_STATE[j.state]||JB_STATE.pending;return `<span class="ncr-st" style="--c:${s.c}">${esc(s.th)}</span>`};
function jbRow(j){
  const lead=jbLead(j);const ps=jbPlans(j);
  return `<tr data-job-open="${esc(j.id)}"><td>${j.planNo?`<b class="mono">${esc(j.planNo)}</b>`:'<b class="jb-nopn">รอ PN</b>'}<span class="sub">รับ ${esc(jbWhen(j.bookedAt))}${ps.length?` · ${ps.length} แผน`:''}</span>${lineList(j.line).includes('ins')||j.src==='mp'?`<span class="sub jb-src">${[lineList(j.line).includes('ins')?jbLineName(j):'',j.src==='mp'?'จาก Master Plan':''].filter(Boolean).join(' · ')}</span>`:''}</td>
    <td>${esc(j.customer||'—')}${j.location?`<span class="sub">${esc(j.location)}</span>`:''}</td>
    <td>${esc(jbTypeName(j))}${j.detail?`<span class="sub jb-clamp">${esc(j.detail)}</span>`:''}</td>
    <td class="num">${esc(jbWant(j))}${lead!=null?`<span class="sub${jbShort(j)?' bad':''}">${lead<0?'ส่งหลังวันงาน':`ล่วงหน้า ${lead} วันทำงาน`}</span>`:''}${jbUrgent(j)?'<span class="jb-urgent">ด่วน</span>':''}</td>
    <td>${esc(j.sale||'—')}</td>
    <td>${jbStatePill(j)}${jbNeedsReview(j)?'<span class="jb-rev">รอ review</span>':''}${flowChip(jobFlow(j,ps))}</td></tr>`;
}
function fillJobs(){
  const tb=$('#jbRows');if(!tb)return;const list=jbFiltered();
  tb.innerHTML=list.map(jbRow).join('')||`<tr><td colspan="6" class="hint">${S.jobs.length?'ไม่พบใบรับคำร้องที่ตรงกับตัวกรอง':'ยังไม่มีใบรับคำร้อง · Sale กด "+ ใบรับคำร้องใหม่" เพื่อส่งงานให้ Planner'}</td></tr>`;
  const c=$('#jbCount');if(c)c.textContent=`${list.length} ใบ`;
}
/* KPI of the bookings made in the last 90 days: answer time, answered in time, short-notice share — per Sale too */
function jbKpiRows(){
  /* requests made by Master Plan (src mp) are accepted the moment they are made: left out of the answer-time KPI */
  const from=Date.now()-90*864e5;const list=jbFmJobs().filter(j=>j.state!=='cancelled'&&j.src!=='mp'&&new Date(j.bookedAt||0).getTime()>=from);
  const one=l=>{const acc=l.filter(j=>j.acceptedAt);const ms=acc.map(j=>new Date(j.acceptedAt)-new Date(j.bookedAt));
    const ok=acc.filter(j=>new Date(j.acceptedAt)<=jbDue(j)).length;
    return {n:l.length,acc:acc.length,avg:ms.length?ms.reduce((a,b)=>a+b,0)/ms.length:null,ok,pct:acc.length?Math.round(ok/acc.length*100):null,short:l.filter(jbShort).length,urg:l.filter(jbUrgent).length}};
  const sales=[...new Set(list.map(j=>j.sale||'(ไม่ระบุ)'))].sort((a,b)=>a.localeCompare(b,'th'));
  return {all:one(list),sales:sales.map(s=>Object.assign({name:s},one(list.filter(j=>(j.sale||'(ไม่ระบุ)')===s))))};
}
function renderJobs(){
  if(notReady()||(S.mode==='live'&&!S.jobsReady))return loading();
  allTasks();/* every plan, so a booking knows its plans in any week */
  const FM=jbFmJobs();
  const cnt=t=>FM.filter(j=>jbTabOf(j)===t).length;const late=FM.filter(j=>j.state==='pending'&&(acceptFlow(j)||[])[0]==='delay').length;
  const K=jbKpiRows();const k=jbKpi();
  const tile=(id,lbl,n,cls,note)=>`<button type="button" class="tile ncr-tile${cls?' '+cls:''}" data-jb-tab="${id}" aria-pressed="${S.jbF.tab===id}"><span class="lbl">${lbl}</span><span class="val">${n}<small>ใบ</small></span>${note?`<span class="note">${note}</span>`:''}</button>`;
  const pct=v=>v==null?'—':v+'%';
  return `<div class="sum">
    <div class="tiles">${tile('pending','รอ Planner รับงาน',cnt('pending'),late?'alert':cnt('pending')?'warnt':'',late?`Delay ${late} ใบ`:'')}${tile('review','Sale แก้ไข · รอ review',cnt('review'),cnt('review')?'alert':'')}${tile('noplan','รับแล้ว · รอลงแผน',cnt('noplan'),cnt('noplan')?'warnt':'')}${tile('planned','ลงแผนแล้ว',cnt('planned'))}${tile('all','ทั้งหมด',FM.length)}</div>
    <section class="panel span-12"><header><h2>ใบรับคำร้องขอรับบริการสอบเทียบ <span class="md-count" id="jbCount"></span></h2><p>Sale ส่งคำร้อง (FLS-F-018) → Planner รับงาน (ออก PN) → ลงแผนรายวันจากใบรับคำร้องเดียวกัน · รายการเครื่องเข้า Weekly plan calibration ให้เอง · กรอก Request No. ใน Master Plan (Flow Meter / Instrument) ระบบสร้าง / เติมใบรับคำร้องให้ (ป้าย "จาก Master Plan") · กดแถวเพื่อเปิด</p></header>
      <div class="jb-tabs" role="tablist" aria-label="สถานะใบรับคำร้อง">${JB_TABS.map(([id,l])=>`<button type="button" role="tab" data-jb-tab="${id}" aria-selected="${S.jbF.tab===id}">${l}</button>`).join('')}</div>
      <div class="ncr-tools"><input type="search" id="jb-q" placeholder="ค้นหาเลขที่คำร้อง (PN) ลูกค้า สถานที่ Sale Tag" value="${esc(S.jbF.q)}" autocomplete="off" aria-label="ค้นหาใบรับคำร้อง">
        <label class="jb-mine"><input type="checkbox" id="jb-mine"${S.jbF.mine?' checked':''}> เฉพาะที่ฉันส่ง</label>${canBook()?'<button type="button" class="btn primary" data-job-new>+ ใบรับคำร้องใหม่</button>':''}</div>
      <div class="scroll-x plain"><table class="mini ftab jb-tab"><thead><tr><th>เลขที่คำร้อง (PN No.)</th><th>ลูกค้า</th><th>งาน</th><th>วันที่ต้องการ</th><th>Sale</th><th>สถานะ</th></tr></thead><tbody id="jbRows"></tbody></table></div></section>
    <section class="panel span-12"><header><h2>KPI การรับงาน · 90 วันล่าสุด</h2><p>เป้าหมาย: Planner ตอบรับภายใน ${k.acceptDays} วันทำงานหลังส่งคำร้อง · งานกระชั้น = ส่งล่วงหน้าน้อยกว่า ${k.urgentDays} วันทำงาน (ตั้งค่าที่ ข้อมูลหลัก › KPI ใบรับคำร้องขอรับบริการสอบเทียบ)</p></header>
      <div class="scroll-x plain"><table class="mini jb-kpi"><thead><tr><th>Sale</th><th>ใบรับคำร้อง</th><th>ตอบรับแล้ว</th><th>ตอบรับเฉลี่ย</th><th>ทันเวลา (Timely)</th><th>คำร้องกระชั้น</th><th>ด่วนทั้งหมด</th></tr></thead><tbody>
        ${K.sales.map(s=>`<tr><td>${esc(s.name)}</td><td class="num">${s.n}</td><td class="num">${s.acc}</td><td class="num">${s.avg==null?'—':jbDur(s.avg)}</td><td class="num">${pct(s.pct)}</td><td class="num">${s.short}</td><td class="num">${s.urg}</td></tr>`).join('')||'<tr><td colspan="7" class="hint">ยังไม่มีใบรับคำร้องใน 90 วันล่าสุด</td></tr>'}
        ${K.sales.length?`<tr class="tot"><td>รวม</td><td class="num">${K.all.n}</td><td class="num">${K.all.acc}</td><td class="num">${K.all.avg==null?'—':jbDur(K.all.avg)}</td><td class="num">${pct(K.all.pct)}</td><td class="num">${K.all.short}${K.all.n?` <small>(${Math.round(K.all.short/K.all.n*100)}%)</small>`:''}</td><td class="num">${K.all.urg}</td></tr>`:''}</tbody></table></div>
      <p class="hint jb-hint">ถ้างานกระชั้นมีสัดส่วนสูงต่อเนื่อง ใช้ตัวเลขนี้ประกอบการตัดสินใจ เช่น ควรมีคนสำรองรองานด่วนหรือไม่</p></section>
  </div>`;
}

/* ---------- the booking (dialog #jbDlg) ---------- */
let jbEdit=null;
function jbSaleOptions(cur){
  const sl=sales().map(s=>s.name);DEFAULT_SALES.forEach(n=>{if(!sl.some(x=>norm(x)===norm(n)))sl.push(n)});if(cur&&!sl.some(n=>norm(n)===norm(cur)))sl.push(cur);
  return `<option value="">— เลือก Sale —</option>`+sl.map(n=>`<option value="${esc(n)}"${norm(n)===norm(cur||'')?' selected':''}>${esc(n)}</option>`).join('');
}
/* Flow Meter job types first, then the ones used by both lines; Instrument-only types are not offered (a saved one stays selectable) */
function jbTypeOptions(cur){const fmFirst=(a,b)=>(a.line==='fm'?0:1)-(b.line==='fm'?0:1);/* Flow Meter and Instrument types both (v4.57.0), Flow Meter first */
  return `<option value="">— เลือกหัวข้องาน —</option>`+activeTypes().filter(t=>!isLeaveId(t.id)).sort(fmFirst).concat(cur&&!activeTypes().some(t=>t.id===cur)&&jobTypes().find(t=>t.id===cur)?[jobTypes().find(t=>t.id===cur)]:[]).map(t=>`<option value="${esc(t.id)}"${t.id===cur?' selected':''}>${esc(t.name)}</option>`).join('')}
function openJob(id){
  const j=id?jbById(id):null;if(id&&!j)return;qrReady();/* QR on the print head (js/features/qr.js) */
  const ed=j?j.state!=='cancelled'&&canBook():canBook();const dis=ed?'':' disabled';
  const v=Object.assign({svcType:'inhouse',period:'full',sale:'',line:'fm',certSame:true,materialBy:'',installBy:'',transportBy:'',adjust:''},j||{});
  /* line: Flow Meter for every new request; an older one keeps what it had (Instrument requests stay Instrument) */
  jbEdit={id:j?j.id:null,line:j?(j.line||''):'fm',items:(Array.isArray(v.items)&&v.items.length?v.items:[{product:'Flowmeter'}]).map(x=>Object.assign({id:x.id||newId('u'),witness:[]},x,{kind:jbItemKind(x,v)})),ed};
  const f=(k,label,html,cls)=>`<div class="field${cls?' '+cls:''}"><label for="jb-${k}">${label}</label>${html}</div>`;
  const inp=(k,attrs)=>`<input id="jb-${k}" name="${k}" value="${esc(v[k]==null?'':v[k])}"${attrs||''}${dis}>`;
  const rad=(k,list)=>`<div class="jb-rad" role="radiogroup">${list.map(([val,l,sub])=>`<label><input type="radio" name="jb-${k}" value="${val}"${v[k]===val?' checked':''}${dis}><span>${esc(l)}${sub?`<small>${esc(sub)}</small>`:''}</span></label>`).join('')}</div>`;
  const chk=(k,list)=>`<div class="jb-chk">${list.map(x=>`<label><input type="checkbox" data-jbchk="${k}" value="${esc(x)}"${(v[k]||[]).includes(x)?' checked':''}${dis}><span>${esc(x)}</span></label>`).join('')}</div>`;
  const hist=S.tasks.concat(ALL.data||[...known.values()]);const opt=list=>[...new Set(list.map(x=>String(x||'').trim()).filter(Boolean))].slice(0,400).map(c=>`<option value="${esc(c)}">`).join('');
  $('#jbTitle').textContent=j?`${jbNo(j)} · ${j.customer||''}`:'ใบรับคำร้องขอรับบริการสอบเทียบ · ใบใหม่';
  $('#jbSub').textContent=j?`${(JB_STATE[j.state]||JB_STATE.pending).th}${j.planNo?'':' · เลขที่คำร้อง (PN) ออกเมื่อ Planner รับงาน'} · รับคำร้องเมื่อ ${jbWhen(j.bookedAt)}`:'ใบรับคำร้องขอรับบริการสอบเทียบ (FLS-F-018) · ระบบบันทึกวัน-เวลาที่ส่งคำร้องให้อัตโนมัติ แล้วส่งให้ Planner รับงาน';
  $('#jbBody').innerHTML=`${j?jbStatusHtml(j):''}${j&&jbNeedsReview(j)?jbReviewHtml(j):''}${j&&j.state==='pending'&&isPlanner()?jbAcceptHtml(j):''}
    <fieldset class="jb-sec"><legend>ส่วนที่ 1 · สำหรับ Sale · ข้อมูลลูกค้า</legend>
      ${f('svcType','ความต้องการรับบริการ <b class="req">*</b>',rad('svcType',JB_SVC),'wide')}
      <div class="ncr-grid jb-grid">
        ${f('customer','บริษัท / ลูกค้า (Customer) <b class="req">*</b>',inp('customer',' list="jb-dl-cust" maxlength="120"'))}
        ${f('sale','Contact Sale <b class="req">*</b>',`<select id="jb-sale" name="sale"${dis}>${jbSaleOptions(v.sale)}</select>`)}
        ${f('address','ที่อยู่ (Address)',inp('address',' maxlength="300"'),'wide')}
        ${f('location','สถานที่ทำงาน / Plant <b class="req">*</b>',inp('location',' list="jb-dl-loc" maxlength="120"'))}
        ${f('contact','ผู้ติดต่อ (ชื่อ และ เบอร์โทร)',inp('contact',' maxlength="200" placeholder="เช่น K.สมชาย 081-234-5678" autocomplete="off"')+(contactPhones(v.contact)?`<small class="hint">โทร ${telLinks(contactPhones(v.contact))}</small>`:''))}
        ${f('email','Email ผู้ติดต่อ',inp('email',' maxlength="120" type="email"'))}
        ${f('reqEmail','E-mail ผู้ขอ / ผู้สั่งงาน <small>(หัวใบ ข้าง Request No.)</small>',inp('reqEmail',' maxlength="120" type="email"'))}
        ${f('poNo','เลขที่ PO / ใบเสนอราคา',inp('poNo',' maxlength="60"'))}
        <div class="field wide"><label class="jb-urg"><input type="checkbox" id="jb-certSame"${v.certSame!==false?' checked':''}${dis}> ใบ Cert ใช้ชื่อบริษัท / ที่อยู่เดียวกับด้านบน (As above)</label></div>
        <div class="field wide jb-cert"${v.certSame!==false?' hidden':''}><div class="ncr-grid jb-grid">${f('certName','ชื่อบริษัทในใบ Cert (ภาษาอังกฤษตัวพิมพ์ใหญ่)',inp('certName',' maxlength="160"'))}${f('certAddress','ที่อยู่ในใบ Cert',inp('certAddress',' maxlength="300"'))}</div></div>
      </div></fieldset>
    <fieldset class="jb-sec"><legend>รายการเครื่องที่ส่งสอบเทียบ (UUTs List and Calibration Requirements)</legend><div id="jbItems">${jbItemsHtml()}</div>
      ${ed?'<div class="jb-addrow"><button type="button" class="btn sm" data-jbit-add="fm">+ เพิ่มเครื่อง Flow Meter</button><button type="button" class="btn sm" data-jbit-add="ins">+ เพิ่มเครื่อง Instrument</button></div>':''}<small class="hint">แต่ละเครื่องเลือกได้ว่าเป็น Flow Meter หรือ Instrument · เป็นต้นทางของ Check Sheet (QC LAB · Data Flow Meter · Remove-Reinstall) และ Weekly plan calibration / instrument ตอนลงแผน ไม่ต้องกรอกซ้ำ</small></fieldset>
    <fieldset class="jb-sec"><legend>ความต้องการเพิ่มเติม</legend><div class="ncr-grid jb-grid">
      ${f('reports','Require report',chk('reports',JB_REPORTS)+inp('reportOther',' maxlength="120" placeholder="อื่นๆ (ระบุ)"'),'wide')}
      ${f('materialBy','Material',rad('materialBy',Object.entries(JB_BY))+chk('materials',JB_MATERIALS))}
      ${f('adjust','Left FLOWLAB adjust to meter',rad('adjust',[['accept','ACCEPT'],['notaccept','NOT ACCEPT']])+inp('adjustPoints',' maxlength="120" placeholder="As found / Points"'))}
      ${f('installBy','Disconnect & Install',rad('installBy',Object.entries(JB_BY))+`<div class="jb-2">${inp('disconnectDate',' type="date" title="วันที่ถอด"')}${inp('installDate',' type="date" title="วันที่ติดตั้ง"')}</div><small class="hint">วันที่ถอด · วันที่ติดตั้ง</small>`)}
      ${f('transportBy','Transportation / Receive & Return',rad('transportBy',Object.entries(JB_BY))+`<div class="jb-2">${inp('receiveDate',' type="date" title="วันที่รับเครื่อง"')}${inp('returnDate',' type="date" title="วันที่ส่งคืน"')}</div><small class="hint">วันที่รับเครื่อง · วันที่ส่งคืน</small>`)}
      <div class="field"><label class="jb-urg"><input type="checkbox" id="jb-highPressure"${v.highPressure?' checked':''}${dis}> High Pressure Flow meter</label></div>
    </div></fieldset>
    <fieldset class="jb-sec"><legend>สำหรับวางแผน</legend><div class="ncr-grid jb-grid">
      ${f('jobType','หัวข้องาน <b class="req">*</b>',`<select id="jb-jobType" name="jobType"${dis}>${jbTypeOptions(v.jobType)}</select>`)}
      ${f('jobTypeOther','หัวข้องาน (ถ้าเลือก อื่นๆ)',inp('jobTypeOther',' maxlength="80"'))}
      <div class="field"><span class="lbl">สายงาน <small>(ตามชนิดเครื่องในใบ)</small></span><span class="jb-line" id="jbLineLbl">${esc(jbLineName({line:jbLineOfItems(jbEdit.items,jbEdit.line)}))}${v.src==='mp'?' · สร้างจาก Master Plan':''}</span></div>
      ${f('teamNeed','จำนวนคนที่ใช้ (ประมาณ)',`<input id="jb-teamNeed" name="teamNeed" type="number" min="0" max="50" value="${v.teamNeed>0?v.teamNeed:''}"${dis}>`)}
      ${f('wantFrom','วันที่ลูกค้าต้องการ <b class="req">*</b>',inp('wantFrom',' type="date"'))}
      ${f('wantTo','ถึงวันที่ (งานหลายวัน)',inp('wantTo',' type="date"'))}
      ${f('period','ช่วงเวลา',`<select id="jb-period" name="period"${dis}>${PERIODS.map(p=>`<option value="${p.id}"${(v.period||'full')===p.id?' selected':''}>${esc(p.name)}</option>`).join('')}</select>`)}
      <div class="field"><label class="jb-urg"><input type="checkbox" id="jb-urgent" name="urgent"${v.urgent?' checked':''}${dis}> งานด่วน (ลูกค้าขอเร่ง)</label><small class="hint">ระบบนับ "คำร้องกระชั้น" เองเมื่อส่งล่วงหน้าน้อยกว่า ${jbKpi().urgentDays} วันทำงาน</small></div>
      ${f('detail','รายละเอียดงาน / ขอบเขต (Scope) <b class="req">*</b>',`<textarea id="jb-detail" name="detail" rows="4" maxlength="3000" placeholder="เช่น Switch Flowmeter Coriolis · Remove → Cal ที่ Lab → Install คืน · ต้องมี Work Permit"${dis}>${esc(v.detail||'')}</textarea>`,'wide')}
      ${f('note','หมายเหตุถึง Planner',`<textarea id="jb-note" name="note" rows="2" maxlength="1000" placeholder="เช่น ลูกค้าขอทีมเดิม · ต้องเข้าก่อน 08.00 น."${dis}>${esc(v.note||'')}</textarea>`,'wide')}
    </div></fieldset>
    <datalist id="jb-dl-cust">${opt(hist.map(x=>x.customer).concat(S.jobs.map(x=>x.customer)))}</datalist><datalist id="jb-dl-loc">${opt(hist.map(x=>x.location).concat(S.jobs.map(x=>x.location)))}</datalist>
    <datalist id="jb-dl-out">${JB_OUTPUTS.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    ${j&&j.state==='accepted'?jbPlansHtml(j):''}
    ${j&&typeof csJobHtml==='function'?csJobHtml(j):''}
    ${j&&j.state!=='cancelled'&&canBook()?`<details class="jb-cancel"><summary>ยกเลิกใบรับคำร้องนี้</summary><div class="field"><label for="jb-cancelWhy">เหตุผลที่ยกเลิก</label><textarea id="jb-cancelWhy" rows="2" maxlength="500" placeholder="เช่น ลูกค้ายกเลิกงาน · เลื่อนไม่มีกำหนด"></textarea></div><button type="button" class="btn danger sm" data-job-cancel>ยืนยันยกเลิกใบรับคำร้อง</button></details>`:''}
    ${j&&j.state==='cancelled'?`<div class="reason-box cancelled"><b>ยกเลิกเมื่อ ${esc(jbWhen(j.cancelledAt))}${j.cancelledBy?' โดย '+esc(String(j.cancelledBy).split('@')[0]):''}</b><span>${esc(j.cancelReason||'—')}</span></div>`:''}
    ${j?isoHistoryHtml(j):''}
    <p class="form-err" id="jbErr" hidden></p>`;
  $('#jbSave').hidden=!ed;$('#jbSave').textContent=j?'บันทึกใบรับคำร้อง':'ส่งใบรับคำร้องให้ Planner';$('#jbDel').hidden=!j||!can('del');$('#jbPrint').hidden=!j&&!ed;$('#jbPdf').hidden=!j&&!ed;/* a new request prints as a draft (user, 27 Nov 2026) */
  const ns=j?jbSheets(j).length:0;$('#jbPdfAll').hidden=!ns;$('#jbPdfAll').textContent=`PDF ทั้งชุด (${ns+1} ใบ)`;
  const d=$('#jbDlg');if(!d.open)d.showModal();
  if(j&&j.state==='accepted')jbLoadPlans(j).then(()=>{if(jbEdit&&jbEdit.id===j.id){const b=$('#jbPlans');if(b)b.outerHTML=jbPlansHtml(jbById(j.id)||j)}});
  setTimeout(()=>{const x=$('#jb-customer');if(x&&ed&&!j)x.focus()},40);
}
/* the "สายงาน" line of the form follows the kinds of its meters */
function jbLineSync(){const el=$('#jbLineLbl');if(!el||!jbEdit)return;const src=el.textContent.includes('Master Plan')?' · สร้างจาก Master Plan':'';el.textContent=jbLineName({line:jbLineOfItems(jbEdit.items,jbEdit.line)})+src}
/* redraw the meter cards and keep the eye on meter i's JOB No. */
function jbItemsRedraw(i){const box=$('#jbItems');if(!box)return;box.innerHTML=jbItemsHtml();const n=box.querySelector(`[data-jbit="${i}|jobNo"]`);if(n){n.classList.add('jb-new');setTimeout(()=>n.classList.remove('jb-new'),1600)}}
/* the UUT rows of FLS-F-018: one card per meter */
function jbItemsHtml(){
  const ed=jbEdit&&jbEdit.ed;const dis=ed?'':' disabled';const L=jbEdit?jbEdit.items:[];
  const c=(i,k,label,attrs,cls)=>`<label class="${cls||''}"><span>${label}</span><input data-jbit="${i}|${k}" value="${esc(L[i][k]||'')}"${attrs||''}${dis}></label>`;
  const dt=(i,k,label)=>`<label><span>${label}</span><input type="date" data-jbit="${i}|${k}" value="${esc(/^\d{4}-\d{2}-\d{2}$/.test(L[i][k]||'')?L[i][k]:'')}"${dis}></label>`;
  return L.map((it,i)=>{const ins=it.kind==='ins';return `<div class="jb-item${ins?' ins':''}"><div class="jb-ih"><b>ITEM ${i+1}</b>
    <span class="jb-kind" role="group" aria-label="ชนิดเครื่องที่ ${i+1}">${[['fm','Flow Meter'],['ins','Instrument']].map(([k,l])=>`<label><input type="radio" name="jbk-${i}" data-jbit="${i}|kind" value="${k}"${(it.kind||'fm')===k?' checked':''}${dis}><span>${l}</span></label>`).join('')}</span>
    ${it.jobNo?`<b class="jb-jn mono" title="JOB No.">${esc(it.jobNo)}</b>`:''}${it.tag?`<span>${esc(jbItemText(it))}</span>`:''}${ed&&L.length>1?`<button type="button" class="ph-x2" data-jbit-del="${i}" aria-label="ลบเครื่องที่ ${i+1}">×</button>`:''}</div>
    <div class="jb-ig">${ins?/* Instrument (v4.57.0): Plant · Instrument type · Range / Set point · Remove / Cal / Install · BU · รับ/ส่ง */
      `${c(i,'tag','TAG No. *',' maxlength="60" class="mono"')}${c(i,'plant','Plant',' maxlength="60" list="jb-dl-plant"')}
      ${c(i,'type','Type (Instrument)',' maxlength="40" list="jb-dl-instype" placeholder="PT · TT · DP …"')}${c(i,'output','Output signal',' maxlength="40" list="jb-dl-out"')}
      ${c(i,'range','Range / Set Point / Nor.Temp (Unit)',' maxlength="80" placeholder="0–10 bar"','w2')}${c(i,'points','Calibration point',' maxlength="120" placeholder="0, 25, 50, 75, 100 %"','w2')}
      ${dt(i,'remove','Remove (วันที่ถอด)')}${dt(i,'cal','Cal (วันที่สอบเทียบ)')}${dt(i,'install','Install (วันที่ติดตั้ง)')}
      ${c(i,'bu','BU (R / I)',' maxlength="12" list="jb-dl-bu"')}
      <label><span>รับ / ส่ง</span><select data-jbit="${i}|rs"${dis}><option value="">—</option>${JB_INS_RS.concat(it.rs&&!JB_INS_RS.includes(it.rs)?[it.rs]:[]).map(x=>`<option${x===it.rs?' selected':''}>${esc(x)}</option>`).join('')}</select></label>`
    :`${c(i,'tag','TAG No. *',' maxlength="60" class="mono"')}${c(i,'product','Product',' maxlength="60" placeholder="Flowmeter"')}
      <label class="w2"><span>Type (Flowmeter)</span><select data-jbit="${i}|type"${dis}><option value="">—</option>${CAL_TYPES.filter(x=>x!=='None').concat(it.type&&!CAL_TYPES.includes(it.type)?[it.type]:[]).map(x=>`<option${x===it.type?' selected':''}>${esc(x)}</option>`).join('')}</select></label>
      <label><span>Size (inch)</span><select data-jbit="${i}|size"${dis}><option value="">—</option>${CAL_SIZES.map(s=>s.replace(/"$/,'')).concat(it.size&&!CAL_SIZES.some(s=>s.replace(/"$/,'')===it.size)?[it.size]:[]).map(s=>`<option value="${esc(s)}"${s===String(it.size||'')?' selected':''}>${esc(s)}"</option>`).join('')}</select></label>
      ${c(i,'cls','Class',' maxlength="12" placeholder="150#"')}${c(i,'output','Output signal',' maxlength="40" list="jb-dl-out"')}
      ${c(i,'range','Flow range',' maxlength="60" placeholder="0–136,080 kg/h"','w2')}${c(i,'points','Calibration point',' maxlength="120" placeholder="@ 1500, 2500, 3000 … kg/h"','w2')}`}
      ${c(i,'acc','ความถูกต้อง (±) Accuracy',' maxlength="20"')}${c(i,'interval','Calibration interval',' maxlength="20" placeholder="1 ปี"')}
      <label class="w2"><span>Method</span><select data-jbit="${i}|method"${dis}><option value="">—</option>${JB_METHODS.map((m,k)=>`<option value="${k+1}"${String(it.method)===String(k+1)?' selected':''}>${esc(m)}</option>`).join('')}</select></label>
      <label><span>ISO/IEC 17025 Accredit</span><select data-jbit="${i}|accr"${dis}><option value="">—</option><option value="yes"${it.accr==='yes'?' selected':''}>YES</option><option value="no"${it.accr==='no'?' selected':''}>NO</option></select></label>
      <label><span>Round</span><select data-jbit="${i}|round"${dis}><option value="">—</option>${CAL_ROUNDS.concat(it.round&&!CAL_ROUNDS.includes(it.round)?[it.round]:[]).map(r=>`<option${r===it.round?' selected':''}>${esc(r)}</option>`).join('')}</select></label>
      ${c(i,'refer','Refer Job No.',' maxlength="40"')}
      <label><span>Lab (ห้องที่สอบเทียบ)</span><select data-jbit="${i}|lab"${dis}><option value="">—</option>${CAL_LABS.concat(it.lab&&!CAL_LABS.includes(it.lab)?[it.lab]:[]).map(l=>`<option value="${esc(l)}"${l===String(it.lab||'')?' selected':''}>${esc(jbLabCode(l))}</option>`).join('')}</select></label>
      <label class="w2"><span>JOB No. <small>(เลือก Lab แล้วระบบออกเลขให้ · แก้ได้)</small></span><span class="jb-jobno"><input data-jbit="${i}|jobNo" class="mono" value="${esc(it.jobNo||'')}" maxlength="24" placeholder="JB${String(new Date().getFullYear()).slice(2)}-LAB3-0001" autocomplete="off"${dis}>${ed?`<button type="button" class="btn sm" data-jbit-no="${i}" title="ออกเลข JOB No. ถัดไป">ออกเลข</button>`:''}</span></label>
      <div class="jb-wit w2"><span>Witness</span>${JB_WITNESS.map(([k,l])=>`<label><input type="checkbox" data-jbitw="${i}|${k}"${(it.witness||[]).includes(k)?' checked':''}${dis}>${l}</label>`).join('')}</div></div></div>`}).join('')
    +`<datalist id="jb-dl-instype">${JB_INS_TYPES.map(x=>`<option value="${esc(x)}">`).join('')}</datalist><datalist id="jb-dl-bu">${['-','BU1','BU2','R','I'].map(x=>`<option value="${x}">`).join('')}</datalist>
      <datalist id="jb-dl-plant">${[...new Set(S.jobs.flatMap(j=>(j.items||[]).map(it=>String(it.plant||'').trim())).filter(Boolean))].slice(0,200).map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`;
}function jbStatusHtml(j){
  const af=acceptFlow(j);const lead=jbLead(j);
  const who=b=>b?esc(String(b).split('@')[0]):'—';
  return `<div class="jb-steps">
    <div class="jb-step done"><b>1 · Sale ส่งคำร้อง</b><span>${esc(jbWhen(j.bookedAt))} · ${who(j.bookedBy)}</span>${lead!=null?`<span class="${jbShort(j)?'bad':''}">${lead<0?'ส่งหลังวันที่ลูกค้าต้องการ':`ส่งล่วงหน้า ${lead} วันทำงาน`}${jbUrgent(j)?' · <b class="jb-urgent">ด่วน</b>':''}</span>`:''}</div>
    <div class="jb-step${j.state==='accepted'?' done':j.state==='pending'?' now':''}"><b>2 · Planner รับงาน · ออก PN</b>${j.acceptedAt?`<span>${esc(jbWhen(j.acceptedAt))} · ${who(j.acceptedBy)} · <b class="mono">${esc(j.planNo||'')}</b></span>`:`<span>${j.state==='cancelled'?'—':'รอ Planner'}</span>`}${flowChip(af)}${j.acceptNote?`<span class="sub">📝 ${esc(j.acceptNote)}</span>`:''}</div>
    <div class="jb-step${jbPlans(j).length?' done':j.state==='accepted'?' now':''}"><b>3 · ลงแผนรายวัน (Weekly)</b><span>${jbPlans(j).length?`${jbPlans(j).length} แผน`:'ยังไม่ลงแผน'}</span>${j.state==='accepted'?flowChip(jobFlow(j)):''}</div>
  </div>`;
}
function jbReviewHtml(j){
  const r=j.review||{};
  return `<div class="jb-review"><b>⚠ Sale แก้ไขใบรับคำร้องหลังออก PN แล้ว · รอ Planner review และปรับแผน</b><span>แก้เมื่อ ${esc(jbWhen(r.at))} โดย ${esc(String(r.by||'—').split('@')[0])}</span>
    <ul>${(r.ch||[]).map(([k,a,b])=>`<li><b>${esc(JB_LABEL[k]||k)}</b> <s>${esc(a||'—')}</s> → ${esc(b||'—')}</li>`).join('')}</ul>
    ${isPlanner()?`<div class="v-row"><button type="button" class="btn primary sm" data-job-review="push">รับทราบ + อัปเดตแผนที่ลงไว้</button><button type="button" class="btn sm" data-job-review="ok">รับทราบ (ปรับแผนเอง)</button></div><small class="hint">"อัปเดตแผน" คัดลอก ${JB_SHARED.map(k=>JB_LABEL[k]).join(' · ')} ที่เปลี่ยนไปใส่ทุกแผนของใบรับคำร้องนี้ · วันที่ คน และรายละเอียดรายวันให้ปรับเองในแผน</small>`:'<small class="hint">Planner จะเห็นรายการนี้ในหน้าใบรับคำร้องขอรับบริการสอบเทียบ (ป้าย "รอ review")</small>'}</div>`;
}
function jbAcceptHtml(j){
  return `<div class="jb-accept"><b>Planner รับงาน · ออก PN No.</b><div class="jb-acc-row"><input id="jb-pn" class="mono" maxlength="40" value="${esc(j.planNo||nextPlanNo(j.wantFrom))}" aria-label="PN No." placeholder="PN-YY-MMNNN">
    <input id="jb-accNote" maxlength="300" placeholder="หมายเหตุถึง Sale (ไม่บังคับ) เช่น รับได้วันที่ 20 แทน" aria-label="หมายเหตุถึง Sale"><button type="button" class="btn primary" data-job-accept>รับงาน · ออก PN</button></div>
    <small class="hint">ระบบเสนอเลขถัดไปของเดือนที่ลูกค้าต้องการ แก้ได้ · การออก PN = ยืนยันว่ารับทราบ / รับงานแล้ว และบันทึกเวลาตอบรับ</small></div>`;
}
function jbPlansHtml(j){
  const ps=jbPlans(j);
  return `<div class="jb-plans" id="jbPlans"><div class="jb-ph"><b>แผนรายวันจากใบรับคำร้องนี้ (${ps.length})</b>${S.canWrite?'<button type="button" class="btn sm primary" data-job-plan>+ ลงแผนรายวัน</button>':''}</div>
    ${ps.length?`<ul>${ps.map(t=>`<li><button type="button" class="jb-pl" data-edit="${esc(t.id)}"><span class="num">${esc(fmtDay(t.date))} · ${esc(pName(t))}</span><span>${esc(typeLabel(t))}${(t.staffIds||[]).length?' · '+esc(teamNames(t).join(', ')):' · ยังไม่จัดคน'}</span>${noStatus(t)?'':`<span class="ncr-st" style="--c:${(STATUS[t.status]||STATUS.planned).color}">${esc(stTh(t.status))}</span>`}${flowChip(planFlow(t))}</button></li>`).join('')}</ul>`
      :'<p class="hint">ยังไม่ลงแผน · กด "+ ลงแผนรายวัน" ระบบนำข้อมูลจากใบรับคำร้องไปกรอกในแผนให้ (ลูกค้า สถานที่ ผู้ติดต่อ Sale รายละเอียด PN วันที่) ไม่ต้องพิมพ์ซ้ำ</p>'}</div>`;
}
function jbErr(m){const e=$('#jbErr');if(e){e.textContent=m||'';e.hidden=!m}}
function jbRead(){
  const g=k=>{const el=$('#jb-'+k);return el?String(el.value||'').trim():''};
  const r=k=>(document.querySelector(`input[name="jb-${k}"]:checked`)||{}).value||'';
  const c=k=>[...document.querySelectorAll(`[data-jbchk="${k}"]:checked`)].map(x=>x.value);
  const items=(jbEdit?jbEdit.items:[]).map(it=>{const o={id:it.id,witness:(it.witness||[]).slice()};JB_ITEM_F.forEach(k=>{o[k]=String(it[k]||'').trim()});return o})
    .filter(it=>JB_ITEM_F.some(k=>it[k]&&k!=='kind'&&!(k==='product'&&(it[k]==='Flowmeter'||it[k]==='Instrument')))||it.witness.length);/* a row with only the default Product / kind is an unused row */
  const certSame=!!($('#jb-certSame')||{}).checked;
  return {svcType:r('svcType'),customer:g('customer'),address:g('address'),location:g('location'),contact:g('contact'),contactTel:'',email:g('email'),reqEmail:g('reqEmail'),sale:g('sale'),poNo:g('poNo'),
    certSame,certName:certSame?'':g('certName'),certAddress:certSame?'':g('certAddress'),items,qty:items.length?`${items.length} เครื่อง`:'',
    reports:c('reports'),reportOther:g('reportOther'),materialBy:r('materialBy'),materials:c('materials'),adjust:r('adjust'),adjustPoints:g('adjustPoints'),highPressure:!!($('#jb-highPressure')||{}).checked,
    installBy:r('installBy'),disconnectDate:g('disconnectDate'),installDate:g('installDate'),transportBy:r('transportBy'),receiveDate:g('receiveDate'),returnDate:g('returnDate'),
    jobType:g('jobType'),jobTypeOther:g('jobTypeOther'),line:jbLineOfItems(items,jbEdit?jbEdit.line:'fm'),/* the kinds of its meters: fm / ins / fm,ins (v4.57.0) */wantFrom:g('wantFrom'),wantTo:g('wantTo'),period:g('period')||'full',teamNeed:Math.max(0,Math.floor(Number(g('teamNeed'))||0)),
    detail:g('detail'),note:g('note'),urgent:!!($('#jb-urgent')||{}).checked};
}
const jbText=(k,v)=>Array.isArray(v)?(k==='items'?v.map(it=>it.tag||'?').join(', '):v.join(', ')):v===true?'ใช่':v===false?'ไม่':k==='svcType'?((JB_SVC.find(x=>x[0]===v)||[])[1]||v||''):(k==='materialBy'||k==='installBy'||k==='transportBy')?(JB_BY[v]||''):k==='adjust'?(v==='accept'?'ACCEPT':v==='notaccept'?'NOT ACCEPT':''):
  k==='jobType'?jbTypeName({jobType:v}):k==='line'?(lineList(v).map(x=>LINE_ANY[x].name).join(' + ')||'On-Site'):k==='period'?((PERIOD[v]||{}).name||v):/(Date|wantFrom|wantTo)$/.test(k)&&v?fmtDay(v):String(v==null||v===0?'':v);
/* a change in the meters list reads as the tags plus what changed in them */
const jbItemsKey=l=>(l||[]).map(it=>JB_ITEM_F.filter(k=>k!=='lab'&&k!=='jobNo').map(k=>it[k]||'').join('|')+'|'+(it.witness||[]).join(',')).join('#');/* the lab's Lab / JOB No. do not ask the Planner for a review */async function saveJob(){
  if(!jbEdit||!canBook())return;const v=jbRead();
  const need=[['svcType','เลือกความต้องการรับบริการ (In-house / On-site / Mobile)'],['customer','ใส่ชื่อลูกค้า'],['location','ใส่สถานที่'],['sale','เลือก Sale'],['jobType','เลือกหัวข้องาน'],['wantFrom','เลือกวันที่ลูกค้าต้องการ'],['detail','ใส่รายละเอียดงาน / ขอบเขต']].find(([k])=>!v[k]);
  {const bad=v.items.findIndex(it=>!it.tag);if(bad>=0){jbErr(`ใส่ TAG No. ของเครื่องที่ ${bad+1} (หรือลบแถวที่ไม่ใช้)`);const el=document.querySelector(`[data-jbit="${bad}|tag"]`);if(el)el.focus();return}}
  /* JOB No.: JB<YY>-<lab>-<NNNN>, not used twice (this request or another one) */
  {v.items.forEach(it=>{it.jobNo=String(it.jobNo||'').trim().toUpperCase()});
    const focus=i=>{const el=document.querySelector(`[data-jbit="${i}|jobNo"]`);if(el)el.focus()};
    const bad=v.items.findIndex(it=>it.jobNo&&!JB_JOBNO_RE.test(it.jobNo));if(bad>=0){jbErr(`JOB No. ของเครื่องที่ ${bad+1} ต้องเป็นรูปแบบ JB26-LAB3-0001`);focus(bad);return}
    const others=new Set(S.jobs.filter(j=>j.id!==jbEdit.id).flatMap(j=>(j.items||[]).map(it=>String(it.jobNo||'').toUpperCase())).filter(Boolean));const seen=new Set();
    const dup=v.items.findIndex(it=>{if(!it.jobNo)return false;const d=others.has(it.jobNo)||seen.has(it.jobNo);seen.add(it.jobNo);return d});
    if(dup>=0){jbErr(`JOB No. ${v.items[dup].jobNo} ของเครื่องที่ ${dup+1} ซ้ำกับเครื่องอื่น · กด "ออกเลข" เพื่อออกเลขใหม่`);focus(dup);return}}
  if(need){jbErr(need[1]);const el=$('#jb-'+need[0]);if(el)el.focus();return}
  if(v.jobType==='other'&&!v.jobTypeOther){jbErr('พิมพ์ชื่อหัวข้องาน (อื่นๆ)');$('#jb-jobTypeOther').focus();return}
  if(v.wantTo&&v.wantTo<v.wantFrom){jbErr('วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม');$('#jb-wantTo').focus();return}
  const id=jbEdit.id||newId('jb');const old=jbById(id);const now=new Date().toISOString();
  const data=Object.assign({},old||{},v,{updatedAt:now,updatedBy:S.me||null});delete data.id;
  if(!old)Object.assign(data,{jobNo:nextJobNo(),state:'pending',bookedAt:now,bookedBy:S.me||null,createdAt:now,createdBy:S.me||null});
  /* a change after the PN by someone who is not the Planner: the Planner reviews it (user: "ต้องแจ้ง Planner ให้ review และปรับแผน") */
  let rev=false;
  if(old&&old.state==='accepted'&&!isPlanner()){
    const ch=JB_FIELDS.filter(k=>k==='items'?jbItemsKey(old.items)!==jbItemsKey(v.items):String(jbText(k,old[k]))!==String(jbText(k,v[k]))).map(k=>[k,jbText(k,old[k]),jbText(k,v[k])]);
    if(ch.length){const prev=jbNeedsReview(old)?(old.review.ch||[]):[];data.review={at:now,by:S.me||null,ch:prev.filter(p=>!ch.some(c=>c[0]===p[0])).concat(ch)};data.reviewedAt='';data.reviewedBy='';rev=true}
  }
  const btn=$('#jbSave');btn.disabled=true;
  try{await Store.set('jobs',id,data);jbEdit.saved=true;$('#jbDlg').close();if(!old)jbDoneAsk(Object.assign({id},data));
    toast(old?(rev?`บันทึก ${jbNo(data)} แล้ว · แจ้ง Planner ให้ review การแก้ไขแล้ว`:`บันทึก ${jbNo(data)} แล้ว`):`ส่งใบรับคำร้องให้ Planner แล้ว · รับคำร้องเมื่อ ${jbWhen(now)} · รอ Planner ออก PN`);
    if(data.planNo&&typeof jbToMp==='function')jbToMp(Object.assign({id},data))/* meters → Master Plan FM / INS (js/features/mp-jobs.js) */}
  catch(err){jbErr(errText(err));noteWriteError(err)}
  finally{btn.disabled=false}
}
async function acceptJob(){
  const j=jbEdit&&jbById(jbEdit.id);if(!j||!isPlanner()||j.state!=='pending')return;
  const pn=cleanPlan(($('#jb-pn')||{}).value);
  if(!PLAN_RE.test(pn)){jbErr('PN No. ต้องเป็นรูปแบบ PN-YY-MMNNN เช่น PN-26-10015');$('#jb-pn').focus();return}
  const dup=S.jobs.find(o=>o.id!==j.id&&o.planNo===pn&&o.state!=='cancelled');if(dup){jbErr(`PN ${pn} ใช้กับใบรับคำร้องของ ${dup.customer||'ลูกค้าอื่น'} แล้ว`);$('#jb-pn').focus();return}
  const now=new Date().toISOString();const note=String(($('#jb-accNote')||{}).value||'').trim().slice(0,300);
  try{await Store.update('jobs',j.id,{state:'accepted',planNo:pn,acceptedAt:now,acceptedBy:S.me||null,acceptNote:note,updatedAt:now,updatedBy:S.me||null});
    const f=acceptFlow(Object.assign({},j,{state:'accepted',acceptedAt:now}));
    toast(`รับงาน · ออกเลขที่คำร้อง ${pn} แล้ว · ${FLOW[f[0]].th} (${f[1]})`);openJob(j.id);
    if(typeof jbToMp==='function')jbToMp(Object.assign({},j,{state:'accepted',planNo:pn}))/* meters → Master Plan */}
  catch(err){jbErr(errText(err));noteWriteError(err)}
}
async function reviewJob(push){
  const j=jbEdit&&jbById(jbEdit.id);if(!j||!isPlanner()||!jbNeedsReview(j))return;
  const keys=[...new Set((j.review.ch||[]).map(c=>c[0]))].filter(k=>JB_SHARED.includes(k));let n=0;
  try{
    if(push&&keys.length){await jbLoadPlans(j);for(const t of jbPlans(j)){const ch={};keys.filter(k=>k!=='contact'&&k!=='contactTel').forEach(k=>{if((t[k]||'')!==(j[k]||''))ch[k]=j[k]||''});
      /* a plan has one ผู้ติดต่อ field: name and phone travel together, so changing one never drops the other */
      if(keys.includes('contact')||keys.includes('contactTel')){const c=contactMerge(j.contact,j.contactTel);if(contactOf(t)!==c){ch.contact=c;ch.contactTel=''}}
      if(Object.keys(ch).length){await Store.update('tasks',t.id,Object.assign(ch,meta()));n++}}}
    const now=new Date().toISOString();await Store.update('jobs',j.id,{reviewedAt:now,reviewedBy:S.me||null,updatedAt:now,updatedBy:S.me||null});
    toast(push?(n?`รับทราบแล้ว · อัปเดต ${n} แผน`:'รับทราบแล้ว · แผนไม่ต้องเปลี่ยน'):'รับทราบการแก้ไขแล้ว · อย่าลืมปรับแผนที่เกี่ยวข้อง');openJob(j.id)}
  catch(err){jbErr(errText(err));noteWriteError(err)}
}
async function cancelJob(){
  const j=jbEdit&&jbById(jbEdit.id);if(!j||!canBook()||j.state==='cancelled')return;
  const why=String(($('#jb-cancelWhy')||{}).value||'').trim();if(!why){jbErr('ใส่เหตุผลที่ยกเลิก');$('#jb-cancelWhy').focus();return}
  const n=jbPlans(j).filter(t=>t.status!=='cancelled').length;
  if(!await askConfirm('ยกเลิกใบรับคำร้อง?',`ยกเลิก ${jbNo(j)} · ${j.customer}${n?`\nแผนที่ลงไว้ ${n} แผน ยังอยู่ — ตั้งสถานะ "ยกเลิก" ที่แผนเองถ้าไม่ทำแล้ว`:''}`,'ยกเลิกใบรับคำร้อง'))return;
  const now=new Date().toISOString();
  try{await Store.update('jobs',j.id,{state:'cancelled',cancelReason:why,cancelledAt:now,cancelledBy:S.me||null,updatedAt:now,updatedBy:S.me||null});$('#jbDlg').close();toast(`ยกเลิก ${jbNo(j)} แล้ว`)}
  catch(err){jbErr(errText(err));noteWriteError(err)}
}
async function deleteJob(btn){
  const j=jbEdit&&jbById(jbEdit.id);if(!j||!can('del'))return;
  if(!arm(btn,'job:'+j.id,'ลบใบรับคำร้อง','กดอีกครั้งเพื่อลบใบรับคำร้อง'))return;
  try{await Store.del('jobs',j.id);$('#jbDlg').close();toast(`ลบ ${jbNo(j)} แล้ว · แผนที่ลงไว้ยังอยู่`)}catch(err){jbErr(errText(err));noteWriteError(err)}
}
/* + ลงแผนรายวัน: the plan form filled from the booking (user: "แต่ละทีมวางแผนต่อจากข้อมูลต้นทางชุดเดียวกัน") */
function planFromJob(){
  const j=jbEdit&&jbById(jbEdit.id);if(!j||!S.canWrite||j.state!=='accepted')return;
  $('#jbDlg').close();openTask(null,{job:j,date:j.wantFrom&&j.wantFrom>=ymd(addDays(new Date(),-60))?j.wantFrom:ymd(new Date()),type:j.jobType,customer:j.customer,line:j.line,period:j.period});
}
/* FLS-F-018 printed from the booking (A4 landscape, the team's own layout) */
/* the number in file names / titles: PN, else JB, else a draft named by its customer */
const jbFileNo=j=>j.planNo||(j.draft?'ร่าง':'รอPN')+`${j.customer?'-'+String(j.customer).replace(/[\\/:*?"<>|\s]+/g,'_').slice(0,30):''}`;
async function jbPrintForm(j){await qrReady();csOpenPrint(jbPrintHtml(j),`${jbFileNo(j)}_FLS-F-018.html`)}
/* PDF files (js/features/pdf-export.js): the booking alone, or the booking + every Check Sheet of it in one file (user, 15 Oct 2026) */
const jbPdfDoc=j=>({html:jbPrintHtml(j),orient:'l',foot:`FLS-F-018 · ${j.planNo||(j.draft?'DRAFT':'NO PN YET')}`});
const CS_ORDER=['qc','data','rr','sr'];
function jbSheets(j){
  const idx=id=>{const i=(j.items||[]).findIndex(it=>it.id===id);return i<0?999:i};
  return (S.checks||[]).filter(c=>c.state!=='rejected'&&(c.jobId===j.id||c.itemId&&(j.items||[]).some(it=>it.id===c.itemId)))
    .sort((a,b)=>CS_ORDER.indexOf(a.form)-CS_ORDER.indexOf(b.form)||idx(a.itemId)-idx(b.itemId)||String(a.no).localeCompare(String(b.no)));
}
/* print / PDF from what is on the screen (user, 16 Oct 2026: "พิมพ์ pdf ได้ หลังจากกรอกข้อมูล"): the stored request with the form's
   current values on top, so edits print before they are saved; a read-only request prints as stored */
function jbOnScreen(){
  const j=jbEdit&&jbById(jbEdit.id);
  /* a new request not sent yet (user, 27 Nov 2026: "เวลา Sale กรอกใบรับคำร้อง เพิ่มปุ่มพิมพ์หน้าใบรับคำร้อง"): what is typed, marked ฉบับร่าง —
     no JB number, PN or QR until it is sent */
  if(!j)return jbEdit&&jbEdit.ed&&$('#jbDlg').open?Object.assign(jbRead(),{id:null,jobNo:'',planNo:'',bookedAt:'',draft:true}):null;
  return jbEdit.ed&&$('#jbDlg').open?Object.assign({},j,jbRead(),{id:j.id,jobNo:j.jobNo,planNo:j.planNo,bookedAt:j.bookedAt}):j;
}
/* a new request has just been sent: offer its print / PDF at once (with its real JB number) */
function jbDoneAsk(j){
  let d=$('#jbDoneDlg');
  if(!d){d=document.createElement('dialog');d.id='jbDoneDlg';d.className='confirm-dlg';d.setAttribute('aria-labelledby','jbDoneT');document.body.appendChild(d);
    d.addEventListener('click',e=>{const b=e.target.closest('[data-jbdone]');if(!b){if(e.target===d)d.close();return}const k=b.dataset.jbdone;
      if(k==='pdf')jbPdf(d._job,false,b);else if(k==='print')jbPrintForm(d._job);else d.close()})}
  d._job=j;const n=(j.items||[]).length;
  d.innerHTML=`<div class="confirm-wrap"><div class="confirm-ico ok" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 12.5 4 4 8-9"/></svg></div>
    <h2 id="jbDoneT">ส่งใบรับคำร้องให้ Planner แล้ว</h2>
    <p>${esc(j.customer||'')}${n?` · ${n} เครื่อง`:''} · รับคำร้องเมื่อ ${esc(jbWhen(j.bookedAt))}<br>เลขที่คำร้อง (PN) จะออกเมื่อ Planner รับงาน<br>พิมพ์หรือเก็บไฟล์ PDF ของใบรับคำร้องขอรับบริการสอบเทียบ (FLS-F-018) ใบนี้ได้เลย</p>
    <div class="confirm-act"><button type="button" class="btn" data-jbdone="close">ปิด</button><button type="button" class="btn" data-jbdone="print">พิมพ์</button><button type="button" class="btn primary" data-jbdone="pdf">ดาวน์โหลด PDF</button></div></div>`;
  d.showModal();setTimeout(()=>{const b=d.querySelector('[data-jbdone="pdf"]');if(b)b.focus()},30);
}
async function jbPdf(j,all,btn){
  await qrReady();const docs=[jbPdfDoc(j)].concat(all&&j.id?jbSheets(j).map(csPdfDoc):[]);const n=jbFileNo(j);
  pdfExport(docs,all?`${n}_ชุดเอกสาร.pdf`:`${n}_FLS-F-018.pdf`,btn);
}
/* FLS-F-018 REV.12 as on the team's paper form (user, 27 Nov 2026: "แก้ไขเอกสาร ใบรับคำร้องการสอบเทียบ ให้เป็นรูปแบบในรูปที่แนบไป";
   chose: condition 2 left out until its text is sent · a new field E-mail ผู้ขอ for the head box · ISO/IEC 17025 accredit per meter).
   A4 landscape, one page: head (logo, title, Page 1 of 1, REQUEST No. / CONTACT SALE / E-MAIL box) · ส่วนที่ 1 (service type, customer
   line, address, company / address for the certificate + the calibration-method box) · the UUT table with the paper's columns (output
   signal / accredit / witness / round as ticks; CAL.DATE and JOB No. left for the lab) · บันทึกเพิ่มเติม · ส่วนที่ 2 for the lab + REQUIRE
   REPORT · MATERIAL / DISCONNECT & INSTALL / LET FLOWLAB ADJUST / TRANSPORTATION / High Pressure · conditions + sign boxes · policy note. */
const JB_TERMS=['มาตรวัดที่ส่งสอบเทียบควรบรรจุ นำส่งด้วยบรรจุภัณฑ์ที่เหมาะสม',
  ''/* ข้อ 2: the photo was too blurred to read — fill in when the text is sent (user chose to leave it out for now) */,
  'ห้องปฏิบัติการสอบเทียบ ฯ จะไม่รับผิดชอบต่อผลใดๆ ที่เกิดขึ้นจากความล่าช้าของการให้บริการ อันเกิดจากปัญหาของมาตรวัดที่นำมาสอบเทียบชำรุด',
  'ห้องปฏิบัติการสอบเทียบ ฯ จะดำเนินการสอบเทียบมาตรวัดของลูกค้าอย่างระมัดระวังที่สุด กรณีเกิดเหตุสุดวิสัย ห้องปฏิบัติการฯ ขอสงวนสิทธิในการส่งคืนมาตรวัด โดยไม่รับผิดชอบใดๆ ทั้งสิ้น',
  'หากห้องปฏิบัติการฯ สอบเทียบมาตรวัดและพบความผิดปกติอันเกิดจากมาตรวัด ห้องปฏิบัติการฯ จะคิดค่าใช้จ่ายในการสอบเทียบ 70% ของราคาค่าสอบเทียบ',
  'กรณีที่ลูกค้าไม่มารับตัวอย่างคืนภายในเวลาที่กำหนดตามที่ตกลงกับเจ้าหน้าที่การตลาด ห้องปฏิบัติการฯ จะเรียกเก็บค่าดูแลรักษาตามความเหมาะสม',
  'กรณีที่ลูกค้าไม่มารับตัวอย่างคืนภายในระยะเวลา 1 ปี ห้องปฏิบัติการขอสงวนสิทธิในการนำตัวอย่างขายทอดตลาด หรือดำเนินการอย่างใดอย่างหนึ่ง เพื่อเป็นการชดเชยค่าบริการและค่าดำเนินการต่างๆ',
  'หากลูกค้าได้รับความไม่สะดวกจากการใช้บริการฝ่ายบริการสอบเทียบ สามารถร้องเรียนข้อมูลได้ที่ โทรศัพท์ 038-937-519 ห้องปฏิบัติการขอขอบพระคุณและจะนำมาปรับปรุงให้ดียิ่งขึ้นต่อไป'];
const JB_PAPER_REPORTS=['CALIBRATION CERTIFICATE','LOOP TEST TRANSMITTER REPORT','RECORD CALIBRATION RESULT','INPUT TO OMNI FLOW COMPUTER (SUPPORT TECHNICAL DATA)','GAS METER CALIBRATION CERTIFICATE','CONFIGURATION (SUPPORT TECHNICAL DATA)','PRESSURE / TEMPERATURE CALIBRATION CERTIFICATE'];/* same order as JB_REPORTS */
const JB_OUT_COLS=[['mA',/ma\b|4\s*-\s*20/i],['Freq.',/freq|hz/i],['Pulse',/pulse/i],['Fieldbus',/hart|modbus|profibus|fieldbus|foundation/i],['None',/^\s*(none|-|ไม่มี)\s*$/i]];
const JB_MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function jbPrintHtml(j){
  const X='☑',O='☐';const box=b=>b?X:O;const tick=b=>b?'✓':'';const has=(l,x)=>(l||[]).includes(x);
  const dMon=k=>{const m=/^(\d{4})-(\d\d)-(\d\d)/.exec(k||'');return m?`${+m[3]}-${JB_MON[+m[2]-1]}-${m[1].slice(2)}`:''};
  const dShort=v=>{const d=v?new Date(v):null;return d&&!isNaN(d)?`${pad(d.getDate())}-${pad(d.getMonth()+1)}-${String(d.getFullYear()).slice(2)}`:''};
  const ln=(v,w)=>`<span class="ln"${w?` style="min-width:${w}"`:''}>${v?esc(v):'&nbsp;'}</span>`;
  const sizeTxt=s=>{s=String(s||'').trim();return s&&/^[\d./\s-]+$/.test(s)?s+'"':s};
  const items=j.items||[];const N=Math.max(8,items.length);
  const rows=Array.from({length:N},(_,i)=>{const it=items[i];if(!it)return `<tr class="r">${'<td></td>'.repeat(29)}</tr>`;
    const out=String(it.output||'');const w=it.witness||[];const rd=String(it.round||'');
    return `<tr class="r"><td class="c">${i+1}</td><td class="c">${esc(it.tag)}</td><td>${esc(it.kind==='ins'?['Instrument',it.plant?'Plant '+it.plant:''].filter(Boolean).join(' · '):it.product==='Flowmeter'?'':it.product)}</td><td class="c">${esc(it.type)}</td><td class="c">${esc(sizeTxt(it.size))}</td><td class="c">${esc(it.cls)}</td>
      ${JB_OUT_COLS.map(([,re])=>`<td class="c">${tick(re.test(out))}</td>`).join('')}
      <td class="c">${esc(it.range)}</td><td class="c">${esc(it.points)}</td><td class="c">${esc(it.acc)}</td><td class="c nw">${esc(it.interval)}</td><td class="c">${esc(String(it.method||'').replace(/\s*·.*$/,''))}</td>
      <td class="c">${tick(it.accr==='yes')}</td><td class="c">${tick(it.accr==='no')}</td>
      ${['customer','excise','wm','customs'].map(k=>`<td class="c">${tick(w.includes(k))}</td>`).join('')}<td class="c">${tick(!w.length)}</td><td class="c">${tick(w.includes('other'))}</td>
      <td class="c">${tick(/^Q/i.test(rd))}</td><td class="c">${tick(/^A/i.test(rd))}</td><td class="c nw">${esc(it.refer)}</td><td></td><td class="c" style="white-space:nowrap">${esc(it.jobNo||'')}</td></tr>`}).join('');/* JOB No. (v4.56.0); CAL.DATE still left for the lab */
  const v=(k,txt)=>`<span class="v">${txt}</span>`;
  const extra=[j.detail,j.note].filter(Boolean).join(' · ');
  const L=(x,cls)=>`<span class="ln l${cls?' '+cls:''}">${x?esc(x):'&nbsp;'}</span>`;/* a value on its line, left-aligned, as wide as its cell */
  const when=j.draft?'':j.bookedAt?jbWhen(j.bookedAt):'';
  /* v4.61.0 (user, 29 Nov 2026: "ปรับ layout ของ ใบรับคำร้องใหม่"; chose an A4 sheet in the middle of the screen · bigger text · a new head
     with the REQUEST No. box · balanced table + lower boxes): the same fields as the paper form, set in boxed sections with title bands.
     On screen the page is one A4 landscape sheet (.sheet, 297 mm) on a grey desk, shrunk to the window on small screens (--fit, set only
     in a top-level window — pdfExport's iframe resets .sheet); printing / PDF stay one page */
  const html=`<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(jbFileNo(j))} · FLS-F-018</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600;700&family=IBM+Plex+Mono:wght@600;700&display=swap">
<style>@page{size:A4 landscape;margin:7mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html{background:#d5dce6}body{margin:0;padding:12px 12px 28px;font:9px/1.3 "IBM Plex Sans Thai",Tahoma,sans-serif;color:#0b1b33}
.bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;max-width:297mm;margin:0 auto 10px;padding:8px 12px;background:#eef3fa;border-radius:8px;font-size:12px}.bar button{font:inherit;font-weight:600;padding:6px 14px;border-radius:6px;border:0;background:#1462d0;color:#fff;cursor:pointer}
.sheet{width:297mm;margin:0 auto;background:#fff;padding:7mm;box-shadow:0 3px 18px rgba(11,27,51,.22);zoom:var(--fit,1)}
b{font-weight:700}.mono{font-family:"IBM Plex Mono",monospace}
.ln{display:inline-block;border-bottom:1px solid #43536b;min-width:60px;padding:0 4px;text-align:center;line-height:1.3}.ln.l{text-align:left;display:block;min-width:0;min-height:12px}
.hd{display:grid;grid-template-columns:auto minmax(0,1fr) 92mm;gap:12px;align-items:center;padding-bottom:5px;border-bottom:2px solid #0b1b33}
.hl{display:flex;align-items:center;gap:10px}.hl .qr img,.hl img{max-height:46px}
.ht h1{font-size:21px;line-height:1.2;margin:0;font-weight:700}.ht p{margin:2px 0 0;font-size:9px;letter-spacing:.08em;color:#4a5b75;font-weight:600}
.rq{border:1.5px solid #0b1b33;border-radius:3px;padding:4px 9px 5px}.rq.draft{border-style:dashed}
.rq-top{display:flex;justify-content:space-between;font-size:8.4px;font-weight:700;color:#4a5b75;letter-spacing:.04em}
.rq-no{font:700 18px/1.25 "IBM Plex Mono",monospace;border-bottom:1px solid #43536b;margin:1px 0 4px}.rq-no i{font:italic 600 11.5px/1.9 "IBM Plex Sans Thai",sans-serif;color:#b45309}
.rq-g{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;align-items:end}.rq-g b{font-size:8.4px}
.dr{margin-top:4px;color:#b45309;font-weight:700;font-size:9px}
.sec{border:1px solid #0b1b33;margin-top:4px;break-inside:avoid}.sh{background:#e8eef7;border-bottom:1px solid #0b1b33;padding:2px 7px;font-weight:700;font-size:9.6px;display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.sh small{font-weight:400;font-size:8.4px;color:#4a5b75}.bd{padding:4px 8px}
.s1g{display:grid;grid-template-columns:minmax(0,1fr) 82mm}
table.f{width:100%;border-collapse:collapse}table.f th{font-weight:600;text-align:left;white-space:nowrap;padding:2.5px 4px 2.5px 8px;width:1%;color:#34496b;vertical-align:bottom}table.f td{padding:2.5px 6px;vertical-align:bottom}
.ck{display:flex;flex-wrap:wrap;gap:2px 16px}
.meth{border-left:1px solid #0b1b33;padding:4px 9px;font-size:8.6px}.meth b{display:block;margin-bottom:3px}.meth div{display:grid;grid-template-columns:66px 1fr;gap:1.5px 4px}
table.u{border-collapse:collapse;width:100%}table.u th,table.u td{border:1px solid #43536b;padding:1px 2px;font-size:8.2px;vertical-align:middle}
table.u tr>*:first-child{border-left:0}table.u tr>*:last-child{border-right:0}table.u thead tr:first-child>*{border-top:0}table.u tbody tr:last-child>td{border-bottom:0}
table.u th{font-weight:700;background:#f3f6fb;text-align:center;line-height:1.12;font-size:7.6px}table.u .vt{writing-mode:vertical-rl;transform:rotate(180deg);white-space:nowrap;padding:2px 0;height:36px;display:inline-block}
table.u td.c{text-align:center}table.u td.nw{white-space:nowrap}table.u tr.r td{height:15px;padding:0 3px}table.u tr.r:nth-child(even) td{background:#fafbfd}table.u th.t{width:15px}
.ex{display:flex;gap:8px;align-items:baseline;padding:3px 8px}.ex small{color:#4a5b75}.ex .ln{flex:1}
.low{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,.95fr) minmax(0,1.55fr);gap:6px;margin-top:5px}.low .sec{margin-top:0}
.low ul{list-style:none;margin:0;padding:0}.low li{margin:.5px 0;line-height:1.26}.low li.sub{padding-left:12px}
.chk{display:grid;grid-template-columns:auto minmax(0,1.3fr) auto minmax(0,.8fr) auto minmax(0,.7fr);gap:4px 6px;align-items:end;margin-top:5px}
.opt{display:grid;grid-template-columns:1fr 1fr;gap:0 14px}.opt>div>div+div{margin-top:4px}.opt h4{font-size:9px;margin:0 0 2px}.opt p{margin:1.5px 0;display:flex;gap:4px;align-items:baseline;flex-wrap:wrap}.opt .ln{min-width:56px}
.end{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:6px;margin-top:5px}.end .sec{margin-top:0}
.terms p{margin:1px 0;font-size:8px;line-height:1.28}
.sg{display:grid;grid-template-columns:1fr 1fr;height:calc(100% - 17px)}.sg>div{padding:4px 8px}.sg>div+div{border-left:1px solid #0b1b33}.sg b{display:block;margin-bottom:5px;font-size:9px}
.sg p{margin:6px 0;display:flex;gap:4px;align-items:baseline}.sg .ln{flex:1}
.pol{margin-top:5px;border:1px solid #0b1b33;padding:3px 9px;font-size:9.8px;font-weight:700;font-style:italic}
.ft{display:flex;justify-content:space-between;gap:16px;border:1px solid #0b1b33;border-top:0;padding:2px 9px;font-size:8px;color:#34496b}.ft span+span{margin-left:14px}
@media print{html{background:#fff;zoom:.91}body{padding:0}.bar{display:none}.sheet{width:auto;padding:0;box-shadow:none;zoom:1}}${typeof isoPageCss==='function'?isoPageCss('jobs'):''}</style>
<script>(function(){if(window.top!==window)return;function f(){var w=document.documentElement.clientWidth-24;document.documentElement.style.setProperty('--fit',w<1123?(w/1123).toFixed(3):'1')}f();addEventListener('resize',f)})()</script></head><body>
<div class="bar">${printBackHtml()}<button onclick="window.print()">พิมพ์ / บันทึกเป็น PDF</button><span>A4 แนวนอน · FLS-F-018-REV.12</span></div>
<div class="sheet">
<div class="hd"><div class="hl">${j.id?qrBlock(qrLink('job',j.id),[j.planNo||'รอ PN']):''/* QR opens this request (js/features/qr.js) */}${orgLogo(46)}</div>
 <div class="ht"><h1>ใบรับคำร้องขอรับบริการสอบเทียบ</h1><p>CALIBRATION SERVICE REQUEST FORM</p></div>
 <div class="rq${j.draft?' draft':''}"><div class="rq-top"><span>REQUEST No.</span><span>Page 1 of 1</span></div>
  <div class="rq-no">${j.planNo?esc(j.planNo):j.draft?'<i>ฉบับร่าง · ยังไม่ได้ส่งให้ Planner</i>':'<i>รอ Planner ออก PN</i>'}</div>
  <div class="rq-g"><b>CONTACT SALE</b>${L(j.sale)}<b>E-MAIL</b>${L(j.reqEmail)}</div>
</div></div>
<div class="sec"><div class="sh"><span>ส่วนที่ 1 · สำหรับ SALE ลงข้อมูล</span></div><div class="s1g"><table class="f"><tbody>
 <tr><th>ความต้องการงานสอบเทียบ</th><td colspan="5"><span class="ck"><span>${box(j.svcType==='inhouse')} In-house calibration (งานสอบเทียบในห้องปฏิบัติการ)</span><span>${box(j.svcType==='onsite')} On-site calibration (งานสอบเทียบนอกสถานที่)</span><span>${box(j.svcType==='mobile')} Mobile calibration (งานสอบเทียบเคลื่อนที่)</span></span></td></tr>
 <tr><th>บริษัท / Customer</th><td style="width:40%">${L(j.customer)}</td><th>ผู้ติดต่อ / Contact</th><td>${L(contactName(contactOf(j)))}</td><th>โทร / Tel</th><td style="width:13%">${L(contactPhones(contactOf(j)))}</td></tr>
 <tr><th>ที่อยู่ / Address</th><td colspan="3">${L([j.address,j.location?'สถานที่ '+j.location:''].filter(Boolean).join(' · '))}</td><th>Email</th><td>${L(j.email)}</td></tr>
 <tr><th>ชื่อ / ที่อยู่ใน Cert</th><td colspan="5"><span class="ck"><span>${box(j.certSame!==false)} ใช้ชื่อและที่อยู่เดียวกับที่ระบุด้านบน (As Above)</span><span>${box(j.certSame===false)} ระบุตามชื่อที่อยู่ด้านล่าง (เขียนด้วยตัวบรรจง) (As Specified below, Capital Letters)</span></span></td></tr>
 <tr><th>ชื่อใน Cert (As Specified)</th><td colspan="3">${L(j.certSame===false?[j.certName,j.certAddress].filter(Boolean).join(' · '):'')}</td><th>วันที่ / Date</th><td>${L(j.draft?dShort(new Date()):[dShort(j.bookedAt),j.bookedAt&&!isNaN(new Date(j.bookedAt))?pad(new Date(j.bookedAt).getHours())+':'+pad(new Date(j.bookedAt).getMinutes()):''].filter(Boolean).join(' '))}</td></tr>
 </tbody></table>
 <div class="meth"><b>วิธีการสอบเทียบ (ระบุโดยเจ้าหน้าที่ห้องปฏิบัติการสอบเทียบ เพื่อยืนยันวิธีการสอบเทียบให้ทราบ)</b><div><span>Flow Meter :</span><span>1. ISO 4185: 1980 COR 1 : 1993 (Weighing Method)</span><span></span><span>2. API Chapter 4 Section 5 2<sup>nd</sup> edition, May 2000 (Master meter Method)</span><span>Pressure :</span><span>3. Based on DKD-R6-1 edition 03/2014</span><span>Temperature :</span><span>4. Comparison Technique with standard thermometer</span></div></div></div></div>
<div class="sec"><div class="sh"><span>รายการเครื่องวัดและความต้องการที่จะสอบเทียบ · UUTs List and Calibration Requirements *</span><small>${items.length?`${items.length} เครื่อง`:''}</small></div>
<table class="u"><thead><tr><th rowspan="2" style="width:24px">ITEM</th><th rowspan="2" style="width:8.5%">TAG No.</th><th rowspan="2" style="width:7%">PRODUCT</th><th rowspan="2" style="width:7%">TYPE</th><th colspan="2">CONNECTION SIZE</th><th colspan="5">OUTPUT SIGNAL</th><th colspan="2">FLOWRATE CALIBRATION REQUIREMENT</th>
 <th rowspan="2" style="width:5%">ความถูกต้อง<br>(±) Accuracy</th><th rowspan="2" style="width:30px" title="คาบเวลา"><span class="vt">Interval</span></th><th rowspan="2" class="t"><span class="vt">Method **</span></th><th colspan="2">ISO/IEC 17025<br>ACCREDIT</th><th colspan="6">WITNESS *</th><th colspan="2">Round</th><th rowspan="2" style="width:7.5%">Refer Job No.</th><th rowspan="2" style="width:5.5%">CAL.DATE</th><th rowspan="2" style="width:8.5%">JOB No.</th></tr>
<tr><th style="width:3.5%">INCH</th><th style="width:3.5%">CLASS</th>${JB_OUT_COLS.map(([l])=>`<th class="t"><span class="vt">${l}</span></th>`).join('')}<th style="width:9%">FLOW RANGE</th><th style="width:14%">CALIBRATION POINT<br>(จุดสอบเทียบ)</th><th style="width:22px">YES</th><th style="width:22px">NO</th>${['Customer','Excise','W&amp;M','Customs','None','Other'].map(l=>`<th class="t"><span class="vt">${l}</span></th>`).join('')}<th style="width:16px">Q</th><th style="width:16px">A</th></tr></thead>
<tbody>${rows}</tbody></table>
<div class="ex" style="border-top:1px solid #0b1b33"><b>บันทึกเพิ่มเติม</b><small>(กรณีการสอบเทียบมีการเบี่ยงเบนจากคำขอ / ข้อตกลงกับลูกค้า)</small><span class="ln l">${esc(extra)||'&nbsp;'}</span></div></div>
<div class="low">
 <div class="sec"><div class="sh"><span>ส่วนที่ 2 · สำหรับเจ้าหน้าที่ห้องปฏิบัติการสอบเทียบ</span></div><div class="bd">
  <ul><li>${O} สามารถทำการสอบเทียบตามความต้องการของลูกค้าได้</li><li>${O} ไม่สามารถทำการสอบเทียบตามความต้องการของลูกค้าได้ · <u>เหตุผล / สาเหตุ</u></li>
   <li class="sub">${O} เครื่องมือไม่พร้อมอยู่ระหว่างส่งไปสอบเทียบภายนอก</li><li class="sub">${O} อยู่ระหว่างการปรับปรุงห้องปฏิบัติการสอบเทียบ</li><li class="sub">${O} วิธีการที่ลูกค้าต้องการไม่สอดคล้องกับวิธีของห้องปฏิบัติการ</li><li class="sub">${O} ค่าความไม่แน่นอนของการวัดสูงเกินกว่าที่ลูกค้ายอมรับได้</li><li class="sub">${O} อื่นๆ ระบุ ${ln('','120px')}</li></ul>
  <div class="chk"><span>ตรวจสอบโดย</span>${L('')}<span>ตำแหน่ง</span>${L('')}<span>วันที่</span>${L('')}</div></div></div>
 <div class="sec"><div class="sh"><span>REQUIRE REPORT</span><small>Within 7 day</small></div><div class="bd"><ul>${JB_PAPER_REPORTS.map((x,i)=>`<li>${box(has(j.reports,JB_REPORTS[i]))} ${x}</li>`).join('')}<li>${box(!!j.reportOther)} OTHER ${ln(j.reportOther||'','110px')}</li></ul></div></div>
 <div class="sec"><div class="sh"><span>ความต้องการเพิ่มเติม</span></div><div class="bd opt">
  <div><div><h4>MATERIAL &nbsp;<span style="font-weight:400">${box(j.materialBy==='flowlab')} BY FLOWLAB &nbsp;${box(j.materialBy==='customer')} BY CUSTOMER</span></h4>${JB_MATERIALS.map(x=>`<p>${box(has(j.materials,x))} ${x.toUpperCase()} ${ln('','56px')}</p>`).join('')}</div>
   <div><h4>LET FLOWLAB ADJUST TO METER</h4><p>${box(j.adjust==='accept')} ACCEPT &nbsp; ${box(j.adjust==='notaccept')} NOT ACCEPT</p><p>AS FOUND ${ln('','56px')} Point</p><p>POINTS ${ln(j.adjustPoints||'','56px')} <small>(Point cal ที่ต้องการปรับ)</small></p></div></div>
  <div><div><h4>DISCONNECT &amp; INSTALL</h4><p>${box(j.installBy==='flowlab')} BY FLOWLAB &nbsp;${box(j.installBy==='customer')} BY CUSTOMER</p><p>Disconnect ${ln(dMon(j.disconnectDate))} Time ${ln('','36px')}</p><p>Install ${ln(dMon(j.installDate))} Time ${ln('','36px')}</p></div>
   <div><h4>TRANSPORTATION / RECEIVE &amp; RETURN</h4><p>${box(j.transportBy==='flowlab')} BY FLOWLAB &nbsp;${box(j.transportBy==='customer')} BY CUSTOMER</p><p>Receive ${ln(dMon(j.receiveDate))} Time ${ln('','36px')}</p><p>Return ${ln(dMon(j.returnDate))} Time ${ln('','36px')}</p></div>
   <div><h4>HIGH PRESSURE FLOW METER</h4><p>${box(!j.highPressure)} No &nbsp; ${box(!!j.highPressure)} Yes : Item ${ln('','56px')}</p></div></div></div></div></div>
<div class="end">
 <div class="sec terms"><div class="sh"><span>เงื่อนไขและข้อตกลงงานบริการห้องปฏิบัติการสอบเทียบ บ.โฟลว์แล็บ แอนด์ เซอร์วิส จำกัด</span></div><div class="bd">${JB_TERMS.map((t,i)=>t?`<p>${i+1}) ${esc(t)}</p>`:'').join('')}</div></div>
 <div class="sec"><div class="sh"><span>รับ – ส่งเครื่อง</span></div><div class="sg"><div><b>METER RECEIVE</b><p>FLOWLAB SIGN ${ln('')}</p><p>DATE ${ln('')}</p><p>CUSTOMER SIGN ${ln('')}</p><p>DATE ${ln('')}</p></div><div><b>METER RETURN TO CUSTOMER</b><p>FLOWLAB SIGN ${ln('')}</p><p>DATE ${ln('')}</p><p>CUSTOMER SIGN ${ln('')}</p><p>DATE ${ln('')}</p></div></div></div></div>
<div class="pol">หมายเหตุ การสื่อสารนโยบาย : ห้องปฏิบัติการไม่รายงานความเป็นไปตามข้อกำหนด แต่จะอ้างอิงข้อมูลตามที่ลูกค้ากำหนดเพื่อใช้ในการ Adjustment</div>
<div class="ft"><span><span>FLOWLAB &amp; SERVICE CO.,LTD.</span><span>Tel. 08-6308-8838, 038-937-519</span><span>Website : www.flowlabservice.co.th</span></span><span>FLS-F-018-REV.12 · พิมพ์จากระบบ ${esc(jbWhen(new Date()))}</span></div>
</div></body></html>`;
  return html;
}
/* the booking box in a plan's view */
function jbPlanBox(t){
  const j=t&&t.jobId?jbById(t.jobId):null;if(!j)return '';
  return `<div class="jb-box${jbNeedsReview(j)?' rev':''}"><b>ใบรับคำร้อง ${esc(jbNo(j))}</b><span>รับคำร้อง ${esc(jbWhen(j.bookedAt))}${j.sale?' · Sale '+esc(j.sale):''}${j.acceptedAt?` · รับงาน ${esc(jbWhen(j.acceptedAt))}`:''}</span>${jbNeedsReview(j)?'<span class="bad">⚠ Sale แก้ไขใบรับคำร้อง · รอ Planner review</span>':''}<button type="button" class="btn sm" data-job-open="${esc(j.id)}">เปิดใบรับคำร้อง</button></div>`;
}
/* in-app notice (user chose "ในระบบอย่างเดียว"): the menu badge = bookings waiting for the Planner (to accept or to review) */
function jbBadge(){
  const b=$('#jobBadge');if(!b)return;const n=isPlanner()?S.jobs.filter(j=>j.state==='pending'||jbNeedsReview(j)).length:0;b.hidden=!n;b.textContent=n;
  const m=$('#jobBadgeM');if(m){m.hidden=!n;m.textContent=n}
}
/* ข้อมูลหลัก › KPI ใบรับคำร้องขอรับบริการสอบเทียบ */
function jobKpiSection(){
  const k=jbKpi();const dis=can('master')?'':' disabled';
  return {id:'jobkpi',title:'KPI ใบรับคำร้องขอรับบริการสอบเทียบ',sub:`ตอบรับ ${k.acceptDays} วัน · กระชั้น < ${k.urgentDays} วัน`,count:'KPI',
    desc:'เป้าหมายที่ใช้ตัดสถานะ Delay / On Process / Timely ของใบรับคำร้องขอรับบริการสอบเทียบ · นับเฉพาะวันทำงาน (จันทร์–เสาร์ ไม่รวมวันหยุดในข้อมูลหลัก)',
    body:`<div class="jb-kset"><label>Planner ต้องตอบรับ (ออก PN) ภายใน <input type="number" min="0" max="30" class="w-num" data-jbkpi="acceptDays" value="${k.acceptDays}"${dis}> วันทำงานหลัง Sale ส่งคำร้อง</label>
      <label>นับเป็น "คำร้องกระชั้น" เมื่อส่งล่วงหน้าน้อยกว่า <input type="number" min="0" max="60" class="w-num" data-jbkpi="urgentDays" value="${k.urgentDays}"${dis}> วันทำงาน</label>
      <p class="hint">ตัวอย่าง: ตั้ง 1 วัน แล้ว Sale ส่งคำร้องวันจันทร์ 10:00 น. Planner ต้องออก PN ภายในสิ้นวันอังคาร ถ้าเกินขึ้น Delay</p></div>`};
}

/* ---------- events ---------- */
document.addEventListener('click',e=>{
  const nw=e.target.closest('[data-job-new]');if(nw){openJob(null);return}
  const op=e.target.closest('[data-job-open]');if(op){openJob(op.dataset.jobOpen);return}
  const tb=e.target.closest('[data-jb-tab]');if(tb){S.jbF.tab=tb.dataset.jbTab;render();return}
  if(e.target.closest('[data-job-accept]')){acceptJob();return}
  const rv=e.target.closest('[data-job-review]');if(rv){reviewJob(rv.dataset.jobReview==='push');return}
  if(e.target.closest('[data-job-cancel]')){cancelJob();return}
  if(e.target.closest('[data-job-plan]')){planFromJob();return}
  const dl=e.target.closest('#jbDel');if(dl){deleteJob(dl);return}
  if(e.target.closest('[data-jb-close]'))$('#jbDlg').close();
  const pl=e.target.closest('#jbDlg [data-edit]');if(pl)$('#jbDlg').close();/* a plan in the list: the drawer opens (events.js) */
});
document.addEventListener('input',e=>{const t=e.target;if(t.id==='jb-q'){S.jbF.q=t.value;fillJobs();return}
  if(t.dataset&&t.dataset.jbit&&jbEdit){const [i,k]=t.dataset.jbit.split('|');if(jbEdit.items[i])jbEdit.items[i][k]=t.value}});
/* the meters of FLS-F-018: add / remove a row, witness boxes, a select (method / round), the "As above" cert switch */
document.addEventListener('click',e=>{
  if(!jbEdit)return;
  const ad=e.target.closest('[data-jbit-add]');if(ad){const ins=ad.dataset.jbitAdd==='ins';jbEdit.items.push({id:newId('u'),witness:[],kind:ins?'ins':'fm',product:ins?'Instrument':'Flowmeter'});$('#jbItems').innerHTML=jbItemsHtml();jbLineSync();const l=document.querySelectorAll('#jbItems [data-jbit$="|tag"]');if(l.length)l[l.length-1].focus();return}
  const del=e.target.closest('[data-jbit-del]');if(del){jbEdit.items.splice(Number(del.dataset.jbitDel),1);$('#jbItems').innerHTML=jbItemsHtml();jbLineSync();return}
  /* ออกเลข: the next JOB No. for this meter (its lab first) */
  const no=e.target.closest('[data-jbit-no]');if(no){const i=Number(no.dataset.jbitNo);const it=jbEdit.items[i];if(!it)return;
    if(!it.lab){jbErr(`เลือก Lab ของเครื่องที่ ${i+1} ก่อน แล้วระบบจะออก JOB No. ให้`);const s=document.querySelector(`[data-jbit="${i}|lab"]`);if(s)s.focus();return}
    jbErr('');it.jobNo='';it.jobNo=jbNextJobNo(it.lab);jbItemsRedraw(i);return}
  if(e.target.closest('#jbPrint')){const j=jbOnScreen();if(j)jbPrintForm(j)}
  const pb=e.target.closest('#jbPdf,#jbPdfAll');if(pb){const j=jbOnScreen();if(j)jbPdf(j,pb.id==='jbPdfAll',pb)}
});
document.addEventListener('change',e=>{const t=e.target;if(!jbEdit)return;
  if(t.dataset&&t.dataset.jbit){const [i,k]=t.dataset.jbit.split('|');const it=jbEdit.items[i];if(!it)return;it[k]=t.value;
    /* a lab picked: a new JOB No., or the lab part of the one there follows (v4.56.0) */
    if(k==='lab'&&t.value){it.jobNo=it.jobNo?jbJobNoLab(it.jobNo,t.value):jbNextJobNo(t.value);jbItemsRedraw(Number(i))}
    if(k==='jobNo'){it.jobNo=t.value.trim().toUpperCase();t.value=it.jobNo}
    /* Flow Meter ↔ Instrument: the default Product follows, the card shows that kind's fields, the request's line follows its meters */
    if(k==='kind'){if(t.value==='ins'&&(!it.product||it.product==='Flowmeter'))it.product='Instrument';if(t.value==='fm'&&(!it.product||it.product==='Instrument'))it.product='Flowmeter';jbItemsRedraw(Number(i));jbLineSync()}
    return}
  if(t.dataset&&t.dataset.jbitw){const [i,k]=t.dataset.jbitw.split('|');const it=jbEdit.items[i];if(it){const w=new Set(it.witness||[]);t.checked?w.add(k):w.delete(k);it.witness=[...w]}return}
  if(t.id==='jb-certSame'){const c=document.querySelector('#jbBody .jb-cert');if(c)c.hidden=t.checked}
});
document.addEventListener('change',e=>{
  if(e.target.id==='jb-mine'){S.jbF.mine=e.target.checked;fillJobs();return}
  if(e.target.id==='jb-ins'){S.jbF.ins=e.target.checked;fillJobs();return}
  const k=e.target.dataset&&e.target.dataset.jbkpi;
  if(k&&can('master')){const v=Math.max(0,Math.min(60,Math.floor(Number(e.target.value)||0)));saveCfg({jobKpi:Object.assign({},jbKpi(),{[k]:v})},'บันทึก KPI ใบรับคำร้องขอรับบริการสอบเทียบแล้ว')}
});
document.addEventListener('submit',e=>{if(e.target.id==='jbForm'){e.preventDefault();saveJob()}});
/* Enter in the PN box accepts the job instead of saving the form */
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.target.id==='jb-pn'||e.target.id==='jb-accNote')){e.preventDefault();acceptJob()}});
document.addEventListener('close',e=>{if(e.target&&e.target.id==='jbDlg'&&S.view==='jobs')render()},true);
