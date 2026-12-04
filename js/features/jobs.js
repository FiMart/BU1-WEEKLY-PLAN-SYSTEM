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
/* ความต้องการรับบริการ ticked, several at once (user, 1 Dec 2026: "แก้ให้ติ๊กได้หลายอัน"): svcType stays one text field, now a comma list
   in JB_SVC order ('inhouse', 'inhouse,onsite' …); an older single value reads the same */
const jbSvcList=v=>{const s=new Set(String(v||'').split(',').map(x=>x.trim()));return JB_SVC.map(x=>x[0]).filter(k=>s.has(k))};
const jbSvcHas=(j,k)=>jbSvcList(j&&j.svcType).includes(k);
const jbSvcSite=j=>jbSvcHas(j,'onsite')||jbSvcHas(j,'mobile');/* goes to the customer's site (Master Plan "ไปหน้างานด้วย") */
const JB_REPORTS=['Calibration certificate','Loop test transmitter report','Before calibration result','Input to flow computer (support technical data)','Gas meter calibration certificate','Configuration (support technical data)','Pressure / Temperature calibration certificate'];
const JB_METHODS=['1 · ISO 4185:1980 (Weighing Method)','2 · API Chapter 4 Section 5 (Master meter Method)','3 · DKD-R6-1 (Pressure)','4 · Comparison technique (Temperature)'];
/* v4.74.1 (user, 2 Dec 2026: "method 1 กับ 2 ให้อยู่ใน Flow Meter เหมือนเดิม แต่ 3 กับ 4 ย้ายไปอยู่ใน instrument"): the methods offered per meter kind;
   a value saved before that does not fit stays selectable on that meter */
const JB_METHOD_OF={fm:[1,2],ins:[3,4]};
const jbMethodOk=(kind,m)=>!m||JB_METHOD_OF[kind==='ins'?'ins':'fm'].includes(Number(m));
const JB_WITNESS=[['customer','Customer'],['excise','Excise'],['wm','W&M'],['customs','Customs'],['other','Other']];
const JB_MATERIALS=['Blind plate','Blind flange','Gasket'];
const JB_OUTPUTS=['4-20 mA','Pulse','Frequency','HART','Modbus','Profibus'];
const JB_BY={flowlab:'BY FLOWLAB',customer:'BY CUSTOMER'};
const jbItemText=it=>it&&it.kind==='ins'?[it.tag,'Instrument',it.type,it.plant?'Plant '+it.plant:'',it.range].filter(Boolean).join(' · ')
  :[it.tag,it.product,it.type,it.size?it.size+'"':'',it.cls?'Class '+it.cls:'',it.range].filter(Boolean).join(' · ');
const JB_LABEL={workYear:'ปีที่ทำงาน',svcType:'ความต้องการรับบริการ',customer:'ลูกค้า',customerTh:'ลูกค้า (ภาษาไทย)',address:'ที่อยู่',location:'สถานที่',contact:'ผู้ติดต่อ',contactTel:'เบอร์ติดต่อ',email:'Email',reqEmail:'E-mail ผู้ขอ (หัวใบ)',certSame:'ใบ Cert ใช้ข้อมูลเดียวกับลูกค้า',certName:'ชื่อบริษัทในใบ Cert',certAddress:'ที่อยู่ในใบ Cert',
  sale:'Sale',jobType:'หัวข้องาน',jobTypeOther:'หัวข้องาน (อื่นๆ)',line:'สายงาน',items:'รายการเครื่อง (UUT)',reports:'Require report',reportOther:'Require report (อื่นๆ)',materialBy:'Material',materials:'Material ที่ใช้',
  adjust:'Left FLOWLAB adjust to meter',adjustPoints:'จุดที่ปรับ (As found)',materialNote:'หมายเหตุ Material',adjustNote:'หมายเหตุ Left FLOWLAB adjust',installNote:'หมายเหตุ Disconnect & Install',transportNote:'หมายเหตุ Transportation',highPressure:'High Pressure Flow meter',installBy:'Disconnect & Install',disconnectDate:'วันที่ถอด',installDate:'วันที่ติดตั้ง',
  transportBy:'Transportation',receiveDate:'วันที่รับเครื่อง',returnDate:'วันที่ส่งคืน',receiveTime:'เวลารับเครื่อง',returnTime:'เวลาส่งคืน',transportCargo:'ของที่ขน / ขนาด (รถ GA)',
  wantFrom:'วันที่ลูกค้าต้องการ',wantTo:'ถึงวันที่',period:'ช่วงเวลา',teamNeed:'จำนวนคนที่ใช้',qty:'จำนวนเครื่อง / จุด',poNo:'เลขที่ PO / ใบเสนอราคา',detail:'หมายเหตุเพิ่มเติม',note:'รายละเอียดงานถึง Planner',urgent:'งานด่วน'};
const JB_FIELDS=Object.keys(JB_LABEL);
/* internal notes under ความต้องการเพิ่มเติม (v4.90.1): not printed, so a change after the PN asks no Planner review */
const JB_NO_REVIEW=new Set(['materialNote','adjustNote','installNote','transportNote']);
const JB_SHARED=['customer','location','contact','contactTel','sale'];
/* Calibration interval choices (v4.89.6, user: "ให้ใส่ช่วงระยะเวลา 2 เดือน, 4 เดือน, 1 ปี, 2 ปี หรือมีแนะนำเพิ่มเติมไหม"; chose 8 values +
   อื่นๆ typed). Still one text field (same stored text); jbIvCanon reads "12 เดือน" / "2 years" / "6m" as the list spelling, other text stays as typed */
const JB_INTERVALS=['1 เดือน','2 เดือน','3 เดือน','4 เดือน','6 เดือน','1 ปี','2 ปี','3 ปี'];
function jbIvCanon(v){const s=String(v==null?'':v).trim();if(!s)return '';
  const m=/^(\d+)\s*(เดือน|ด\.|months?|mths?|mo|m|ปี|years?|yrs?|y)\.?$/i.exec(s);if(!m)return s;
  const n=+m[1];const t=/^(ปี|y)/i.test(m[2])?n+' ปี':n%12===0?(n/12)+' ปี':n+' เดือน';return JB_INTERVALS.includes(t)?t:s}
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
   JB<YY>-<LAB1 | LAB3 | LAB3.1 … | INS7>-<NNNN>. Since v4.71.0 the number is issued by "เปิด JOB" (see jbOpenWho); picking a lab only
   changes the lab part of a number already there; the
   number continues from the highest of the year in every request, so typing the first one by hand (e.g. JB26-LAB3-1112) sets the start. */
const JB_JOBNO_RE=/^JB(\d{2})-([A-Z0-9.]+)-(\d{4,})$/;
/* the Lab part of a JOB No.: 3.1 → LAB3.1 · Ins.7 → INS7 · Ins.V → INSV · Mob.LG → MOBLG (v4.94.0: Ins / Mob letters upper-cased,
   other characters dropped so the number still fits JB_JOBNO_RE) */
const jbLabCode=l=>{l=String(l||'').trim();if(!l)return '';const m=/^(ins|mob)\.?\s*(.*)$/i.exec(l);const tail=s=>s.replace(/[^A-Za-z0-9.]/g,'').toUpperCase();
  return m?m[1].toUpperCase()+tail(m[2]):'LAB'+tail(l)};
/* a typed / imported Lab (LAB3, Lab 3.1, INS7, ins.v, MOBLG) → the list's spelling, else the text without a leading "Lab" */
const labCanon=v=>{v=String(v||'').trim();if(!v)return '';const k=v.toUpperCase().replace(/\s+/g,'');
  return CAL_LABS.find(l=>jbLabCode(l)===k||l.toUpperCase().replace(/\s+/g,'')===k||'LAB'+l.toUpperCase()===k)||v.replace(/^lab\s*/i,'')};
function jbNextJobNo(lab){
  const yy=String(new Date().getFullYear()).slice(2);
  const all=S.jobs.flatMap(j=>(j.items||[]).map(it=>it.jobNo)).concat((typeof jbEdit!=='undefined'&&jbEdit?jbEdit.items:[]).map(it=>it.jobNo));
  const max=all.map(x=>{const m=JB_JOBNO_RE.exec(String(x||'').trim().toUpperCase());return m&&m[1]===yy?Number(m[3]):0}).reduce((a,b)=>Math.max(a,b),0);
  return `JB${yy}-${jbLabCode(lab)}-${String(max+1).padStart(4,'0')}`;
}
/* a JOB No. with its lab part changed to a new lab (the number stays) */
const jbJobNoLab=(no,lab)=>{const m=JB_JOBNO_RE.exec(String(no||'').trim().toUpperCase());return m?`JB${m[1]}-${jbLabCode(lab)}-${m[3]}`:no};/* copied to the plans made from it when the Planner accepts a change */
const JB_STATE={draft:{th:'ฉบับร่าง',c:'#64748b'},pending:{th:'รอ Planner รับงาน',c:'var(--warn)'},accepted:{th:'รับงานแล้ว',c:'var(--good)'},cancelled:{th:'ยกเลิก',c:'var(--muted)'}};
const jbKpi=()=>Object.assign({acceptDays:1,urgentDays:3},(S.cfg&&S.cfg.jobKpi)||{});
const isPlanner=()=>can('master');/* ผู้ดูแลระบบ / ผู้วางแผน */
const canBook=()=>can('edit');
/* ---------- เปิด JOB (v4.71.0; user, 1 Dec 2026: "ต้องเปิด job ของ flow meter แต่ละตัวก่อนและมีบางครั้งที่ sale มาขอเปิดเลข job no. ก่อน
   แต่งานยังไม่ถึงวันที่จะต้องทำ"; chose: a "เปิด JOB" button per meter (picking a Lab no longer issues a number) · Planner + Engineer / Lab
   open · Sale asks "ขอเปิดก่อนกำหนด" → the Planner approves · the number's year = the year it is opened).
   Item fields (inside the request's items, like lab / jobNo): jobOpen {at, by, early, why, reqBy, src} = who opened it and whether it was
   before the meter's date; jobReq {at, by, why, st wait | ok | no, ansAt, ansBy, ans} = an early opening asked for.
   Due date of a meter = the earliest of วันที่รับเครื่อง (receiveDate), an Instrument's Remove / Cal date and วันที่ลูกค้าต้องการ.
   Planner: opens any time (before the date = "เปิดก่อนกำหนด"). Engineer: from the due date; before it they ask like Sale. ---------- */
const jbCanOpen=()=>isPlanner()||S.level==='engineer';
/* who may accept a request (v4.79.0, user 3 Dec 2026: Planner หรือ Engineer Lab กดรับงาน): the Planner, or a level-engineer account whose staff
   record (ข้อมูลหลัก › พนักงาน, bound by e-mail or the same name: mrMe / ntfMeStaff) is in ทีม Lab or All Team */
function jbLabEng(){if(S.level!=='engineer')return false;const id=typeof labMe==='function'?labMe():'';const s=id&&staffById(id);return !!s&&['lab','all'].includes(teamOf(s))}
const jbCanAccept=()=>isPlanner()||jbLabEng();
const JB_YMD=/^\d{4}-\d{2}-\d{2}$/;
function jbItemDue(j,it){const ins=it&&jbItemKind(it,j||{})==='ins';
  return [j&&j.receiveDate,ins?it.remove:'',ins?it.cal:'',j&&j.wantFrom].filter(d=>JB_YMD.test(String(d||''))).sort()[0]||''}
const jbIsDue=(j,it)=>{const d=jbItemDue(j,it);return !d||d<=ymd(new Date())};
const jbReqWait=it=>!!(it&&it.jobReq&&it.jobReq.st==='wait'&&!String(it.jobNo||'').trim());
const jbReqN=j=>(j.items||[]).filter(jbReqWait).length;
/* what this person may do for a meter without a number: open (due) · early (Planner, before the date) · ask · wait (due, not theirs) · '' */
function jbOpenWho(j,it){if(j&&j.state==='draft')return '';/* ฉบับร่าง: JOB No. only after it is sent (v4.91.0) */const due=jbIsDue(j,it);
  if(jbCanOpen()&&(due||isPlanner()))return due?'open':'early';
  if(!canBook())return '';return due?'wait':'ask'}
const jbWhoShort=e=>String(e||'').split('@')[0];
const jbOpenTxt=o=>o?`${o.early?'เปิดก่อนกำหนด · ':''}${o.at?jbWhen(o.at):''}${o.by?' โดย '+jbWhoShort(o.by):''}${o.reqBy?` · ขอโดย ${jbWhoShort(o.reqBy)}`:''}${o.why?' · '+o.why:''}`:'';
/* a JOB No. written outside the request (Master Plan, Weekly Cal / Ins): the same rule. → {ok, open} or {err} */
function jbJobNoGate(pn,tag,kind,v,prev){
  v=String(v||'').trim().toUpperCase();const pv=String(prev||'').trim().toUpperCase();if(v===pv)return {ok:true};
  if(!jbCanOpen())return {err:v?'เปิด JOB No. ได้เฉพาะ Planner / Engineer (Lab) · Sale กด "ขอเปิดก่อนกำหนด" ที่เครื่องในใบรับคำร้อง':'ล้าง JOB No. ได้เฉพาะ Planner / Engineer (Lab)'};
  if(!v)return {ok:true};
  const P=String(pn||'').trim().toUpperCase(),key=mdKey(tag||'');
  const j=P?S.jobs.find(x=>x.state!=='cancelled'&&String(x.planNo||'').toUpperCase()===P):null;
  const it=j&&(j.items||[]).find(x=>mdKey(x.tag)===key&&jbItemKind(x,j)===(kind==='ins'?'ins':'fm'));
  if(!it||String(it.jobNo||'').trim())return {ok:true};
  const due=jbIsDue(j,it);
  if(!due&&!isPlanner())return {err:`เครื่อง ${tag||''} ยังไม่ถึงกำหนด (${fmtDay(jbItemDue(j,it))}) · ให้ Planner เปิดก่อนกำหนด หรือกด "ขอเปิดก่อนกำหนด" ในใบรับคำร้อง`};
  return {ok:true,open:{at:new Date().toISOString(),by:S.me||null,early:!due,src:'sheet'}};
}
const jbById=id=>S.jobs.find(j=>j.id===id)||null;
/* เลขที่คำร้อง = the PN No. (user, 27 Nov 2026: "แก้ไขตรงเลขที่คำร้อง ให้ใช้ PN NO. แทน"; chose only the Planner issues it): "รอ PN" until
   the Planner accepts. The JB-YY-MMNNN jobNo is still made and stored (search, QR, ISO history) but no longer shown as the number. */
const jbNo=j=>j&&j.planNo?j.planNo:j&&j.state==='draft'?'ฉบับร่าง':'รอ PN';
/* ฉบับร่าง (v4.91.0, user: "อยากให้ใบคำร้องกรอกไปก่อน แล้วก็มีทำเป็น Draft ไว้ก่อนได้"; chose the creator + Planner see it · at least one customer
   name · a ฉบับร่าง tab · delete · ask to keep a draft when closing · a notice for a draft left > 3 days). state 'draft' = not sent: no PN,
   no JB number, not in Master Plan, not waiting for the Planner, no notices to others. ส่ง turns it into a new pending request */
const JB_DRAFT_OLD=3;/* days without an edit before the creator is reminded */
const jbIsDraft=j=>!!j&&j.state==='draft';
function jbDraftMine(j){if(!jbIsDraft(j))return false;if(isPlanner())return true;const me=norm(S.me||'');
  return (!!me&&norm(j.createdBy||'')===me)||(!!(S.account&&S.account.name)&&!!j.sale&&mdKey(j.sale)===mdKey(S.account.name))}
const jbSeen=j=>!jbIsDraft(j)||jbDraftMine(j);/* other people's drafts stay out of every list */
/* Flow Meter only since 16 Oct 2026 (user: "ใบจองงาน ให้เน้นไปที่ flow meter เป็นหลัก"; chose Flow Meter only): new requests are line fm,
   no line choice; Instrument requests made before stay readable but are left out of the list, the tiles and the KPI unless asked for */
const jbIsIns=j=>!!j&&j.line==='ins';
/* every request is listed again since v4.55.0 (user, 27 Nov 2026: Master Plan · Instrument makes Instrument requests "แสดงในรายการ") */
const jbFmJobs=()=>S.jobs.filter(jbSeen);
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
/* PN-YY-NNNN (user, 1 Dec 2026: "เพิ่มการกรอกว่างานทำปีไหน และให้รันเลข PN-xx(ปีที่ทำงาน)-xxxx อัตโนมัติ"; chose issued when Sale sends ·
   0001 again for each work year, counting only numbers of this form — the older PN-YY-MMNNN are 5 digits and never collide).
   year = 'YYYY', a 'YYYY-MM-DD' date, or nothing (this year). Seen = plans loaded so far + every request + the Master Plan month open. */
const jbYearOf=v=>/^\d{4}/.test(String(v||''))?String(v).slice(0,4):String(new Date().getFullYear());
function nextPlanNo(year){
  const pre=`PN-${jbYearOf(year).slice(-2)}-`;const re=new RegExp('^'+pre+'(\\d{4})$');
  const nos=S.tasks.concat([...known.values()],ALL.data||[]).map(t=>t&&t.planNo).concat(S.jobs.map(j=>j.planNo),(S.mpRows||[]).map(r=>r.reqNo));
  const max=nos.map(x=>re.exec(String(x||'').trim().toUpperCase())).filter(Boolean).map(m=>Number(m[1])).reduce((a,b)=>Math.max(a,b),0);
  return pre+String(max+1).padStart(4,'0');
}
const jbPnYear=pn=>{const m=/^PN-(\d{2})-/.exec(String(pn||''));return m?m[1]:''};

/* ---------- page ---------- */
const JB_TABS=[['open','ต้องดำเนินการ'],['draft','ฉบับร่าง'],['pending','รอรับงาน'],['review','รอ review'],['noplan','รอลงแผน'],['planned','ลงแผนแล้ว'],['cancelled','ยกเลิก'],['all','ทั้งหมด']];
function jbTabOf(j){if(j.state==='draft')return 'draft';if(j.state==='cancelled')return 'cancelled';if(j.state==='pending')return 'pending';if(jbNeedsReview(j))return 'review';return jbPlans(j).length?'planned':'noplan'}
function jbMatch(j,tab){const t=jbTabOf(j);return tab==='all'?t!=='draft'/* drafts only in their own tab */:(tab==='open'?t==='pending'||t==='review'||t==='noplan'||(t!=='cancelled'&&jbReqN(j)>0)/* ขอเปิด JOB ก่อนกำหนด (v4.71.0) */:t===tab)}
function jbFiltered(){
  const q=norm(S.jbF.q);const me=String(S.me||'').toLowerCase();
  return jbFmJobs().filter(j=>jbMatch(j,S.jbF.tab)&&(!S.jbF.mine||String(j.bookedBy||j.createdBy||'').toLowerCase()===me)
      &&(!q||norm([j.jobNo,j.planNo,j.customer,j.customerTh,j.location,j.sale,j.detail,j.note,j.poNo,jbTypeName(j),(j.items||[]).map(it=>[it.tag,it.jobNo].join(' ')).join(' ')].join(' ')).includes(q)))
    .sort((a,b)=>String(b.bookedAt||b.updatedAt||'').localeCompare(String(a.bookedAt||a.updatedAt||'')));
}
const jbTypeName=j=>j.jobType==='other'?(j.jobTypeOther||'อื่นๆ'):((jobTypes().find(t=>t.id===j.jobType)||{}).name||j.jobType||'—');
const jbWant=j=>j.wantFrom?(j.wantTo&&j.wantTo>j.wantFrom?`${fmtDay(j.wantFrom)} – ${fmtDay(j.wantTo)}`:fmtDay(j.wantFrom)):'—';
const jbStatePill=j=>{const s=JB_STATE[j.state]||JB_STATE.pending;return `<span class="ncr-st" style="--c:${s.c}">${esc(s.th)}</span>`};
/* ---------- the request's road (v4.70.0 redesign, user 1 Dec 2026: "จัด Design หน้าใบรับคำร้องใหม่หมดจด"; chose cards + the road on the list,
   a full-screen form with a section menu + summary on the right, the meters as a compact table that opens per row).
   jbPath(j) = the five steps every request walks: ส่งคำร้อง → รับงาน → Master Plan → ลงแผน → Lab; st done | now | late | skip | '' */
const jbSvcShort={inhouse:'In-house',onsite:'On-site',mobile:'Mobile'};
function jbPath(j,plans){
  const ps=(plans||jbPlans(j)).filter(t=>t.status!=='cancelled'&&!t.jobTrip/* รถ GA รับ / ส่งคืน is not a work plan */);const items=(j.items||[]).filter(it=>String(it.tag||'').trim());const cx=j.state==='cancelled';
  const who=b=>b?String(b).split('@')[0]:'';const af=acceptFlow(j);
  const lab=(S.lab||[]).filter(r=>r.jobId===j.id);const qc=(S.checks||[]).filter(c=>c.form==='qc'&&c.jobId===j.id&&c.state!=='rejected');
  const labDone=items.length&&items.every(it=>lab.some(r=>r.itemId===it.id&&r.steps&&r.steps.ret&&r.steps.ret.at));
  const site=jbSvcSite(j),inh=jbSvcHas(j,'inhouse');
  /* the lab's progress counted per meter (v4.75.0, lab.js labJobProg): รับ / Cal / Report / ส่งคืน x of n */
  const lp=typeof labJobProg==='function'&&!cx?labJobProg(j.id):null;
  const labStep=lp&&lp.n?{k:'lab',l:'Lab',st:lp.done?'done':lp.c.recv||lp.ms.some(m=>m.c)?(lp.late?'late':'now'):'',
      n:`${lp.done?'ส่งคืนครบ · ':lp.ready?'พร้อมส่งคืน · ':''}รับ ${lp.c.recv}/${lp.n} · Cal ${lp.c.cal}/${lp.n} · Report ${lp.c.rep}/${lp.n} · ส่งคืน ${lp.c.ret}/${lp.n}${lp.fail?` · FAIL ${lp.fail}`:''}`}:null;
  return [
    {k:'send',l:'ส่งคำร้อง',st:'done',n:`${jbWhen(j.bookedAt)}${who(j.bookedBy)?' · '+who(j.bookedBy):''}`},
    {k:'acc',l:'รับงาน',st:cx?'':j.state==='accepted'?'done':af&&af[0]==='delay'?'late':'now',n:j.acceptedAt?`${jbWhen(j.acceptedAt)}${who(j.acceptedBy)?' · '+who(j.acceptedBy):''}`:cx?'ยกเลิกแล้ว':'รอ Planner',f:af},
    {k:'mp',l:'Master Plan',st:cx||!j.planNo||!items.length?'':typeof mpInOpen==='function'&&mpInOpen(j)?'now':'done',n:!j.planNo?'รอเลข PN':!items.length?'ยังไม่มีเครื่อง':typeof mpInOpen==='function'&&mpInOpen(j)?'เข้าแล้ว · รอรับทราบ':`ลงเดือน ${j.wantFrom?TH_MON[parseD(j.wantFrom).getMonth()]:'—'}`},
    {k:'plan',l:'ลงแผน',st:cx?'':ps.length?'done':!site?'skip':j.state==='accepted'?(j.wantFrom&&j.wantFrom<ymd(new Date())?'late':'now'):'',n:ps.length?`${ps.length} แผน`:!site?'In-house · ไม่ต้องไปหน้างาน':'ยังไม่ลงแผน'},
    labStep||{k:'lab',l:'Lab',st:cx?'':labDone?'done':lab.length||qc.length?'now':!inh&&!items.some(it=>it.lab)?'skip':'',n:labDone?'ส่งคืนครบ':lab.length||qc.length?`กำลังทำ ${Math.max(lab.length,qc.length)} เครื่อง`:!inh&&!items.some(it=>it.lab)?'ไม่มีงาน Lab':'ยังไม่เข้า Lab'}];
}
/* the lab chip on a request card (v4.75.0): what Sale needs to answer the customer */
function jbLabChip(j){const lp=j.state!=='cancelled'&&typeof labJobProg==='function'?labJobProg(j.id):null;if(!lp||!lp.n||!(lp.c.recv||lp.ms.some(m=>m.c)))return '';
  const t=lp.done?'ส่งคืนครบ':lp.ready?'พร้อมส่งคืน':`Lab · Cal ${lp.c.cal}/${lp.n}`;
  return `<span class="c lab${lp.ready||lp.done?' ok':lp.late?' bad':''}" title="${esc(`รับ ${lp.c.recv}/${lp.n} · Cal ${lp.c.cal}/${lp.n} · Report ${lp.c.rep}/${lp.n} · ส่งคืน ${lp.c.ret}/${lp.n}`)}">${esc(t)}</span>`}
const jbPathHtml=(j,ps,cls)=>`<ol class="jb-path ${cls||''}" aria-label="เส้นทางงาน">${jbPath(j,ps).map(s=>`<li class="${s.st||'todo'}" title="${esc(s.l+' · '+s.n)}"><i aria-hidden="true"></i><span>${esc(s.l)}</span>${cls==='v'?`<small>${esc(s.n)}</small>${s.f?flowChip(s.f):''}`:''}</li>`).join('')}</ol>`;
const jbKinds=j=>{const l=(j.items||[]).filter(it=>String(it.tag||'').trim());return {fm:l.filter(it=>jbItemKind(it,j)==='fm').length,ins:l.filter(it=>jbItemKind(it,j)==='ins').length,jn:l.filter(it=>it.jobNo).length,n:l.length}};
/* a draft's card (v4.91.0): no road / flow — what is filled so far, when it was last touched, ส่ง / ลบ in the form */
function jbDraftCard(j){
  const k=jbKinds(j);const age=Math.floor((Date.now()-new Date(j.updatedAt||j.createdAt||Date.now()))/864e5);const s=JB_STATE.draft;
  const miss=jbMissing(j,j.items||[]).length;
  return `<article class="jbl-card st-draft${age>JB_DRAFT_OLD?' old':''}" data-job-open="${esc(j.id)}" tabindex="0" role="button" aria-label="${esc(`ฉบับร่าง ${j.customer||j.customerTh||''}`)}" style="--c:${s.c}">
    <header><b class="jbl-pn none">ฉบับร่าง</b>${jbStatePill(j)}<span class="grow"></span><span class="c ${miss?'bad':'ok'}">${miss?`ยังขาด ${miss} ช่อง`:'พร้อมส่ง'}</span></header>
    <div class="jbl-cust jbl-cust1"><b title="${esc(j.customer||'')}">${esc(j.customer||'—')}</b>${j.customerTh?`<span title="${esc(j.customerTh)}">${esc(j.customerTh)}</span>`:''}${j.location?`<span class="loc" title="${esc(j.location)}">📍 ${esc(j.location)}</span>`:''}</div>
    <div class="jbl-chips">${jbSvcList(j.svcType).length?`<span class="c svc">${jbSvcList(j.svcType).map(x=>esc(jbSvcShort[x])).join(' + ')}</span>`:''}${k.fm?`<span class="c fm">Flow Meter ${k.fm}</span>`:''}${k.ins?`<span class="c ins">Instrument ${k.ins}</span>`:''}${!k.n?'<span class="c none">ยังไม่มีเครื่อง</span>':''}</div>
    <dl class="jbl-info"><div><dt>ลูกค้าต้องการ</dt><dd>${esc(jbWant(j))}</dd></div><div><dt>Sale</dt><dd>${esc(j.sale||'—')}</dd></div><div><dt>แก้ล่าสุด</dt><dd>${esc(j.updatedAt?fmtShort(new Date(j.updatedAt)):'—')}${age>JB_DRAFT_OLD?`<small class="bad">ค้าง ${age} วัน</small>`:''}</dd></div></dl>
    <footer class="jbl-draft"><span>ยังไม่ส่ง · ${esc(String(j.createdBy||'').split('@')[0]||'—')}</span><span>เปิดแล้วกด "ส่งใบรับคำร้อง" เมื่อพร้อม</span></footer></article>`;
}
function jbCard(j){
  if(jbIsDraft(j))return jbDraftCard(j);
  const ps=jbPlans(j);const lead=jbLead(j);const k=jbKinds(j);const s=JB_STATE[j.state]||JB_STATE.pending;
  const acc=j.state==='pending'&&jbCanAccept();/* รับงาน straight from the card (v4.85.0) */
  return `<article class="jbl-card st-${esc(j.state||'pending')}${jbUrgent(j)?' urg':''}${acc?' can-acc':''}" data-job-open="${esc(j.id)}" tabindex="0" role="button" aria-label="${esc(`${jbNo(j)} ${j.customer||''} ${s.th}`)}" style="--c:${s.c}">
    <header><b class="jbl-pn mono${j.planNo?'':' none'}">${esc(jbNo(j))}</b>${jbStatePill(j)}${jbNeedsReview(j)?'<span class="jb-rev">รอ review</span>':''}<span class="grow"></span>${flowChip(jobFlow(j,ps))}</header>
    <div class="jbl-cust jbl-cust1"><b title="${esc(j.customer||'')}">${esc(j.customer||'—')}</b>${j.customerTh?`<span title="${esc(j.customerTh)}">${esc(j.customerTh)}</span>`:''}${j.location?`<span class="loc" title="${esc(j.location)}">📍 ${esc(j.location)}</span>`:''}</div>
    <div class="jbl-chips">${jbSvcList(j.svcType).length?`<span class="c svc">${jbSvcList(j.svcType).map(x=>esc(jbSvcShort[x])).join(' + ')}</span>`:''}${k.fm?`<span class="c fm">Flow Meter ${k.fm}</span>`:''}${k.ins?`<span class="c ins">Instrument ${k.ins}</span>`:''}${!k.n?'<span class="c none">ยังไม่มีเครื่อง</span>':''}${k.n&&k.jn?`<span class="c jn">JOB No. ${k.jn}/${k.n}</span>`:''}${jbLabChip(j)}${j.state!=='cancelled'&&jbReqN(j)?`<span class="c jreq" title="Sale ขอเปิด JOB No. ก่อนกำหนด · รอ Planner อนุมัติ">ขอเปิด JOB ${jbReqN(j)}</span>`:''}${j.src==='mp'?'<span class="c mp">จาก Master Plan</span>':''}${jbUrgent(j)?'<span class="jb-urgent">ด่วน</span>':''}</div>
    <dl class="jbl-info"><div><dt>ลูกค้าต้องการ</dt><dd>${esc(jbWant(j))}${lead!=null?`<small class="${jbShort(j)?'bad':''}">${lead<0?'ส่งหลังวันงาน':`ล่วงหน้า ${lead} วันทำงาน`}</small>`:''}</dd></div><div><dt>Sale</dt><dd class="one" title="${esc(j.sale||'')}">${esc(j.sale||'—')}</dd></div><div><dt>รับคำร้อง</dt><dd>${esc(j.bookedAt?fmtShort(new Date(j.bookedAt)):'—')}</dd></div></dl>
    ${jbPathHtml(j,ps)}
    ${j.detail?`<p class="jbl-det" title="${esc(j.detail)}">${esc(j.detail)}</p>`:''}
    ${j.note?`<p class="jb-pnote" title="${esc('รายละเอียดงานถึง Planner (ไม่พิมพ์ลงใบ)\n'+j.note)}"><b>ถึง Planner:</b> ${esc(j.note)}</p>`:''}
    ${acc?`<footer class="jbl-acc"><span>รอ${isPlanner()?' Planner':'คุณ'}รับงาน · ${esc((acceptFlow(j)||[])[1]||'')}</span><button type="button" class="btn primary sm" data-jb-qacc="${esc(j.id)}" aria-label="${esc(`รับงาน ${jbNo(j)} ${j.customer||''}`)}">✓ รับงาน</button></footer>`:''}</article>`;
}
function fillJobs(){
  const box=$('#jbCards');if(!box)return;const list=jbFiltered();
  box.innerHTML=list.map(jbCard).join('')||`<div class="jbl-empty"><b>${S.jobs.length?'ไม่พบใบรับคำร้องที่ตรงกับตัวกรอง':'ยังไม่มีใบรับคำร้อง'}</b><span>${S.jobs.length?'ลองเปลี่ยนแท็บสถานะหรือคำค้น':'Sale กด "+ ใบรับคำร้องใหม่" เพื่อส่งงาน · ระบบออกเลข PN และส่งเครื่องเข้า Master Plan ให้'}</span></div>`;
  const c=$('#jbCount');if(c)c.textContent=`${list.length} ใบ`;
}
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.classList&&e.target.classList.contains('jbl-card')){e.preventDefault();openJob(e.target.dataset.jobOpen)}});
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
  const pct=v=>v==null?'—':v+'%';const view=S.jbF.view==='kpi'?'kpi':'list';
  const n=id=>id==='all'?FM.filter(j=>!jbIsDraft(j)).length:id==='open'?cnt('pending')+cnt('review')+cnt('noplan'):cnt(id);
  const warn={pending:late?`Delay ${late}`:'',review:cnt('review')?'ต้องตรวจ':''};
  return `<div class="jbl">
    <section class="jbl-bar">
      <div class="jbl-stats" role="tablist" aria-label="สถานะใบรับคำร้อง">${JB_TABS.map(([id,l])=>`<button type="button" role="tab" class="jbl-st s-${id}${n(id)&&(id==='pending'&&late||id==='review')?' alert':''}" data-jb-tab="${id}" aria-selected="${S.jbF.tab===id}"><b>${n(id)}</b><span>${l}</span>${warn[id]?`<small>${esc(warn[id])}</small>`:''}</button>`).join('')}</div>
      <div class="jbl-tools">
        <label class="jbl-q"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg><input type="search" id="jb-q" placeholder="ค้นหา PN · ลูกค้า · สถานที่ · Sale · Tag · JOB No." value="${esc(S.jbF.q)}" autocomplete="off" aria-label="ค้นหาใบรับคำร้อง"></label>
        <label class="jb-mine"><input type="checkbox" id="jb-mine"${S.jbF.mine?' checked':''}> เฉพาะที่ฉันส่ง</label>
        <div class="jbl-view" role="group" aria-label="มุมมอง"><button type="button" data-jb-view="list" aria-pressed="${view==='list'}">รายการ</button><button type="button" data-jb-view="kpi" aria-pressed="${view==='kpi'}">KPI การรับงาน</button></div>
        <span class="grow"></span>${canBook()?'<button type="button" class="btn primary" data-job-new>+ ใบรับคำร้องใหม่</button>':''}</div>
    </section>
    ${view==='list'?`<div class="jbl-meta"><b id="jbCount"></b><span class="jbl-road">เส้นทางงาน: ส่งคำร้อง → รับงาน → Master Plan → ลงแผน → Lab</span><span class="jbl-lg"><i class="done"></i>เสร็จ <i class="now"></i>กำลังทำ <i class="late"></i>ล่าช้า <i class="skip"></i>ไม่ต้องทำ</span></div>
    <div class="jbl-grid" id="jbCards"></div>`:`
    <section class="panel jbl-kpi"><header><h2>KPI การรับงาน · 90 วันล่าสุด</h2><p>เป้าหมาย: Planner ตอบรับภายใน ${k.acceptDays} วันทำงานหลังส่งคำร้อง · งานกระชั้น = ส่งล่วงหน้าน้อยกว่า ${k.urgentDays} วันทำงาน (ตั้งค่าที่ ข้อมูลหลัก › KPI ใบรับคำร้องขอรับบริการสอบเทียบ)</p></header>
      <div class="scroll-x plain"><table class="mini jb-kpi"><thead><tr><th>Sale</th><th>ใบรับคำร้อง</th><th>ตอบรับแล้ว</th><th>ตอบรับเฉลี่ย</th><th>ทันเวลา (Timely)</th><th>คำร้องกระชั้น</th><th>ด่วนทั้งหมด</th></tr></thead><tbody>
        ${K.sales.map(s=>`<tr><td>${esc(s.name)}</td><td class="num">${s.n}</td><td class="num">${s.acc}</td><td class="num">${s.avg==null?'—':jbDur(s.avg)}</td><td class="num">${pct(s.pct)}</td><td class="num">${s.short}</td><td class="num">${s.urg}</td></tr>`).join('')||'<tr><td colspan="7" class="hint">ยังไม่มีใบรับคำร้องใน 90 วันล่าสุด</td></tr>'}
        ${K.sales.length?`<tr class="tot"><td>รวม</td><td class="num">${K.all.n}</td><td class="num">${K.all.acc}</td><td class="num">${K.all.avg==null?'—':jbDur(K.all.avg)}</td><td class="num">${pct(K.all.pct)}</td><td class="num">${K.all.short}${K.all.n?` <small>(${Math.round(K.all.short/K.all.n*100)}%)</small>`:''}</td><td class="num">${K.all.urg}</td></tr>`:''}</tbody></table></div>
      <p class="hint jb-hint">ถ้างานกระชั้นมีสัดส่วนสูงต่อเนื่อง ใช้ตัวเลขนี้ประกอบการตัดสินใจ เช่น ควรมีคนสำรองรองานด่วนหรือไม่</p></section>`}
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
  const j=id?jbById(id):null;if(id&&!j)return;if(j&&!jbSeen(j))return;qrReady();/* QR on the print head (js/features/qr.js) */
  const dr=jbIsDraft(j);/* ฉบับร่าง (v4.91.0): only its creator / the Planner open it */
  const ed=j?(dr?jbDraftMine(j)&&canBook():j.state!=='cancelled'&&canBook()):canBook();const dis=ed?'':' disabled';
  const v=Object.assign({svcType:'inhouse',period:'full',sale:'',line:'fm',certSame:true,materialBy:'',installBy:'',transportBy:'',adjust:''},j||{});
  /* line: Flow Meter for every new request; an older one keeps what it had (Instrument requests stay Instrument) */
  jbEdit={id:j?j.id:null,line:j?(j.line||''):'fm',items:(Array.isArray(v.items)&&v.items.length?v.items:[{product:'Flowmeter'}]).map(x=>Object.assign({id:x.id||newId('u'),witness:[]},x,{kind:jbItemKind(x,v)})),ed,open:new Set()/* meter rows opened with "เพิ่มเติม" (v4.70.0) */};
  jbEdit.base=new Map(jbEdit.items.map(x=>[x.id,jbJobSnap(x)]));/* JOB fields as opened: saveJob keeps what others wrote meanwhile (v4.71.0) */
  const f=(k,label,html,cls)=>`<div class="field${cls?' '+cls:''}"><label for="jb-${k}">${label}</label>${html}</div>`;
  const inp=(k,attrs)=>`<input id="jb-${k}" name="${k}" value="${esc(v[k]==null?'':v[k])}"${attrs||''}${dis}>`;
  const rad=(k,list)=>`<div class="jb-rad" role="radiogroup">${list.map(([val,l,sub])=>`<label><input type="radio" name="jb-${k}" value="${val}"${v[k]===val?' checked':''}${dis}><span>${esc(l)}${sub?`<small>${esc(sub)}</small>`:''}</span></label>`).join('')}</div>`;
  const chk=(k,list)=>`<div class="jb-chk">${list.map(x=>`<label><input type="checkbox" data-jbchk="${k}" value="${esc(x)}"${(v[k]||[]).includes(x)?' checked':''}${dis}><span>${esc(x)}</span></label>`).join('')}</div>`;
  /* หมายเหตุ under Material / Adjust / Disconnect & Install / Transportation (v4.90.1, user: "เพิ่มหมายเหตุด้วยในแต่ละหัวข้อ ไม่ต้องใส่ข้อมูลในใบด้วย"):
     shown in this app only, never printed on FLS-F-018 */
  const hn=(k,what)=>`<label class="jb-hnote"><span>หมายเหตุ <small>(ไม่พิมพ์ลงใบ)</small></span><textarea id="jb-${k}" name="${k}" rows="1" maxlength="500" placeholder="หมายเหตุเรื่อง ${esc(what)}" aria-label="หมายเหตุ ${esc(what)}"${dis}>${esc(v[k]||'')}</textarea></label>`;
  const hist=S.tasks.concat(ALL.data||[...known.values()]);const opt=list=>[...new Set(list.map(x=>String(x||'').trim()).filter(Boolean))].slice(0,400).map(c=>`<option value="${esc(c)}">`).join('');
  $('#jbTitle').textContent=j?`${jbNo(j)} · ${j.customer||j.customerTh||''}`:'ใบรับคำร้องขอรับบริการสอบเทียบ · ใบใหม่';
  $('#jbSub').textContent=dr?`ฉบับร่าง · ยังไม่ส่งให้ Planner · แก้ล่าสุด ${jbWhen(j.updatedAt||j.createdAt)} · กดส่งแล้วระบบออกเลข PN และส่งเครื่องเข้า Master Plan`:j?`${(JB_STATE[j.state]||JB_STATE.pending).th}${j.planNo?'':' · เลขที่คำร้อง (PN) ออกเมื่อบันทึก'} · รับคำร้องเมื่อ ${jbWhen(j.bookedAt)}`:'ใบรับคำร้องขอรับบริการสอบเทียบ (FLS-F-018) · กดส่งแล้วระบบออกเลข PN และส่งเครื่องเข้า Master Plan ให้ แล้วส่งให้ Planner รับงาน';
  /* ปีที่ทำงาน → PN-YY-NNNN issued when Sale sends (v4.65.0); the year is locked once the request has a PN */
  const wy=jbYearOf(v.workYear||(j&&jbPnYear(j.planNo)?'20'+jbPnYear(j.planNo):''));const cy=new Date().getFullYear();
  const yrs=[...new Set([cy-1,cy,cy+1,cy+2,Number(wy)])].sort();const yLock=!!(j&&j.planNo);
  const pnShow=j&&j.planNo?`<b class="mono">${esc(j.planNo)}</b>`:`<span>ออกให้ตอนกดส่ง · เลขถัดไป <b class="mono">${esc(nextPlanNo(wy))}</b></span>`;
  /* v4.70.0 redesign: full-screen form = section menu (left) · sections (middle) · live summary (right); phones: menu = tabs on top */
  const sec=(id,no,title,sub,body,tools)=>`<section class="jbf-sec" id="jbs-${id}" data-jbs="${id}"><header class="jbf-sh"><span class="jbf-no" aria-hidden="true">${no}</span><div class="jbf-tt"><h3>${title}</h3>${sub?`<p>${sub}</p>`:''}</div>${tools?`<div class="jbf-tools">${tools}</div>`:''}</header><div class="jbf-bd">${body}</div></section>`;
  const NAV=[['cust','ลูกค้า · ผู้ติดต่อ'],['svc','บริการ · กำหนดการ'],['items','รายการเครื่อง'],['extra','ความต้องการเพิ่มเติม']].concat(j?[['flow','แผนงาน · ประวัติ']]:[]);
  $('#jbDlg').classList.add('jb-full');
  $('#jbBody').innerHTML=`<div class="jbf">
    <nav class="jbf-nav" aria-label="หัวข้อในใบรับคำร้อง">${NAV.map(([id,l],i)=>`<button type="button" data-jbs-go="${id}"><span class="jbf-no">${i+1}</span><span class="jbf-nl">${l}</span><i id="jbn-${id}" aria-hidden="true"></i></button>`).join('')}</nav>
    <div class="jbf-main">
      ${j&&j.state==='cancelled'?`<div class="reason-box cancelled"><b>ยกเลิกเมื่อ ${esc(jbWhen(j.cancelledAt))}${j.cancelledBy?' โดย '+esc(String(j.cancelledBy).split('@')[0]):''}</b><span>${esc(j.cancelReason||'—')}</span></div>`:''}
      ${j&&jbNeedsReview(j)?jbReviewHtml(j):''}
      ${sec('cust',1,'ลูกค้าและผู้ติดต่อ','ส่วนที่ 1 · สำหรับ Sale · เลขที่คำร้องออกจากปีที่ทำงาน',`<div class="ncr-grid jb-grid">
        ${f('workYear','ปีที่ทำงาน (ค.ศ.) <b class="req">*</b>',`<select id="jb-workYear" name="workYear"${yLock?' disabled title="ล็อกตามเลข PN ที่ออกแล้ว"':dis}>${yrs.map(y=>`<option value="${y}"${String(y)===wy?' selected':''}>${y} (พ.ศ. ${y+543})</option>`).join('')}</select>`)}
        <div class="field"><span class="lbl">เลขที่คำร้อง (PN No.)</span><span class="jb-line" id="jbPnShow">${pnShow}</span></div>
        ${f('customer','บริษัท / ลูกค้า <small>(ภาษาอังกฤษ · ชื่อหลักในระบบ)</small> <b class="req">*</b>',inp('customer',' list="jb-dl-cust" maxlength="120" placeholder="เช่น MOC" lang="en"'))}
        ${/* v4.90.2 (user: "อยากให้ใส่ภาษาอังกฤษ 1 ช่อง ภาษาไทย 1 ช่อง"; chose English = the main name everywhere · both required · both printed) */''}
        ${f('customerTh','บริษัท / ลูกค้า <small>(ภาษาไทย)</small> <b class="req">*</b>',inp('customerTh',' list="jb-dl-custth" maxlength="160" placeholder="เช่น บริษัท ... จำกัด" lang="th"'))}
        ${f('sale','Contact Sale <b class="req">*</b>',`<select id="jb-sale" name="sale"${dis}>${jbSaleOptions(v.sale)}</select>`)}
        ${f('location','สถานที่ทำงาน / Plant <b class="req">*</b>',inp('location',' list="jb-dl-loc" maxlength="120"'))}
        ${f('contact','ผู้ติดต่อ (ชื่อ และ เบอร์โทร)',inp('contact',' maxlength="200" placeholder="เช่น K.สมชาย 081-234-5678" autocomplete="off"')+(contactPhones(v.contact)?`<small class="hint">โทร ${telLinks(contactPhones(v.contact))}</small>`:''))}
        ${f('address','ที่อยู่ (Address)',inp('address',' maxlength="300"'),'wide')}
        ${f('email','Email ผู้ติดต่อ',inp('email',' maxlength="120" type="email"'))}
        ${f('reqEmail','E-mail ผู้ขอ / ผู้สั่งงาน <small>(หัวใบ ข้าง Request No.)</small>',inp('reqEmail',' maxlength="120" type="email"'))}
        ${f('poNo','เลขที่ PO / ใบเสนอราคา',inp('poNo',' maxlength="60"'))}
        <div class="field wide"><label class="jb-urg"><input type="checkbox" id="jb-certSame"${v.certSame!==false?' checked':''}${dis}> ใบ Cert ใช้ชื่อบริษัท / ที่อยู่เดียวกับด้านบน (As above)</label></div>
        <div class="field wide jb-cert"${v.certSame!==false?' hidden':''}><div class="ncr-grid jb-grid">${f('certName','ชื่อบริษัทในใบ Cert (ภาษาอังกฤษตัวพิมพ์ใหญ่)',inp('certName',' maxlength="160"'))}${f('certAddress','ที่อยู่ในใบ Cert',inp('certAddress',' maxlength="300"'))}</div></div>
      </div>`)}
      ${sec('svc',2,'บริการและกำหนดการ','เลือกได้หลายแบบ · มี On-site / Mobile = Master Plan "ไปหน้างานด้วย"',`
        ${f('svcType','ความต้องการรับบริการ <b class="req">*</b> <small>(เลือกได้หลายอัน)</small>',`<div class="jb-rad jbf-svc" role="group">${JB_SVC.map(([val,l,sub])=>`<label><input type="checkbox" name="jb-svcType" value="${val}"${jbSvcList(v.svcType).includes(val)?' checked':''}${dis}><span>${esc(l)}<small>${esc(sub)}</small></span></label>`).join('')}</div>`,'wide')}
        <div class="ncr-grid jb-grid">
        ${f('wantFrom','วันที่ลูกค้าต้องการ <b class="req">*</b> <small>(เดือนที่ลง Master Plan)</small>',inp('wantFrom',' type="date"'))}
        ${f('detail','หมายเหตุเพิ่มเติม',`<textarea id="jb-detail" name="detail" rows="3" maxlength="3000" placeholder="เช่น Switch Flowmeter Coriolis · Remove → Cal ที่ Lab → Install คืน · ต้องมี Work Permit"${dis}>${esc(v.detail||'')}</textarea><small class="hint">พิมพ์ลงใบรับคำร้อง (ช่องบันทึกเพิ่มเติม)</small>`,'wide')}
        ${/* v4.89.3 (user: "เพิ่มหมายเหตุ … ถึง planer ไม่ต้องไปใส่ในใบ"): the request's own `note` (in the form until v4.68.0) is back — shown in this app only, never printed */''}
        ${f('note','รายละเอียดงานถึง Planner <small>(ไม่พิมพ์ลงใบรับคำร้อง)</small>',`<textarea id="jb-note" name="note" rows="2" maxlength="1000" placeholder="เช่น ลูกค้าขอเข้างานช่วงเช้า · รอ PO ก่อนยืนยัน · ขอทีมชุดเดิม"${dis}>${esc(v.note||'')}</textarea>`,'wide')}
        </div>`)}
      ${sec('items',3,'รายการเครื่องที่ส่งสอบเทียบ','UUTs List and Calibration Requirements · กด "เพิ่มเติม" ที่แถวเพื่อกรอกช่องอื่น · เป็นต้นทางของ Master Plan · Weekly Cal / Ins · Check Sheet',`<div id="jbItems">${jbItemsHtml()}</div>`,
        (j&&(j.items||[]).some(it=>String(it.jobNo||'').trim())?`<button type="button" class="btn sm" data-jnl-job="${esc(j.id)}" title="พิมพ์ป้าย QR JOB No. ติดเครื่อง (ทุกเครื่องที่เปิด JOB แล้ว)">🏷 พิมพ์ป้าย QR</button>`:'')+
        (ed?'<button type="button" class="btn sm" data-jbit-add="fm">+ Flow Meter</button><button type="button" class="btn sm" data-jbit-add="ins">+ Instrument</button><button type="button" class="btn sm" data-jbx-imp title="เพิ่มรายการเครื่องจากไฟล์ Excel (.xlsx / .xls / .csv) · ดูตัวอย่างก่อนเพิ่ม">นำเข้าจาก Excel</button><button type="button" class="btn sm ghost" data-jbx-tpl title="ฟอร์ม Excel สำหรับกรอกรายการเครื่อง แล้วกด นำเข้าจาก Excel">⬇ ดาวน์โหลดฟอร์ม Excel</button><input type="file" id="jbXlsx" accept=".xlsx,.xls,.csv" hidden>':''))}
      ${sec('extra',4,'ความต้องการเพิ่มเติม','Require report · Material · Adjust · Disconnect & Install · Transportation',`<div class="ncr-grid jb-grid">
        ${f('reports','Require report',chk('reports',JB_REPORTS)+inp('reportOther',' maxlength="120" placeholder="อื่นๆ (ระบุ)"'),'wide')}
        ${f('materialBy','Material',rad('materialBy',Object.entries(JB_BY))+chk('materials',JB_MATERIALS)+hn('materialNote','Material'))}
        ${f('adjust','Left FLOWLAB adjust to meter',rad('adjust',[['accept','ACCEPT'],['notaccept','NOT ACCEPT']])+inp('adjustPoints',' maxlength="120" placeholder="As found / Points"')+hn('adjustNote','Left FLOWLAB adjust'))}
        ${f('installBy','Disconnect & Install',rad('installBy',Object.entries(JB_BY))+`<div class="jb-2">${inp('disconnectDate',' type="date" title="วันที่ถอด"')}${inp('installDate',' type="date" title="วันที่ติดตั้ง"')}</div><small class="hint">วันที่ถอด · วันที่ติดตั้ง</small>`+hn('installNote','Disconnect & Install'))}
        ${f('transportBy','Transportation / Receive & Return',rad('transportBy',Object.entries(JB_BY))+`<div class="jb-2">${inp('receiveDate',' type="date" title="วันที่รับเครื่อง"')}${inp('returnDate',' type="date" title="วันที่ส่งคืน"')}</div><div class="jb-2">${inp('receiveTime',' type="time" title="เวลารับเครื่อง" aria-label="เวลารับเครื่อง"')}${inp('returnTime',' type="time" title="เวลาส่งคืน" aria-label="เวลาส่งคืน"')}</div><small class="hint">วันที่ / เวลารับเครื่อง · วันที่ / เวลาส่งคืน</small>${inp('transportCargo',' maxlength="80" autocomplete="off" placeholder="ของที่ขน / ขนาด เช่น มิเตอร์ 3 เครื่อง · ลัง 1×1 ม." aria-label="ของที่ขน / ขนาด (รถ GA)"')}<div id="jbGa">${jbGaHtml(j)}</div>`+hn('transportNote','Transportation'))}
        <div class="field"><label class="jb-urg"><input type="checkbox" id="jb-highPressure"${v.highPressure?' checked':''}${dis}> High Pressure Flow meter</label></div>
      </div>`)}
      <!-- "สำหรับวางแผน" removed (user, 1 Dec 2026, v4.68.0); older values stay (jbRead leaves them out) -->
      ${j?sec('flow',5,'แผนงาน · Check Sheet · ประวัติ','ลงแผนรายวันจากใบนี้ · Check Sheet ของแต่ละเครื่อง · ประวัติการแก้ไข (ISO 9001)',`
        ${j.state==='accepted'?jbPlansHtml(j):''}${typeof csJobHtml==='function'?csJobHtml(j):''}
        ${j.state!=='cancelled'&&canBook()?`<details class="jb-cancel"><summary>ยกเลิกใบรับคำร้องนี้</summary><div class="field"><label for="jb-cancelWhy">เหตุผลที่ยกเลิก</label><textarea id="jb-cancelWhy" rows="2" maxlength="500" placeholder="เช่น ลูกค้ายกเลิกงาน · เลื่อนไม่มีกำหนด"></textarea></div><button type="button" class="btn danger sm" data-job-cancel>ยืนยันยกเลิกใบรับคำร้อง</button></details>`:''}
        ${isoHistoryHtml(j)}`):''}
      <datalist id="jb-dl-cust">${opt(hist.map(x=>x.customer).concat(S.jobs.map(x=>x.customer)))}</datalist><datalist id="jb-dl-custth">${opt(S.jobs.map(x=>x.customerTh))}</datalist><datalist id="jb-dl-loc">${opt(hist.map(x=>x.location).concat(S.jobs.map(x=>x.location)))}</datalist>
      <datalist id="jb-dl-out">${JB_OUTPUTS.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
      <p class="form-err" id="jbErr" hidden></p>
    </div>
    <aside class="jbf-side" id="jbSide" aria-label="สรุปใบรับคำร้อง"></aside>
  </div>`;
  jbEdit.live=true;jbSideSync();jbNavSpy();
  jbEdit.snap0=JSON.stringify(jbRead());/* what the form held when opened: closing with changes asks to keep a draft (v4.91.0) */
  $('#jbSave').hidden=!ed;$('#jbSave').textContent=j&&!dr?'บันทึกใบรับคำร้อง':'ส่งใบรับคำร้อง (ออก PN)';$('#jbDel').hidden=!j||dr||!isPlanner()/* deletes everything linked: Admin / Planner only (v4.76.0) */;
  $('#jbDraft').hidden=!ed||!!(j&&!dr);$('#jbDraftDel').hidden=!dr||!jbDraftMine(j);$('#jbPrint').hidden=!j&&!ed;$('#jbPdf').hidden=!j&&!ed;/* a new request prints as a draft (user, 27 Nov 2026) */
  $('#jbPlanBtn').hidden=!(j&&j.state==='accepted'&&S.canWrite);/* + ลงแผนรายวัน beside PDF (v4.92.0) */const ns=j?jbSheets(j).length:0;$('#jbPdfAll').hidden=!ns;$('#jbPdfAll').textContent=`PDF ทั้งชุด (${ns+1} ใบ)`;
  /* รับงาน = a bar fixed above the footer, on screen wherever the form is scrolled (v4.85.0) */
  const ab=$('#jbAccBar');if(ab){const acc=!!(j&&j.state==='pending'&&jbCanAccept());ab.hidden=!acc;ab.innerHTML=acc?jbAcceptHtml(j):''}
  const d=$('#jbDlg');if(!d.open)d.showModal();
  if(j)jbGaLoad(j);/* รถ GA รับ / ส่งคืน (v4.92.0) */
  if(j&&j.state==='accepted')jbLoadPlans(j).then(()=>{if(jbEdit&&jbEdit.id===j.id){const b=$('#jbPlans');if(b)b.outerHTML=jbPlansHtml(jbById(j.id)||j)}});
  setTimeout(()=>{const x=$('#jb-customer');if(x&&ed&&!j)x.focus()},40);
}
/* the "สายงาน" line of the form follows the kinds of its meters */
function jbLineSync(){const el=$('#jbLineLbl');if(!el||!jbEdit)return;const src=el.textContent.includes('Master Plan')?' · สร้างจาก Master Plan':'';el.textContent=jbLineName({line:jbLineOfItems(jbEdit.items,jbEdit.line)})+src}
/* redraw the meter cards and keep the eye on meter i's JOB No. */
function jbItemsRedraw(i){const box=$('#jbItems');if(!box)return;box.innerHTML=jbItemsHtml();const n=box.querySelector(`[data-jbit="${i}|jobNo"]`);if(n){n.classList.add('jb-new');setTimeout(()=>n.classList.remove('jb-new'),1600)}}
/* the dates that decide a meter's due date, as typed in the open form (else as stored) */
function jbDueCtx(){const j=jbEdit&&jbEdit.id?jbById(jbEdit.id):null;/* the form's fields only once this form is drawn (else they are the previous request's) */
  const g=k=>{const el=jbEdit&&jbEdit.live?$('#jb-'+k):null;return el?el.value:(j&&j[k])||''};
  return Object.assign({},j||{},{receiveDate:g('receiveDate'),wantFrom:g('wantFrom'),line:(jbEdit&&jbEdit.line)||'fm'})}
/* the Lab · JOB No. cell of a meter (v4.71.0): Lab on top; under it the number, or what this person can do to get one */
function jbLjHtml(i,it,ed,sel,o,inp){
  const has=!!String(it.jobNo||'').trim();const no=i+1;const opener=jbCanOpen();
  const labOpts=o(CAL_LABS.concat(it.lab&&!CAL_LABS.includes(it.lab)?[it.lab]:[]).map(l=>[l,jbLabCode(l)]),it.lab,'— Lab —');
  /* once a JOB is open its Lab is part of the number: only the Planner / Lab change it */
  const lab=has&&!opener&&ed?`<select data-jbit="${i}|lab" aria-label="Lab เครื่องที่ ${no}" disabled title="เปิด JOB แล้ว · เปลี่ยน Lab ได้เฉพาะ Planner / Engineer">${labOpts}</select>`:sel(i,'lab',labOpts,'Lab เครื่องที่ '+no);
  const op=it.jobOpen;const rq=it.jobReq;
  if(has)return `${lab}<span class="jb-jobno">${inp(i,'jobNo',` maxlength="24" autocomplete="off" aria-label="JOB No. เครื่องที่ ${no}" title="${esc(op?'JOB No. · '+jbOpenTxt(op):'JOB No.')}"${opener?'':' readonly'}`,'mono jn-in')}${op&&op.early?`<span class="jn-tag early" title="${esc(jbOpenTxt(op))}">ก่อนกำหนด</span>`:''}</span>`;
  const ctx=jbDueCtx();const due=jbItemDue(ctx,it);const who=ed?jbOpenWho(ctx,it):'';
  const dueTxt=due?`<small class="jn-due${jbIsDue(ctx,it)?' on':''}" title="วันที่ถึงกำหนดของเครื่องนี้ = วันที่รับเครื่อง / วันที่ลูกค้าต้องการ${jbItemKind(it,ctx)==='ins'?' / Remove / Cal':''} ที่เร็วที่สุด">${jbIsDue(ctx,it)?'ถึงกำหนดแล้ว':'กำหนด '+esc(fmtDay(due))}</small>`:'';
  const btn=(attr,t,cls,title)=>`<button type="button" class="jn-btn${cls?' '+cls:''}" ${attr}="${i}"${title?` title="${esc(title)}"`:''}>${t}</button>`;
  let act='';
  if(jbReqWait(it)){
    act=`<span class="jn-tag wait" title="${esc(`ขอโดย ${jbWhoShort(rq.by)} · ${jbWhen(rq.at)}${rq.why?' · '+rq.why:''}`)}">⏳ ขอเปิดก่อนกำหนด · รอ Planner</span>`
      +(ed&&isPlanner()?btn('data-jbit-open','อนุมัติ · เปิด JOB','ok')+btn('data-jbit-rej','ไม่อนุมัติ'):'');
  }else{
    if(rq&&rq.st==='no')act+=`<span class="jn-tag no" title="${esc(`ไม่อนุมัติโดย ${jbWhoShort(rq.ansBy)} · ${jbWhen(rq.ansAt)}${rq.ans?' · '+rq.ans:''}`)}">ไม่อนุมัติ${rq.ans?' · '+esc(rq.ans):''}</span>`;
    if(who==='open')act+=btn('data-jbit-open','เปิด JOB','ok','ออกเลข JOB No. ของเครื่องนี้ (ตาม Lab)');
    else if(who==='early')act+=btn('data-jbit-open','เปิด JOB ก่อนกำหนด','early',`ยังไม่ถึงกำหนด (${fmtDay(due)}) · Planner เปิดก่อนได้`);
    else if(who==='ask')act+=btn('data-jbit-ask','ขอเปิดก่อนกำหนด','','งานยังไม่ถึงกำหนด · ส่งคำขอให้ Planner อนุมัติเปิด JOB No.');
    else if(who==='wait')act+='<small class="jn-note">รอ Lab / Planner เปิด JOB</small>';
    else if(!ed)act+='<small class="jn-note">ยังไม่เปิด JOB</small>';
  }
  return `${lab}<div class="jn-act">${act}${dueTxt}</div>`;
}
/* the UUT rows of FLS-F-018 (v4.70.0): a compact table, one row a meter (kind · TAG · Type · Size / Plant · Range · Lab · JOB No.);
   "เพิ่มเติม" opens the rest of that meter's fields under it (jbEdit.open = item ids). The same data-jbit / data-jbitw / data-jbit-* hooks */
function jbItemsHtml(){
  const ed=jbEdit&&jbEdit.ed;const dis=ed?'':' disabled';const L=jbEdit?jbEdit.items:[];const open=jbEdit&&jbEdit.open||new Set();
  const inp=(i,k,attrs,cls)=>`<input data-jbit="${i}|${k}" value="${esc(L[i][k]||'')}"${cls?` class="${cls}"`:''}${attrs||''}${dis}>`;
  const sel=(i,k,opts,lbl)=>`<select data-jbit="${i}|${k}"${lbl?` aria-label="${esc(lbl)}"`:''}${dis}>${opts}</select>`;
  const o=(list,cur,blank)=>(blank!=null?`<option value="">${blank}</option>`:'')+list.map(([v,l])=>`<option value="${esc(v)}"${String(v)===String(cur==null?'':cur)?' selected':''}>${esc(l)}</option>`).join('');
  const lbl=(t,h,cls)=>`<label class="${cls||''}"><span>${t}</span>${h}</label>`;
  const dt=(i,k)=>`<input type="date" data-jbit="${i}|${k}" value="${esc(/^\d{4}-\d{2}-\d{2}$/.test(L[i][k]||'')?L[i][k]:'')}"${dis}>`;
  const MORE={fm:['product','cls','output','points','acc','interval','method','accr','round','refer'],ins:['output','points','remove','cal','install','bu','rs','acc','interval','method','accr','round','refer']};
  const filled=(it,kd)=>MORE[kd].filter(k=>it[k]&&!(k==='product'&&/^(Flowmeter|Instrument)$/.test(it[k]))).length+((it.witness||[]).length?1:0);
  /* Calibration interval = a list + "อื่นๆ (พิมพ์เอง)" (v4.89.6); a stored value outside the list opens as อื่นๆ with its text */
  const iv=(i,it)=>{const cur=String(it.interval||'').trim();const cv=jbIvCanon(cur);const oth=(jbEdit&&jbEdit.ivo&&jbEdit.ivo.has(it.id))||(!!cur&&!JB_INTERVALS.includes(cv));
    const s=`<select data-jbiv="${i}" aria-label="Calibration interval เครื่องที่ ${i+1}"${dis}><option value="">—</option>${JB_INTERVALS.map(x=>`<option${!oth&&cv===x?' selected':''}>${x}</option>`).join('')}<option value="__other"${oth?' selected':''}>อื่นๆ (พิมพ์เอง)</option></select>`;
    return lbl('Calibration interval',oth?`<div class="jb-iv">${s}${inp(i,'interval',` maxlength="20" placeholder="เช่น 18 เดือน" aria-label="Calibration interval (พิมพ์เอง) เครื่องที่ ${i+1}"`)}</div>`:s,oth?'w2':'')};
  const more=(i,it,ins)=>{const c=(k,t,a,cls)=>lbl(t,inp(i,k,a),cls);
    const common=`${c('points','Calibration point',` maxlength="120" placeholder="${ins?'0, 25, 50, 75, 100 %':'@ 1500, 2500, 3000 … kg/h'}"`,'w2')}${c('acc','Accuracy (±)',' maxlength="20"')}${iv(i,it)}
      ${lbl('Method',sel(i,'method',o(JB_METHOD_OF[ins?'ins':'fm'].concat(it.method&&!jbMethodOk(ins?'ins':'fm',it.method)?[Number(it.method)]:[]).map(n=>[n,JB_METHODS[n-1]||String(n)]),it.method,'—')),'w2')}${lbl('ISO/IEC 17025 Accredit',sel(i,'accr',o([['yes','YES'],['no','NO']],it.accr,'—')))}
      ${lbl('Round',sel(i,'round',o(CAL_ROUNDS.concat(it.round&&!CAL_ROUNDS.includes(it.round)?[it.round]:[]).map(r=>[r,r]),it.round,'—')))}${c('refer','Refer Job No.',' maxlength="40"')}
      <div class="jb-wit w2"><span>Witness</span>${JB_WITNESS.map(([k,l])=>`<label><input type="checkbox" data-jbitw="${i}|${k}"${(it.witness||[]).includes(k)?' checked':''}${dis}>${l}</label>`).join('')}</div>`;
    return ins?`${c('output','Output signal',' maxlength="40" list="jb-dl-out"')}${lbl('Remove (วันที่ถอด)',dt(i,'remove'))}${lbl('Cal (วันที่สอบเทียบ)',dt(i,'cal'))}${lbl('Install (วันที่ติดตั้ง)',dt(i,'install'))}${c('bu','BU (R / I)',' maxlength="12" list="jb-dl-bu"')}${lbl('รับ / ส่ง',sel(i,'rs',o(JB_INS_RS.concat(it.rs&&!JB_INS_RS.includes(it.rs)?[it.rs]:[]).map(x=>[x,x]),it.rs,'—')))}${common}`
      :`${c('product','Product',' maxlength="60" placeholder="Flowmeter"')}${c('cls','Class',' maxlength="12" placeholder="150#"')}${c('output','Output signal',' maxlength="40" list="jb-dl-out"')}${common}`};
  const rows=L.map((it,i)=>{const ins=it.kind==='ins';const kd=ins?'ins':'fm';const op=open.has(it.id);const nf=filled(it,kd);const no=i+1;
    return `<tr class="jbi ${kd}${String(it.tag||'').trim()?'':' miss'}${op?' open':''}">
      <td class="n" data-l="ITEM">${no}</td>
      <td class="kd" data-l="ชนิด" title="${ins?'Instrument':'Flow Meter'}">${sel(i,'kind',o([['fm','FM'],['ins','INS']],kd),'ชนิดเครื่องที่ '+no)}</td>
      <td class="tag" data-l="TAG No. *">${inp(i,'tag',` maxlength="60" placeholder="TAG No." aria-label="TAG No. เครื่องที่ ${no}"`,'mono')}</td>
      <td data-l="Type">${ins?inp(i,'type',` maxlength="40" list="jb-dl-instype" placeholder="PT · TT · DP …" aria-label="Type เครื่องที่ ${no}"`):sel(i,'type',o(CAL_TYPES.filter(x=>x!=='None').concat(it.type&&!CAL_TYPES.includes(it.type)?[it.type]:[]).map(x=>[x,x]),it.type,'—'),'Type เครื่องที่ '+no)}</td>
      <td data-l="${ins?'Plant':'Size (inch)'}">${ins?inp(i,'plant',` maxlength="60" list="jb-dl-plant" placeholder="Plant" aria-label="Plant เครื่องที่ ${no}"`):sel(i,'size',o(CAL_SIZES.map(s=>s.replace(/"$/,'')).concat(it.size&&!CAL_SIZES.some(s=>s.replace(/"$/,'')===it.size)?[it.size]:[]).map(s=>[s,s+'"']),it.size,'—'),'Size เครื่องที่ '+no)}</td>
      <td data-l="${ins?'Range / Set Point':'Flow range'}">${inp(i,'range',` maxlength="80" placeholder="${ins?'0–10 bar':'0–40 m³/h'}" aria-label="Range เครื่องที่ ${no}"`)}</td>
      <td class="lj" data-l="Lab · JOB No.">${jbLjHtml(i,it,ed,sel,o,inp)}</td>
      <td class="act"><button type="button" class="jbi-mb" data-jbit-more="${esc(it.id)}" aria-expanded="${op}" title="ช่องอื่นของเครื่องนี้">${op?'▾':'▸'} เพิ่มเติม${nf?` <small>${nf}</small>`:''}${typeof labPhCount==='function'&&labPhCount(it.id)?` <small class="jbi-ph" title="รูปรับเครื่องจาก Lab">📷${labPhCount(it.id)}</small>`:''}</button>${ed&&L.length>1?`<button type="button" class="ph-x2" data-jbit-del="${i}" aria-label="ลบเครื่องที่ ${no}">×</button>`:''}</td></tr>
      ${op?`<tr class="jbi-more ${kd}"><td colspan="8"><div class="jbi-grid">${more(i,it,ins)}${typeof labPhJobHtml==='function'?labPhJobHtml(it.id):''}</div></td></tr>`:''}`}).join('');
  return `<div class="jbi-wrap"><table class="jbi-t"><thead><tr><th>#</th><th title="FM = Flow Meter · INS = Instrument">ชนิด</th><th>TAG No. <b class="req">*</b></th><th>Type</th><th>Size / Plant</th><th>Range</th><th title="เลือก Lab แล้ว Planner / Engineer กด เปิด JOB เมื่อถึงกำหนด · ก่อนกำหนด Sale กด ขอเปิดก่อนกำหนด ให้ Planner อนุมัติ">Lab · JOB No.</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
    +`<datalist id="jb-dl-instype">${JB_INS_TYPES.map(x=>`<option value="${esc(x)}">`).join('')}</datalist><datalist id="jb-dl-bu">${['-','BU1','BU2','R','I'].map(x=>`<option value="${x}">`).join('')}</datalist>
      <datalist id="jb-dl-plant">${[...new Set(S.jobs.flatMap(j=>(j.items||[]).map(it=>String(it.plant||'').trim())).filter(Boolean))].slice(0,200).map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`;
}
function jbStatusHtml(j){
  const af=acceptFlow(j);const lead=jbLead(j);
  const who=b=>b?esc(String(b).split('@')[0]):'—';
  return `<div class="jb-steps">
    <div class="jb-step done"><b>1 · Sale ส่งคำร้อง</b><span>${esc(jbWhen(j.bookedAt))} · ${who(j.bookedBy)}</span>${lead!=null?`<span class="${jbShort(j)?'bad':''}">${lead<0?'ส่งหลังวันที่ลูกค้าต้องการ':`ส่งล่วงหน้า ${lead} วันทำงาน`}${jbUrgent(j)?' · <b class="jb-urgent">ด่วน</b>':''}</span>`:''}</div>
    <div class="jb-step${j.state==='accepted'?' done':j.state==='pending'?' now':''}"><b>2 · Planner รับงาน</b>${j.acceptedAt?`<span>${esc(jbWhen(j.acceptedAt))} · ${who(j.acceptedBy)} · <b class="mono">${esc(j.planNo||'')}</b></span>`:`<span>${j.state==='cancelled'?'—':'รอ Planner'}</span>`}${flowChip(af)}${j.acceptNote?`<span class="sub">📝 ${esc(j.acceptNote)}</span>`:''}</div>
    <div class="jb-step${jbPlans(j).length?' done':j.state==='accepted'?' now':''}"><b>3 · ลงแผนรายวัน (Weekly)</b><span>${jbPlans(j).length?`${jbPlans(j).length} แผน`:'ยังไม่ลงแผน'}</span>${j.state==='accepted'?flowChip(jobFlow(j)):''}</div>
  </div>`;
}
function jbReviewHtml(j){
  const r=j.review||{};
  return `<div class="jb-review"><b>⚠ Sale แก้ไขใบรับคำร้องหลังออก PN แล้ว · รอ Planner review และปรับแผน</b><span>แก้เมื่อ ${esc(jbWhen(r.at))} โดย ${esc(String(r.by||'—').split('@')[0])}</span>
    <ul>${(r.ch||[]).map(([k,a,b])=>`<li><b>${esc(JB_LABEL[k]||k)}</b> <s>${esc(a||'—')}</s> → ${esc(b||'—')}</li>`).join('')}</ul>
    ${isPlanner()?`<div class="v-row"><button type="button" class="btn primary sm" data-job-review="push">รับทราบ + อัปเดตแผนที่ลงไว้</button><button type="button" class="btn sm" data-job-review="ok">รับทราบ (ปรับแผนเอง)</button></div><small class="hint">"อัปเดตแผน" คัดลอก ${JB_SHARED.map(k=>JB_LABEL[k]).join(' · ')} ที่เปลี่ยนไปใส่ทุกแผนของใบรับคำร้องนี้ · วันที่ คน และรายละเอียดรายวันให้ปรับเองในแผน</small>`:'<small class="hint">Planner จะเห็นรายการนี้ในหน้าใบรับคำร้องขอรับบริการสอบเทียบ (ป้าย "รอ review")</small>'}</div>`;
}
/* รับงาน made easier (v4.85.0, user 4 Dec 2026: "ปรับตำแหน่งของการกดรับงานให้ง่ายขึ้นกว่านี้หน่อย"; chose a button on the list card +
   a bar fixed at the bottom of the form). Both use the same PN / note fields and jbAcceptDo. */
const jbPnHint=j=>j.planNo?'PN ออกให้แล้วตอน Sale ส่ง · แก้เลขได้ (แถวใน Master Plan เปลี่ยนตาม)':'ระบบเสนอเลขถัดไปของปีที่ทำงาน แก้ได้';
const jbAccFields=(j,pre)=>`<label class="jb-acf pn"><span>PN No.</span><input id="${pre}-pn" class="mono" maxlength="40" value="${esc(j.planNo||nextPlanNo(j.workYear||j.wantFrom))}" placeholder="PN-YY-NNNN" autocomplete="off" title="${esc(jbPnHint(j))}"></label>
  <label class="jb-acf note"><span>หมายเหตุถึง Sale <small>(ไม่บังคับ)</small></span><input id="${pre}-accNote" maxlength="300" placeholder="เช่น รับได้วันที่ 20 แทน" autocomplete="off"></label>`;
function jbAcceptHtml(j){
  const f=acceptFlow(j);
  return `<div class="jb-acb-in"><div class="jb-acb-t"><b>${isPlanner()?'Planner':'Engineer Lab'} รับงาน</b><span>${flowChip(f)} ${esc(f?f[1]:'')}</span></div>
    ${jbAccFields(j,'jb')}<button type="button" class="btn primary jb-acb-go" data-job-accept>✓ รับงาน</button></div>
    <p class="jb-acb-err" id="jbAccErr" role="alert" hidden></p>`;
}
/* the write of รับงาน — returns the accepted copy, or false (the message goes to err) */
async function jbAcceptDo(j,pnIn,noteIn,err){
  const pn=cleanPlan(pnIn||'');
  if(!PLAN_RE.test(pn)){err('PN No. ต้องเป็นรูปแบบ PN-YY-NNNN เช่น PN-26-0015','pn');return false}
  const dup=S.jobs.find(o=>o.id!==j.id&&o.planNo===pn&&o.state!=='cancelled');if(dup){err(`PN ${pn} ใช้กับใบรับคำร้องของ ${dup.customer||'ลูกค้าอื่น'} แล้ว`,'pn');return false}
  const now=new Date().toISOString();const note=String(noteIn||'').trim().slice(0,300);const was=j.planNo||'';
  try{await Store.update('jobs',j.id,{state:'accepted',planNo:pn,acceptedAt:now,acceptedBy:S.me||null,acceptNote:note,updatedAt:now,updatedBy:S.me||null});
    const x=Object.assign({},j,{state:'accepted',planNo:pn,acceptedAt:now,acceptedBy:S.me||null,acceptNote:note});const f=acceptFlow(x);
    toast(`รับงาน ${pn} แล้ว${f?` · ${FLOW[f[0]].th} (${f[1]})`:''}`);
    /* another PN typed: the Master Plan rows sent under the old one follow (mp-jobs.js), then the meters are sent again */
    if(was&&was!==pn&&typeof mpjRenamePn==='function')await mpjRenamePn(was,pn,String(j.wantFrom||ymd(new Date())).slice(0,7));
    if(typeof jbToMp==='function')jbToMp(x);/* meters → Master Plan */
    if(was!==pn)jbGaFollow(x);/* รถ GA plans carry the new PN (v4.92.0) */
    return x}
  catch(e){err(errText(e));noteWriteError(e);return false}
}
/* the quick accept dialog of a list card: the request in brief + PN + note, without opening the whole form */
function jbQuickAcc(id){
  const j=jbById(id);if(!j||!jbCanAccept()||j.state!=='pending')return;
  let d=$('#jbQAccDlg');
  if(!d){d=document.createElement('dialog');d.id='jbQAccDlg';d.className='confirm-dlg jbq-dlg';d.setAttribute('aria-labelledby','jbqT');document.body.appendChild(d);
    d.addEventListener('click',e=>{const b=e.target.closest('[data-jbq]');if(!b){if(e.target===d)d.close();return}const k=b.dataset.jbq;
      if(k==='ok'){jbQuickGo(d);return}d.close();if(k==='open')openJob(d._id)});
    d.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();jbQuickGo(d)}})}
  d._id=id;d._busy=false;const k=jbKinds(j);const f=acceptFlow(j);const lead=jbLead(j);
  const svc=jbSvcList(j.svcType).map(v=>(JB_SVC.find(x=>x[0]===v)||[])[1]).filter(Boolean).join(' + ');
  const tags=(j.items||[]).map(it=>String(it.tag||'').trim()).filter(Boolean);
  const row=(dt,dd)=>`<div><dt>${dt}</dt><dd>${dd}</dd></div>`;
  d.innerHTML=`<div class="jbq-wrap">
    <header class="jbq-hd"><div><h2 id="jbqT">รับงาน <span class="mono">${esc(jbNo(j))}</span></h2><p>${esc(j.customer||'—')}${j.location?' · '+esc(j.location):''}</p></div>${flowChip(f)}</header>
    <dl class="jbq-dl">${row('Sale',esc(j.sale||'—'))}${row('บริการ',esc(svc||'—'))}
      ${row('เครื่อง',`${[k.fm?`Flow Meter ${k.fm}`:'',k.ins?`Instrument ${k.ins}`:''].filter(Boolean).join(' · ')||'ยังไม่มีเครื่อง'}${tags.length?`<small>${esc(tags.slice(0,6).join(', '))}${tags.length>6?` และอีก ${tags.length-6}`:''}</small>`:''}`)}
      ${row('ลูกค้าต้องการ',`${esc(jbWant(j))}${lead!=null?`<small class="${jbShort(j)?'bad':''}">${lead<0?'ส่งหลังวันงาน':`ล่วงหน้า ${lead} วันทำงาน`}</small>`:''}`)}
      ${row('รับคำร้อง',`${esc(jbWhen(j.bookedAt))}${f?`<small class="${f[0]==='delay'?'bad':''}">${esc(f[1])}</small>`:''}`)}</dl>
    ${j.detail?`<p class="jbq-det">${esc(j.detail)}</p>`:''}
    ${j.note?`<p class="jb-pnote"><b>รายละเอียดงานถึง Planner:</b> ${esc(j.note)}</p>`:''}
    <div class="jbq-f">${jbAccFields(j,'jbq')}</div><p class="hint jbq-hint">${esc(jbPnHint(j))} · การรับงาน = ยืนยันว่ารับทราบแล้ว และบันทึกเวลาตอบรับ</p>
    <p class="jb-acb-err" id="jbqErr" role="alert" hidden></p>
    <div class="confirm-act"><button type="button" class="btn" data-jbq="close">ยกเลิก</button><button type="button" class="btn" data-jbq="open">ดูใบรับคำร้องเต็ม</button><button type="button" class="btn primary" data-jbq="ok">✓ รับงาน</button></div></div>`;
  d.showModal();setTimeout(()=>{const b=d.querySelector('[data-jbq="ok"]');if(b)b.focus()},30);
}
async function jbQuickGo(d){
  if(d._busy)return;const j=jbById(d._id);if(!j||j.state!=='pending'){d.close();return}
  const ok=d.querySelector('[data-jbq="ok"]');const e=d.querySelector('#jbqErr');
  const err=(m,at)=>{e.textContent=m;e.hidden=!m;if(at==='pn'){const p=d.querySelector('#jbq-pn');if(p)p.focus()}};
  err('');d._busy=true;ok.disabled=true;
  const x=await jbAcceptDo(j,(d.querySelector('#jbq-pn')||{}).value,(d.querySelector('#jbq-accNote')||{}).value,err);
  d._busy=false;ok.disabled=false;if(!x)return;
  d.close();if(typeof fillJobs==='function')fillJobs();jbAccAsk(x)/* ลงแผนงานเลยไหม */;
}
function jbPlansHtml(j){
  const ps=jbPlans(j);
  return `<div class="jb-plans" id="jbPlans"><div class="jb-ph"><b>แผนรายวันจากใบรับคำร้องนี้ (${ps.length})</b></div>
    ${ps.length?`<ul>${ps.map(t=>`<li><button type="button" class="jb-pl" data-edit="${esc(t.id)}"><span class="num">${esc(fmtDay(t.date))} · ${esc(pName(t))}</span><span>${esc(typeLabel(t))}${(t.staffIds||[]).length?' · '+esc(teamNames(t).join(', ')):' · ยังไม่จัดคน'}</span>${noStatus(t)?'':`<span class="ncr-st" style="--c:${(STATUS[t.status]||STATUS.planned).color}">${esc(stTh(t.status))}</span>`}${flowChip(planFlow(t))}</button></li>`).join('')}</ul>`
      :'<p class="hint">ยังไม่ลงแผน · กด "+ ลงแผนรายวัน" ข้างปุ่ม PDF ด้านล่าง ระบบนำข้อมูลจากใบรับคำร้องไปกรอกในแผนให้ (ลูกค้า สถานที่ ผู้ติดต่อ Sale รายละเอียด PN วันที่) ไม่ต้องพิมพ์ซ้ำ</p>'}</div>`;
}
function jbErr(m){const e=$('#jbErr');if(e){e.textContent=m||'';e.hidden=!m;if(m)e.scrollIntoView({block:'nearest'})}}
/* ---------- the form's right column + section menu (v4.70.0): what is filled, what is missing, where the request is on its road ---------- */
const jbFilledRow=it=>JB_ITEM_F.some(k=>it[k]&&k!=='kind'&&!(k==='product'&&/^(Flowmeter|Instrument)$/.test(it[k])))||(it.witness||[]).length;
function jbMissing(v,items){
  const L=items||(jbEdit&&jbEdit.items)||[];
  return [['cust',!v.customer&&'บริษัท / ลูกค้า (ภาษาอังกฤษ)'],['cust',!v.customerTh&&'บริษัท / ลูกค้า (ภาษาไทย)'],['cust',!v.location&&'สถานที่ทำงาน / Plant'],['cust',!v.sale&&'Contact Sale'],
    ['svc',!v.svcType&&'ความต้องการรับบริการ'],['svc',!v.wantFrom&&'วันที่ลูกค้าต้องการ'],
    ['items',L.some(it=>!String(it.tag||'').trim()&&jbFilledRow(it))&&'TAG No. ของเครื่องที่กรอกไว้']].filter(x=>x[1]);
}
function jbSideSync(){
  const el=$('#jbSide');if(!el||!jbEdit)return;const j=jbEdit.id?jbById(jbEdit.id):null;const v=jbRead();
  const miss=jbMissing(v);const k=jbKinds(v);const pn=j&&j.planNo;
  const row=(t,d)=>`<div><dt>${t}</dt><dd>${d||'—'}</dd></div>`;
  el.innerHTML=`<div class="jbs-card jbs-pn"><span>เลขที่คำร้อง (PN No.)</span><b class="mono">${esc(pn||nextPlanNo(v.workYear))}</b><small>${pn?esc(`ปีที่ทำงาน 20${jbPnYear(pn)}`):jbIsDraft(j)?'ฉบับร่าง · ออกเลขให้เมื่อกดส่ง':'ออกให้เมื่อกดส่ง'}</small>
      <div class="jbs-state">${j&&!jbIsDraft(j)?`${jbStatePill(j)}${jbNeedsReview(j)?'<span class="jb-rev">รอ review</span>':''}${flowChip(jobFlow(j))}`:'<span class="ncr-st" style="--c:var(--muted)">ฉบับร่าง · ยังไม่ส่ง</span>'}</div></div>
    <div class="jbs-card"><dl class="jbs-dl">${row('ลูกค้า',esc(v.customer)+(v.customerTh?`<br><small>${esc(v.customerTh)}</small>`:''))}${row('สถานที่',esc(v.location))}${row('Sale',esc(v.sale))}${row('ลูกค้าต้องการ',v.wantFrom?esc(fmtDay(v.wantFrom)):'')}${row('บริการ',jbSvcList(v.svcType).map(x=>esc(jbSvcShort[x])).join(' + '))}</dl></div>
    <div class="jbs-card jbs-meters"><div class="fm"><b>${k.fm}</b><span>Flow Meter</span></div><div class="ins"><b>${k.ins}</b><span>Instrument</span></div><div><b>${k.jn}<small>/${k.n}</small></b><span>มี JOB No.</span></div></div>
    ${jbEdit.ed?(miss.length?`<div class="jbs-card jbs-miss"><b>ยังขาด ${miss.length} ช่อง</b><ul>${miss.map(([s,l])=>`<li><button type="button" class="lnk" data-jbs-go="${s}">${esc(l)}</button></li>`).join('')}</ul></div>`
      :`<div class="jbs-card jbs-ok">✓ กรอกช่องที่ต้องใช้ครบแล้ว${k.n?'':' · ยังไม่มีรายการเครื่อง'}</div>`):''}
    ${j&&!jbIsDraft(j)?`<div class="jbs-card"><b class="jbs-h">เส้นทางงาน</b>${jbPathHtml(j,null,'v')}</div>`:''}`;
  const sm=new Set(miss.map(x=>x[0]));
  ['cust','svc','items','extra','flow'].forEach(id=>{const d=$('#jbn-'+id);if(d)d.className=sm.has(id)?'miss':(id==='cust'||id==='svc'||id==='items'&&k.n)?'ok':''});
}
let jbSideT=0;const jbSideSoon=()=>{clearTimeout(jbSideT);jbSideT=setTimeout(jbSideSync,120)};
/* the section menu follows the scroll of the form */
/* v4.70.1: the section whose top has passed the upper third of the scroll box is the current one;
   scrolled to the bottom = the last section (the old "first section still on screen" rule stuck on
   the one before when its last line stayed visible, and never reached the last section) */
let jbSpyOn=false,jbSpyRaf=0;
function jbNavScroller(){let el=$('#jbBody');while(el&&el!==document.body&&el.scrollHeight<=el.clientHeight+2)el=el.parentElement;return el&&el!==document.body?el:null}
function jbNavMark(){
  jbSpyRaf=0;const root=$('#jbBody');if(!root||!root.isConnected)return;
  const secs=[...root.querySelectorAll('.jbf-sec')].filter(s=>s.offsetParent!==null);if(!secs.length)return;
  const sc=jbNavScroller(),r=sc?sc.getBoundingClientRect():{top:0,height:document.documentElement.clientHeight};
  const line=r.top+Math.max(60,r.height*.3);
  let best=secs[0];secs.forEach(s=>{if(s.getBoundingClientRect().top<=line)best=s});
  if(sc&&sc.scrollTop>0&&sc.scrollTop+sc.clientHeight>=sc.scrollHeight-4)best=secs[secs.length-1];
  root.querySelectorAll('.jbf-nav [data-jbs-go]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.jbsGo===best.dataset.jbs)));
}
function jbNavSoon(){if(!jbSpyRaf)jbSpyRaf=requestAnimationFrame(jbNavMark)}
function jbNavSpy(){
  jbNavMark();jbNavSoon();if(jbSpyOn)return;jbSpyOn=true;
  document.addEventListener('scroll',e=>{const root=$('#jbBody'),t=e.target;if(root&&root.isConnected&&(t===document||(t.nodeType===1&&t.contains(root))))jbNavSoon()},true);
  window.addEventListener('resize',jbNavSoon);
}
document.addEventListener('input',e=>{if(e.target.closest&&e.target.closest('#jbBody'))jbSideSoon()});
document.addEventListener('change',e=>{if(e.target.closest&&e.target.closest('#jbBody'))jbSideSoon()});
document.addEventListener('click',e=>{
  const go=e.target.closest('[data-jbs-go]');if(go){const s=$('#jbs-'+go.dataset.jbsGo);if(s){s.scrollIntoView({block:'start',behavior:reduceMotion()?'auto':'smooth'});const f=s.querySelector('input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled])');if(f&&go.closest('.jbs-miss'))setTimeout(()=>f.focus({preventScroll:true}),350)}return}
  const mo=e.target.closest('[data-jbit-more]');if(mo&&jbEdit){const id=mo.dataset.jbitMore;jbEdit.open.has(id)?jbEdit.open.delete(id):jbEdit.open.add(id);$('#jbItems').innerHTML=jbItemsHtml();
    const b=document.querySelector(`#jbItems [data-jbit-more="${CSS.escape(id)}"]`);if(b)b.focus();return}
  if(e.target.closest('#jbDlg'))jbSideSoon();
});
function jbRead(){
  const g=k=>{const el=$('#jb-'+k);return el?String(el.value||'').trim():''};
  const r=k=>(document.querySelector(`input[name="jb-${k}"]:checked`)||{}).value||'';
  const c=k=>[...document.querySelectorAll(`[data-jbchk="${k}"]:checked`)].map(x=>x.value);
  const items=(jbEdit?jbEdit.items:[]).map(it=>{const o={id:it.id,witness:(it.witness||[]).slice()};JB_ITEM_F.forEach(k=>{o[k]=String(it[k]||'').trim()});
      if(it.jobOpen)o.jobOpen=it.jobOpen;if(it.jobReq)o.jobReq=it.jobReq;/* เปิด JOB records (v4.71.0) */return o})
    .filter(it=>JB_ITEM_F.some(k=>it[k]&&k!=='kind'&&!(k==='product'&&(it[k]==='Flowmeter'||it[k]==='Instrument')))||it.witness.length);/* a row with only the default Product / kind is an unused row */
  const certSame=!!($('#jb-certSame')||{}).checked;
  return {workYear:g('workYear')||jbYearOf(''),svcType:[...document.querySelectorAll('input[name="jb-svcType"]:checked')].map(x=>x.value).join(','),customer:g('customer'),customerTh:g('customerTh'),address:g('address'),location:g('location'),contact:g('contact'),contactTel:'',email:g('email'),reqEmail:g('reqEmail'),sale:g('sale'),poNo:g('poNo'),
    certSame,certName:certSame?'':g('certName'),certAddress:certSame?'':g('certAddress'),items,qty:items.length?`${items.length} เครื่อง`:'',
    reports:c('reports'),reportOther:g('reportOther'),materialBy:r('materialBy'),materials:c('materials'),adjust:r('adjust'),adjustPoints:g('adjustPoints'),highPressure:!!($('#jb-highPressure')||{}).checked,
    installBy:r('installBy'),disconnectDate:g('disconnectDate'),installDate:g('installDate'),transportBy:r('transportBy'),receiveDate:g('receiveDate'),returnDate:g('returnDate'),receiveTime:g('receiveTime'),returnTime:g('returnTime'),transportCargo:g('transportCargo'),
    materialNote:g('materialNote'),adjustNote:g('adjustNote'),installNote:g('installNote'),transportNote:g('transportNote'),/* not printed (v4.90.1) */
    line:jbLineOfItems(items,jbEdit?jbEdit.line:'fm'),/* the kinds of its meters: fm / ins / fm,ins (v4.57.0) */wantFrom:g('wantFrom'),detail:g('detail'),note:g('note')};
    /* jobType / jobTypeOther / wantTo / period / teamNeed / urgent are not in the form since v4.68.0: left out, so an older value stays (note is back in v4.89.3) */
}
const jbText=(k,v)=>Array.isArray(v)?(k==='items'?v.map(it=>it.tag||'?').join(', '):v.join(', ')):v===true?'ใช่':v===false?'ไม่':k==='svcType'?(jbSvcList(v).map(s=>(JB_SVC.find(x=>x[0]===s)||[])[1]).join(' + ')||v||''):(k==='materialBy'||k==='installBy'||k==='transportBy')?(JB_BY[v]||''):k==='adjust'?(v==='accept'?'ACCEPT':v==='notaccept'?'NOT ACCEPT':''):
  k==='jobType'?jbTypeName({jobType:v}):k==='line'?(lineList(v).map(x=>LINE_ANY[x].name).join(' + ')||'On-Site'):k==='period'?((PERIOD[v]||{}).name||v):/(Date|wantFrom|wantTo)$/.test(k)&&v?fmtDay(v):String(v==null||v===0?'':v);
/* a change in the meters list reads as the tags plus what changed in them */
const jbItemsKey=l=>(l||[]).map(it=>JB_ITEM_F.filter(k=>k!=='lab'&&k!=='jobNo').map(k=>it[k]||'').join('|')+'|'+(it.witness||[]).join(',')).join('#');/* the lab's Lab / JOB No. do not ask the Planner for a review *//* บันทึกร่าง (v4.91.0): a new request or a draft kept as ฉบับร่าง — needs only one customer name; nothing goes to Master Plan / the Planner */
async function saveJobDraft(){
  if(!jbEdit||!canBook())return false;const v=jbRead();const old=jbEdit.id?jbById(jbEdit.id):null;
  if(old&&!jbIsDraft(old))return false;if(old&&!jbDraftMine(old)){jbErr('ฉบับร่างนี้เป็นของคนอื่น');return false}
  if(!v.customer&&!v.customerTh){jbErr('ใส่ชื่อลูกค้าอย่างน้อย 1 ภาษา ก่อนบันทึกร่าง');const el=$('#jb-customer');if(el)el.focus();return false}
  const id=jbEdit.id||newId('jb');const now=new Date().toISOString();
  const data=Object.assign({},old||{},v,{state:'draft',updatedAt:now,updatedBy:S.me||null});delete data.id;
  data.items=(data.items||[]).map(it=>{const x=Object.assign({},it);delete x.jobNo;delete x.jobOpen;delete x.jobReq;return x});/* no JOB No. before it is sent */
  if(!old)Object.assign(data,{createdAt:now,createdBy:S.me||null});
  const btn=$('#jbDraft');if(btn)btn.disabled=true;
  try{await Store.set('jobs',id,data);jbEdit.saved=true;$('#jbDlg').close();toast(`บันทึกฉบับร่างแล้ว · ${data.customer||data.customerTh} · เปิดต่อได้ที่แท็บ "ฉบับร่าง"`);return true}
  catch(err){jbErr(errText(err));noteWriteError(err);return false}
  finally{if(btn)btn.disabled=false}
}
async function saveJob(){
  if(!jbEdit||!canBook())return;const v=jbRead();
  const need=[['svcType','เลือกความต้องการรับบริการ (In-house / On-site / Mobile)'],['customer','ใส่ชื่อลูกค้าภาษาอังกฤษ'],['customerTh','ใส่ชื่อลูกค้าภาษาไทย'],['location','ใส่สถานที่'],['sale','เลือก Sale'],['wantFrom','เลือกวันที่ลูกค้าต้องการ']].find(([k])=>!v[k]);/* หัวข้องาน / รายละเอียด no longer required (v4.68.0) */
  {const bad=v.items.findIndex(it=>!it.tag);if(bad>=0){jbErr(`ใส่ TAG No. ของเครื่องที่ ${bad+1} (หรือลบแถวที่ไม่ใช้)`);const el=document.querySelector(`[data-jbit="${bad}|tag"]`);if(el)el.focus();return}}
  /* เปิด JOB (v4.71.0): a JOB field this form did not change takes the stored value (the Planner / Lab may have opened, approved or
     refused meanwhile — written at once by jbItemPut); only the Planner / Lab write a JOB No. */
  {const o0=jbEdit.id?jbById(jbEdit.id):null;const oi=new Map(((o0&&o0.items)||[]).map(x=>[x.id,x]));const base=jbEdit.base||new Map();
    v.items.forEach(it=>{const o=oi.get(it.id),b=base.get(it.id);
      if(o&&b){const s=jbJobSnap(o),cur=jbJobSnap(it);
        ['jobNo','lab','jobOpen','jobReq'].forEach(k=>{if(cur[k]!==b[k]||s[k]===b[k])return;
          if(k==='jobNo'||k==='lab')it[k]=o[k]||'';else if(o[k])it[k]=o[k];else delete it[k]})}
      if(!jbCanOpen()){const keep=o?String(o.jobNo||'').trim().toUpperCase():'';
        if(String(it.jobNo||'').trim().toUpperCase()!==keep){it.jobNo=keep;if(o&&o.jobOpen)it.jobOpen=o.jobOpen;else delete it.jobOpen}}})}
  /* JOB No.: JB<YY>-<lab>-<NNNN>, not used twice (this request or another one) */
  {v.items.forEach(it=>{it.jobNo=String(it.jobNo||'').trim().toUpperCase()});
    const focus=i=>{const el=document.querySelector(`[data-jbit="${i}|jobNo"]`);if(el)el.focus()};
    const bad=v.items.findIndex(it=>it.jobNo&&!JB_JOBNO_RE.test(it.jobNo));if(bad>=0){jbErr(`JOB No. ของเครื่องที่ ${bad+1} ต้องเป็นรูปแบบ JB26-LAB3-0001`);focus(bad);return}
    const others=new Set(S.jobs.filter(j=>j.id!==jbEdit.id).flatMap(j=>(j.items||[]).map(it=>String(it.jobNo||'').toUpperCase())).filter(Boolean));const seen=new Set();
    const dup=v.items.findIndex(it=>{if(!it.jobNo)return false;const d=others.has(it.jobNo)||seen.has(it.jobNo);seen.add(it.jobNo);return d});
    if(dup>=0){jbErr(`JOB No. ${v.items[dup].jobNo} ของเครื่องที่ ${dup+1} ซ้ำกับเครื่องอื่น · ลบเลขแล้วกด "เปิด JOB" เพื่อออกเลขใหม่`);focus(dup);return}}
  if(need){jbErr(need[1]);const el=$('#jb-'+need[0]);if(el)el.focus();return}
  if(v.jobType==='other'&&!v.jobTypeOther){jbErr('พิมพ์ชื่อหัวข้องาน (อื่นๆ)');$('#jb-jobTypeOther').focus();return}
  if(v.wantTo&&v.wantTo<v.wantFrom){jbErr('วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม');$('#jb-wantTo').focus();return}
  const id=jbEdit.id||newId('jb');const old=jbById(id);const now=new Date().toISOString();
  if(old&&jbIsDraft(old)&&!jbDraftMine(old)){jbErr('ฉบับร่างนี้เป็นของคนอื่น');return}
  const fresh=!old||jbIsDraft(old);/* a draft being sent = a new request (v4.91.0) */
  const data=Object.assign({},old||{},v,{updatedAt:now,updatedBy:S.me||null});delete data.id;
  if(fresh)Object.assign(data,{jobNo:data.jobNo||nextJobNo(),state:'pending',bookedAt:now,bookedBy:S.me||null},old?{}:{createdAt:now,createdBy:S.me||null});
  /* เลขที่คำร้อง PN-YY-NNNN from the work year, issued at once when Sale sends (v4.65.0); a request saved before without a PN gets one now.
     A PN once issued stays (it is already in Master Plan); the Planner may change it when accepting */
  if(!data.planNo)data.planNo=nextPlanNo(data.workYear);
  /* a change after the PN by someone who is not the Planner: the Planner reviews it (user: "ต้องแจ้ง Planner ให้ review และปรับแผน") */
  let rev=false;
  if(old&&old.state==='accepted'&&!isPlanner()){
    const ch=JB_FIELDS.filter(k=>!(k in v)?false/* not in the form */:JB_NO_REVIEW.has(k)?false:(k==='workYear'||k==='customerTh')&&!old[k]?false/* older requests had no year / Thai name: filling it is not a change */:k==='items'?jbItemsKey(old.items)!==jbItemsKey(v.items):String(jbText(k,old[k]))!==String(jbText(k,v[k]))).map(k=>[k,jbText(k,old[k]),jbText(k,v[k])]);
    if(ch.length){const prev=jbNeedsReview(old)?(old.review.ch||[]):[];data.review={at:now,by:S.me||null,ch:prev.filter(p=>!ch.some(c=>c[0]===p[0])).concat(ch)};data.reviewedAt='';data.reviewedBy='';rev=true}
  }
  const btn=$('#jbSave');btn.disabled=true;
  try{await Store.set('jobs',id,data);jbEdit.saved=true;$('#jbDlg').close();if(fresh)jbDoneAsk(Object.assign({id},data));if(!fresh)jbGaFollow(Object.assign({id},data));/* รถ GA รับ / ส่งคืน follows the request (v4.92.0) */
    toast(!fresh?(rev?`บันทึก ${jbNo(data)} แล้ว · แจ้ง Planner ให้ review การแก้ไขแล้ว`:`บันทึก ${jbNo(data)} แล้ว`):`ส่งใบรับคำร้อง ${data.planNo} แล้ว · รับคำร้องเมื่อ ${jbWhen(now)} · รอ Planner รับงาน`);
    /* meters → Master Plan FM / INS (js/features/mp-jobs.js); prev = Tags as they were, so a corrected Tag renames its row (v4.74.2) */
    {const oi=new Map(((old&&old.items)||[]).map(x=>[x.id,x]));const prev={};
      (data.items||[]).forEach(it=>{const o=oi.get(it.id);if(o&&String(o.tag||'').trim()&&mdKey(o.tag)!==mdKey(it.tag))prev[it.id]=o.tag});
      if(data.planNo&&typeof jbToMp==='function')jbToMp(Object.assign({id},data),{prev});
      const gone=((old&&old.items)||[]).filter(o=>String(o.tag||'').trim()&&!(data.items||[]).some(it=>it.id===o.id));
      if(old&&old.planNo&&gone.length)setTimeout(()=>toast(`ลบ ${gone.map(o=>o.tag).join(', ')} ออกจากใบรับคำร้องแล้ว · แถวใน Master Plan ยังอยู่ — ลบที่หน้า Master Plan (ปุ่ม ตรวจแถวซ้ำ) ถ้าไม่ใช้แล้ว`),2200)}
    /* a JOB No. set / changed here goes to every Master Plan month and every plan of this PN (jobNoLink, v4.69.0) */
    if(data.planNo&&typeof jobNoLink==='function'){const oi=new Map(((old&&old.items)||[]).map(x=>[x.id,x]));
      const ch=(data.items||[]).filter(it=>{const o=oi.get(it.id);return it.tag&&(o?String(o.jobNo||'').toUpperCase()!==String(it.jobNo||'').toUpperCase():!!it.jobNo)});
      if(ch.length)(async()=>{const said=new Set();for(const it of ch)(await jobNoLink({pn:data.planNo,tag:it.tag,kind:jbItemKind(it,data),jobNo:it.jobNo,skip:{job:true}})).forEach(x=>said.add(x));
        if(said.size)toast(`JOB No. ส่งไปที่ ${[...said].join(' · ')} แล้ว`)})()}}
  catch(err){jbErr(errText(err));noteWriteError(err)}
  finally{btn.disabled=false}
}
/* ---------- เปิด JOB actions (v4.71.0). A meter already saved in the request is written at once (only its lab / jobNo / jobOpen /
   jobReq — never the rest of an unsaved form); a meter not saved yet changes in the form and is saved with ส่ง / บันทึก ---------- */
const jbJobSnap=x=>({jobNo:String(x.jobNo||'').trim().toUpperCase(),lab:x.lab||'',jobOpen:x.jobOpen?JSON.stringify(x.jobOpen):'',jobReq:x.jobReq?JSON.stringify(x.jobReq):''});
function jbWhyAsk(title,msg,ok,need,ph){
  let d=$('#jbWhyDlg');
  if(!d){d=document.createElement('dialog');d.id='jbWhyDlg';d.className='confirm-dlg';d.setAttribute('aria-labelledby','jbWhyT');document.body.appendChild(d)}
  d.innerHTML=`<form class="confirm-wrap" method="dialog"><h2 id="jbWhyT">${esc(title)}</h2><p>${esc(msg)}</p>
    <div class="field"><label for="jbWhyIn">เหตุผล${need?' <b class="req">*</b>':' <small>(ไม่บังคับ)</small>'}</label><textarea id="jbWhyIn" rows="3" maxlength="300" placeholder="${esc(ph||'')}"></textarea><p class="form-err" id="jbWhyErr" hidden></p></div>
    <div class="confirm-act"><button type="button" class="btn" data-why="no">ยกเลิก</button><button type="button" class="btn primary" data-why="yes">${esc(ok)}</button></div></form>`;
  return new Promise(res=>{
    const done=v=>{d.removeEventListener('click',onClick);d.removeEventListener('cancel',onCancel);if(d.open)d.close();res(v)};
    const onClick=e=>{const b=e.target.closest('[data-why]');if(!b){if(e.target===d)done(null);return}
      if(b.dataset.why==='no')return done(null);const v=$('#jbWhyIn').value.trim();
      if(need&&!v){const er=$('#jbWhyErr');er.textContent='ใส่เหตุผล';er.hidden=false;$('#jbWhyIn').focus();return}done(v)};
    const onCancel=e=>{e.preventDefault();done(null)};
    d.addEventListener('click',onClick);d.addEventListener('cancel',onCancel);d.showModal();setTimeout(()=>$('#jbWhyIn').focus(),30)});
}
/* write fields of one meter: stored meter → Store.update now; else the form only. → 'saved' | 'form' | null (failed) */
async function jbItemPut(i,fields,btn){
  const it=jbEdit.items[i];const j=jbEdit.id?jbById(jbEdit.id):null;const st=j&&(j.items||[]).find(x=>x.id===it.id);
  Object.assign(it,fields);Object.keys(fields).forEach(k=>{if(fields[k]==null)delete it[k]});
  if(!st){jbItemsRedraw(i);jbSideSoon();return 'form'}
  const now=new Date().toISOString();if(btn)btn.disabled=true;
  try{const items=j.items.map(x=>{if(x.id!==it.id)return x;const y=Object.assign({},x,fields);Object.keys(fields).forEach(k=>{if(fields[k]==null)delete y[k]});return y});
    await Store.update('jobs',j.id,{items,updatedAt:now,updatedBy:S.me||null});
    const nb=items.find(x=>x.id===it.id);if(jbEdit.base)jbEdit.base.set(it.id,jbJobSnap(nb));/* the form's later save sees no change of its own here */
    jbItemsRedraw(i);jbSideSoon();return 'saved'}
  catch(err){jbErr(errText(err));noteWriteError(err);return null}
  finally{if(btn)btn.disabled=false}
}
async function jbOpenItem(i,btn){
  const it=jbEdit&&jbEdit.items[i];if(!it||!jbEdit.ed)return;const n=i+1;
  if(String(it.jobNo||'').trim())return;
  const ctx=jbDueCtx();const due=jbIsDue(ctx,it);const wait=jbReqWait(it);
  if(!jbCanOpen()||(!due&&!isPlanner())){jbErr('เปิด JOB ได้เฉพาะ Planner / Engineer (Lab) เมื่อถึงกำหนด · ก่อนกำหนดต้องให้ Planner อนุมัติ');return}
  if(!String(it.tag||'').trim()){jbErr(`ใส่ TAG No. ของเครื่องที่ ${n} ก่อนเปิด JOB`);const el=document.querySelector(`[data-jbit="${i}|tag"]`);if(el)el.focus();return}
  if(!it.lab){jbErr(`เลือก Lab ของเครื่องที่ ${n} ก่อน แล้วกดเปิด JOB (เลข JOB No. มีรหัส Lab อยู่ในเลข)`);const s=document.querySelector(`[data-jbit="${i}|lab"]`);if(s)s.focus();return}
  let why='';
  if(!due){/* the Planner, before the meter's date: an approval of Sale's request, or opening early by itself */
    if(wait){if(!await askConfirm('อนุมัติเปิด JOB ก่อนกำหนด?',`เครื่อง ${it.tag} · กำหนด ${fmtDay(jbItemDue(ctx,it))}\nขอโดย ${jbWhoShort(it.jobReq.by)}${it.jobReq.why?' · '+it.jobReq.why:''}\nระบบจะออกเลข JOB No. ตาม Lab ${jbLabCode(it.lab)} ให้ทันที`,'อนุมัติ · เปิด JOB'))return}
    else{const w=await jbWhyAsk('เปิด JOB ก่อนกำหนด?',`เครื่อง ${it.tag} ยังไม่ถึงกำหนด (${fmtDay(jbItemDue(ctx,it))}) · ระบบจะติดป้าย "เปิดก่อนกำหนด" ไว้ที่เครื่องนี้`,'เปิด JOB ก่อนกำหนด',false,'เช่น ลูกค้าต้องใช้เลขออก PO');if(w==null)return;why=w}}
  jbErr('');
  const j=jbEdit.id?jbById(jbEdit.id):null;const st=j&&(j.items||[]).find(x=>x.id===it.id);
  if(st&&String(st.jobNo||'').trim()){Object.assign(it,{jobNo:st.jobNo,lab:st.lab,jobOpen:st.jobOpen,jobReq:st.jobReq});jbItemsRedraw(i);toast(`เครื่องนี้เปิด JOB แล้ว (${st.jobNo})`);return}
  const no=jbNextJobNo(it.lab);if(typeof mpjJobNoFree==='function'&&!mpjJobNoFree(no,it.id)){jbErr(`เลข ${no} ถูกใช้แล้ว · ลองกดอีกครั้ง`);return}
  const now=new Date().toISOString();const r=wait?it.jobReq:null;
  const open={at:now,by:S.me||null,early:!due,why:r?(r.why||''):why,...(r?{reqBy:r.by||null}:{})};
  const res=await jbItemPut(i,Object.assign({lab:it.lab,jobNo:no,jobOpen:open},r?{jobReq:Object.assign({},r,{st:'ok',ansAt:now,ansBy:S.me||null})}:{}),btn);if(!res)return;
  if(res==='saved'&&j.planNo&&typeof jobNoLink==='function'){const said=await jobNoLink({pn:j.planNo,tag:st.tag,kind:jbItemKind(st,j),jobNo:no,skip:{job:true}});
    toast(`เปิด JOB ${no} แล้ว${!due?' (ก่อนกำหนด)':''}${said.length?` · ส่งไปที่ ${said.join(' · ')}`:''}`)}
  else toast(`เปิด JOB ${no} แล้ว${!due?' (ก่อนกำหนด)':''}${res==='form'?' · บันทึกเมื่อกดส่ง / บันทึกใบรับคำร้อง':''}`);
}
async function jbAskItem(i,btn){
  const it=jbEdit&&jbEdit.items[i];if(!it||!jbEdit.ed||String(it.jobNo||'').trim())return;
  if(!String(it.tag||'').trim()){jbErr(`ใส่ TAG No. ของเครื่องที่ ${i+1} ก่อน`);return}
  const ctx=jbDueCtx();
  const w=await jbWhyAsk('ขอเปิด JOB No. ก่อนกำหนด',`เครื่อง ${it.tag} · กำหนด ${fmtDay(jbItemDue(ctx,it))} · คำขอจะส่งให้ Planner อนุมัติ แล้วระบบจะออกเลข JOB No. ให้`,'ส่งคำขอ',true,'เช่น ลูกค้าต้องใช้เลข JOB ออก PO ล่วงหน้า');if(w==null)return;
  jbErr('');const res=await jbItemPut(i,{jobReq:{at:new Date().toISOString(),by:S.me||null,why:w,st:'wait'}},btn);
  if(res)toast(res==='saved'?`ส่งคำขอเปิด JOB ของ ${it.tag} ให้ Planner แล้ว`:`ขอเปิด JOB ของ ${it.tag} · ส่งให้ Planner เมื่อกดส่ง / บันทึกใบรับคำร้อง`);
}
async function jbRejectItem(i,btn){
  const it=jbEdit&&jbEdit.items[i];if(!it||!isPlanner()||!jbReqWait(it))return;
  const w=await jbWhyAsk('ไม่อนุมัติเปิด JOB ก่อนกำหนด',`เครื่อง ${it.tag} · ขอโดย ${jbWhoShort(it.jobReq.by)}${it.jobReq.why?' · '+it.jobReq.why:''}`,'ไม่อนุมัติ',true,'เช่น รอให้ถึงวันรับเครื่องก่อน');if(w==null)return;
  const now=new Date().toISOString();const res=await jbItemPut(i,{jobReq:Object.assign({},it.jobReq,{st:'no',ans:w,ansAt:now,ansBy:S.me||null})},btn);
  if(res)toast(`ไม่อนุมัติเปิด JOB ของ ${it.tag} แล้ว`);
}
async function acceptJob(btn){
  const j=jbEdit&&jbById(jbEdit.id);if(!j||!jbCanAccept()||j.state!=='pending'||(btn&&btn.disabled))return;
  const e=$('#jbAccErr');const err=(m,at)=>{if(e){e.textContent=m;e.hidden=!m}else if(m)jbErr(m);if(at==='pn'){const p=$('#jb-pn');if(p)p.focus()}};
  err('');if(btn)btn.disabled=true;
  const x=await jbAcceptDo(j,($('#jb-pn')||{}).value,($('#jb-accNote')||{}).value,err);
  if(btn)btn.disabled=false;if(!x)return;
  if($('#jbDlg').open&&jbEdit&&jbEdit.id===j.id)openJob(j.id);
  jbAccAsk(x)/* ลงแผนงานเลยไหม */;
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
  try{await Store.update('jobs',j.id,{state:'cancelled',cancelReason:why,cancelledAt:now,cancelledBy:S.me||null,updatedAt:now,updatedBy:S.me||null});$('#jbDlg').close();toast(`ยกเลิก ${jbNo(j)} แล้ว`);jbGaFollow(Object.assign({},j,{state:'cancelled',cancelReason:why}))}
  catch(err){jbErr(errText(err));noteWriteError(err)}
}
/* delete a request with everything linked to it (user, 2 Dec 2026: "ถ้าลบ ใบคำร้อง PN-xx-xxxx ทั้งหมดที่ link ในระบบจะต้องลบออกไปด้วย"; chose
   Master Plan rows of every month · Check Sheets · Lab steps · plans in Weekly Plan Onsite — but a plan already worked on (done / not done,
   an NCR, after-job documents or a summary) stays as a record, with the Check Sheets made for it · a list of everything + typing the PN to
   confirm · Admin / Planner only). Order: Lab → Check Sheets → Master Plan → plans → the request last, so a failure leaves it to retry. */
function jbPlanKeepWhy(t){
  const st=t.status||'planned';const w=[];
  if(st==='done')w.push('เสร็จแล้ว');else if(st==='notdone')w.push('ไม่เสร็จ');else if(!['planned','postponed','cancelled'].includes(st))w.push(stTh(st));
  if(typeof ncrOfTask==='function'&&ncrOfTask(t))w.push('มี NCR');
  if(typeof reportsOf==='function'&&reportsOf(t).length)w.push('มีเอกสารหลังจบงาน');
  if(t.doneSum)w.push('สรุปงานแล้ว');
  return w.join(' · ');
}
async function jbDelScan(j){
  await jbLoadPlans(j);const pn=j.planNo?mpjPn(j.planNo):'';const ids=new Set((j.items||[]).map(it=>it.id));
  const pm=new Map();jbPlans(j).forEach(t=>pm.set(t.id,t));
  if(pn)S.tasks.concat([...known.values()],ALL.data||[]).forEach(t=>{if(t&&mpjPn(t.planNo)===pn&&!isLeave(t))pm.set(t.id,t)});
  const plans=[],keep=[];[...pm.values()].sort(byTime).forEach(t=>{const w=jbPlanKeepWhy(t);if(w)keep.push({t,w});else plans.push(t)});
  const delT=new Set(plans.map(t=>t.id)),keepT=new Set(keep.map(x=>x.t.id));
  const checks=(S.checks||[]).filter(c=>(c.jobId===j.id||ids.has(c.itemId)||delT.has(c.taskId))&&!keepT.has(c.taskId));
  const keepCs=(S.checks||[]).filter(c=>keepT.has(c.taskId)&&(c.jobId===j.id||ids.has(c.itemId))).length;
  const lab=(S.lab||[]).filter(r=>r.jobId===j.id||ids.has(r.id)||ids.has(r.itemId));
  const mp=[];const seen=new Set();const addMp=(ent,r)=>{const k=ent+'|'+r.id;if(!r||!r.id||seen.has(k))return;seen.add(k);mp.push({ent,r})};
  for(const ent of ['mpfm','mpins']){
    if(pn){const rs=await Store.where(ent,'reqNo','==',j.planNo);rs.forEach(r=>addMp(ent,r))}
    /* v4.83.0: the open month holds both stores (old Instrument rows carry _ent 'mpins') */
    if(S.mpRows&&S.mpKey)S.mpRows.forEach(r=>{if(mpRowEnt(r)===ent&&((pn&&mpjPn(r.reqNo)===pn)||ids.has(r.itemId)))addMp(ent,r)})}
  return {plans,keep,checks,keepCs,lab,mp};
}
async function deleteJob(){
  const j=jbEdit&&jbById(jbEdit.id);if(!j)return;
  if(!isPlanner()){toast('ลบใบรับคำร้องได้เฉพาะ Admin / Planner');return}
  const btn=$('#jbDel');const old=btn.textContent;btn.disabled=true;btn.textContent='กำลังตรวจข้อมูลที่เชื่อมกัน…';
  let L;try{L=await jbDelScan(j)}catch(err){toast('อ่านข้อมูลที่เชื่อมกันไม่สำเร็จ · '+errText(err));return}finally{btn.disabled=false;btn.textContent=old}
  jbDelAsk(j,L);
}
function jbDelAsk(j,L){
  let d=$('#jbDelDlg');
  if(!d){d=document.createElement('dialog');d.id='jbDelDlg';d.className='confirm-dlg jbd-dlg';d.setAttribute('aria-labelledby','jbdT');document.body.appendChild(d);
    d.addEventListener('input',e=>{if(e.target.id==='jbd-in')jbDelSync(d)});
    d.addEventListener('change',e=>{const g=e.target.closest('[data-jbd-all]');
      if(g){d.querySelectorAll(`[data-jbd-k^="${g.dataset.jbdAll}:"]`).forEach(x=>{x.checked=g.checked})}
      if(g||e.target.closest('[data-jbd-k]'))jbDelSync(d)});
    d.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='jbd-in'){e.preventDefault();if(!$('#jbd-go').disabled)$('#jbd-go').click()}});
    d.addEventListener('click',e=>{if(e.target===d&&!d._busy){d.close();return}const b=e.target.closest('[data-jbd]');if(!b||d._busy)return;
      if(b.dataset.jbd==='close')d.close();else jbDelRun(d._job,jbDelPicked(d),b)})}
  const key=j.planNo||j.jobNo||'';d._job=j;d._list=L;d._key=key;d._busy=false;
  const it=id=>(j.items||[]).find(x=>x.id===id);
  /* v4.92.9 (user: "แก้ไขให้เลือกลบได้"): every linked item has a tick box (ticked = deleted with the request), each group a
     "เลือกทั้งหมด" box; worked-on plans stay out of it as records, as before */
  const grp=(title,g,rows,cls)=>rows.length?`<details class="jbd-g${cls?' '+cls:''}"${rows.length<=8?' open':''}><summary><b>${title}</b><span class="jbd-n"${g?` data-jbd-n="${g}"`:''}>${rows.length}</span></summary>${g&&rows.length>1?`<label class="jbd-all"><input type="checkbox" data-jbd-all="${g}" checked> เลือกทั้งหมด</label>`:''}<ul${g?' class="ck"':''}>${rows.map(([k,x])=>g?`<li><label><input type="checkbox" data-jbd-k="${g}:${esc(k)}" checked><span>${x}</span></label></li>`:`<li>${x}</li>`).join('')}</ul></details>`:'';
  const plan=t=>`${esc(fmtShort(parseD(t.date)))} · ${esc(typeLabel(t))}${t.customer?' · '+esc(t.customer):''}`;
  const groups=[
    grp('แผนใน Weekly Plan Onsite','p',L.plans.map(t=>[t.id,`${plan(t)} <small>${esc(stTh(t.status||'planned'))}</small>`])),
    grp('Master Plan','m',L.mp.map(({ent,r})=>[ent+'|'+r.id,`${ent==='mpfm'?'Flow Meter':'Instrument'} · ${esc(r.month||'')} · ${esc(r.tag||'(ไม่มี Tag)')}${r.jobNo?' · '+esc(r.jobNo):''}`])),
    grp('Check Sheet','c',L.checks.map(c=>[c.id,`${esc((CS_FORMS[c.form]||{}).code||c.form)} · ${esc(c.no||'')}${c.itemId&&it(c.itemId)?' · '+esc(it(c.itemId).tag||''):''} <small>${esc(csSt(c).th)}</small>`])),
    grp('ขั้นงาน Lab','l',L.lab.map(r=>{const m=it(r.id)||it(r.itemId);return [r.id,`${esc(m&&m.tag||r.id)}${m&&m.jobNo?' · '+esc(m.jobNo):''}${r.result?` <small>${r.result==='pass'?'PASS':'FAIL'}</small>`:''}`]}))].join('');
  const n=L.plans.length+L.mp.length+L.checks.length+L.lab.length;d._n=n;
  d.innerHTML=`<div class="confirm-wrap jbd"><div class="confirm-ico" aria-hidden="true" style="background:#fde8e8;color:#b42323"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13"/></svg></div>
    <h2 id="jbdT">ลบใบรับคำร้อง ${esc(jbNo(j))}</h2>
    <p>${esc(j.customer||'')}${(j.items||[]).length?` · ${(j.items||[]).length} เครื่อง`:''} · ลบแล้วกู้คืนไม่ได้ (ระบบเก็บบันทึกการลบไว้ตาม ISO 9001)</p>
    <div class="jbd-sum" id="jbd-sum" aria-live="polite"></div>
    <div class="jbd-list">${groups}
    ${L.keep.length?grp('แผนที่เก็บไว้ (ทำงานแล้ว · ไม่ลบ)','',L.keep.map(({t,w})=>[t.id,`${plan(t)} <small>${esc(w)}</small>`]),'keep'):''}</div>
    ${L.keep.length?`<p class="jbd-note">แผนที่ทำงานแล้ว ${L.keep.length} แผน${L.keepCs?` และ Check Sheet ของแผนนั้น ${L.keepCs} ใบ`:''} เก็บไว้เป็นบันทึก · ลบเองที่แผนได้ถ้าจำเป็น</p>`:''}
    <label class="jbd-key" for="jbd-in">พิมพ์ <b class="mono">${esc(key)}</b> เพื่อยืนยัน</label>
    <input id="jbd-in" type="text" autocomplete="off" spellcheck="false" placeholder="${esc(key)}">
    <div class="confirm-act"><button type="button" class="btn" data-jbd="close">ยกเลิก</button><button type="button" class="btn danger" id="jbd-go" data-jbd="go" disabled>ลบใบรับคำร้อง</button></div></div>`;
  jbDelSync(d);d.showModal();setTimeout(()=>{const i=$('#jbd-in');if(i)i.focus()},30);
}
/* ticked items → the lists jbDelRun deletes; the rest stay (a kept plan / row keeps its PN, as plans kept as records do) */
function jbDelPicked(d){
  const on=new Set([...d.querySelectorAll('[data-jbd-k]:checked')].map(x=>x.dataset.jbdK));const L=d._list;
  const kept=d._n-on.size;
  return Object.assign({},L,{plans:L.plans.filter(t=>on.has('p:'+t.id)),mp:L.mp.filter(({ent,r})=>on.has('m:'+ent+'|'+r.id)),
    checks:L.checks.filter(c=>on.has('c:'+c.id)),lab:L.lab.filter(r=>on.has('l:'+r.id)),kept})}
function jbDelSync(d){
  const P=jbDelPicked(d);const sel=P.plans.length+P.mp.length+P.checks.length+P.lab.length;
  d.querySelectorAll('[data-jbd-all]').forEach(g=>{const xs=[...d.querySelectorAll(`[data-jbd-k^="${g.dataset.jbdAll}:"]`)];const k=xs.filter(x=>x.checked).length;g.checked=k===xs.length;g.indeterminate=k>0&&k<xs.length});
  d.querySelectorAll('[data-jbd-n]').forEach(b=>{const xs=[...d.querySelectorAll(`[data-jbd-k^="${b.dataset.jbdN}:"]`)];const k=xs.filter(x=>x.checked).length;b.textContent=k===xs.length?String(k):`${k}/${xs.length}`;b.classList.toggle('part',k<xs.length)});
  const s=$('#jbd-sum');if(s)s.innerHTML=!d._n?'ไม่มีข้อมูลอื่นที่ link กับใบนี้':`ลบพร้อมใบนี้ <b>${sel}</b> จาก ${d._n} รายการ${P.kept?` · เก็บไว้ <b>${P.kept}</b>`:''}<small>ติ๊กออกรายการที่ต้องการเก็บไว้</small>`;
  const g=$('#jbd-go');if(g){g.textContent=sel?`ลบใบรับคำร้อง + ${sel} รายการ`:'ลบเฉพาะใบรับคำร้อง';const i=$('#jbd-in');g.disabled=!(i&&i.value.trim().toUpperCase()===d._key.toUpperCase())}
}
async function jbDelRun(j,L,btn){
  const d=$('#jbDelDlg');if(!isPlanner())return;d._busy=true;btn.disabled=true;const steps=[];let fail=null;
  const go=async(lbl,list,fn)=>{if(fail)return;let k=0;for(const x of list){btn.textContent=`กำลังลบ${lbl} ${k+1}/${list.length}…`;try{await fn(x);k++}catch(err){fail=err;break}}if(k)steps.push(`${lbl} ${k}`)};
  /* v4.84.0: the receiving photos of those meters go with them (a photo shared with a meter of another request stays) */
  await go('ขั้นงาน Lab',L.lab,async r=>{const ph=asArr(r.recvPh);await Store.del('lab',r.id);if(ph.length&&typeof labPhDrop==='function')await labPhDrop(ph,new Set(L.lab.map(x=>x.id)))});
  if(L.lab.length){if(Array.isArray(S.lab)){const g=new Set(L.lab.map(r=>r.id));S.lab=S.lab.filter(r=>!g.has(r.id))}if(typeof LBC!=='undefined')LBC.v=null}
  await go('Check Sheet',L.checks,c=>Store.del('checks',c.id));
  await go('Master Plan',L.mp,({ent,r})=>Store.del(ent,r.id));
  if(L.mp.length){const g=new Set(L.mp.map(x=>x.r.id));if(S.mpRows)S.mpRows=S.mpRows.filter(r=>!g.has(r.id));if(typeof mpInvalidate==='function')mpInvalidate()}
  const pids=[],fids=[];
  await go('แผน',L.plans,async t=>{await Store.del('tasks',t.id);known.delete(t.id);pids.push(...(t.photoIds||[]));fids.push(...(t.fileIds||[]),...reportsOf(t).map(f=>f.id))});
  if(pids.length)cleanupPhotos(pids);if(fids.length)cleanupFiles(fids);
  if(!fail){try{btn.textContent='กำลังลบใบรับคำร้อง…';await Store.del('jobs',j.id)}catch(err){fail=err}}
  d._busy=false;
  if(fail){noteWriteError(fail);btn.disabled=false;btn.textContent='ลองลบส่วนที่เหลือ';
    toast(`ลบไม่ครบ: ${errText(fail)}${steps.length?` · ลบแล้ว ${steps.join(' · ')}`:''} · ใบรับคำร้องยังอยู่ กดลบอีกครั้งเพื่อลบส่วนที่เหลือ`);d.close();return}
  d.close();if($('#jbDlg').open)$('#jbDlg').close();S.anim='view';render();
  toast(`ลบ ${jbNo(j)} แล้ว${steps.length?` · พร้อม ${steps.join(' · ')}`:''}${L.kept?` · เก็บไว้ตามที่เลือก ${L.kept} รายการ`:''}${L.keep.length?` · เก็บแผนที่ทำงานแล้ว ${L.keep.length} แผน`:''}`);
}
/* + ลงแผนรายวัน: the plan form filled from the booking (user: "แต่ละทีมวางแผนต่อจากข้อมูลต้นทางชุดเดียวกัน") */
function planFromJob(jj){
  /* jj = the request just accepted (jbAccAsk), before the live read has the new state */
  const j=jj||(jbEdit&&jbById(jbEdit.id));if(!j||!S.canWrite||j.state!=='accepted')return;
  if($('#jbDlg').open)$('#jbDlg').close();openTask(null,{job:j,date:j.wantFrom&&j.wantFrom>=ymd(addDays(new Date(),-60))?j.wantFrom:ymd(new Date()),type:j.jobType,customer:j.customer,line:j.line,period:j.period});
}
/* ---------- Transportation BY FLOWLAB → GA Fleet (v4.92.0, user 4 Dec 2026: "ถ้ากรอกหัวข้อ Transportation / Receive & Return ให้เพิ่มระบบ
   การส่งข้อมูลจองรถไปให้แอป GA Fleet ด้วย"; chose a button "ส่งแผนจองรถไปที่ GA Fleet" pressed by hand · time + cargo fields · the request's
   later changes follow by themselves). GA Fleet reads only bookings with needsGACar, so the button writes one plan a trip in Weekly Plan
   Onsite (type อื่นๆ "รับเครื่อง (รถ GA)" / "ส่งคืนเครื่อง (รถ GA)", no team, รถ GA pattern ไปรับกลับบริษัท / ส่งอย่างเดียว, เวลารถออก =
   the trip's time, ของต้องขน = transportCargo) with jobId + jobTrip rec | ret; the request keeps gaTrips {rec, ret: plan id, at, by}.
   GA answers on the plan (gaCar) as for any plan. jbGaFollow: a saved / accepted / cancelled request moves its trips (date, time, cargo,
   place, PN); BY CUSTOMER, a date cleared or the request cancelled = the trip cancelled + needGA off (GA Fleet shows แผนกยกเลิกขอรถ);
   a trip already done is left alone */
const JB_TRIP={rec:{th:'รับเครื่อง',type:'รับเครื่อง (รถ GA)',pat:'pickup_return',d:'receiveDate',t:'receiveTime'},ret:{th:'ส่งคืนเครื่อง',type:'ส่งคืนเครื่อง (รถ GA)',pat:'drop',d:'returnDate',t:'returnTime'}};
const jbGaOn=j=>!!j&&j.state!=='cancelled'&&!jbIsDraft(j)&&j.transportBy==='flowlab';
const jbGaHas=j=>!!(j&&j.gaTrips&&(j.gaTrips.rec||j.gaTrips.ret));
const jbGaFind=id=>id?S.tasks.concat([...known.values()],ALL.data||[]).find(t=>t&&t.id===id)||null:null;
async function jbGaGet(id){let t=jbGaFind(id);if(t)return t;try{t=await Store.get('tasks',id)}catch(e){t=null}if(t)known.set(t.id,normTask(t));return t||null}
function jbGaCargo(j){
  const items=(j.items||[]).filter(it=>String(it.tag||'').trim());
  return String(j.transportCargo||'').trim()||(items.length?`เครื่องสอบเทียบ ${items.length} เครื่อง`:'เครื่องสอบเทียบ')}
/* the fields a trip takes from its request (written on create and on every follow) */
function jbGaFields(j,k){
  const T=JB_TRIP[k];const items=(j.items||[]).filter(it=>String(it.tag||'').trim());const time=String(j[T.t]||'').trim();
  return {jobType:'other',jobTypeOther:T.type,planNo:j.planNo||'',customer:j.customer||'',location:j.location||'',contact:contactMerge(j.contact,j.contactTel),contactTel:'',sale:j.sale||'',
    line:j.line||'fm',date:j[T.d],period:'full',timeNote:time?time+' น.':'',
    detail:[`${k==='rec'?'รับเครื่องจากลูกค้า':'ส่งเครื่องคืนลูกค้า'} ${items.length} เครื่อง · ใบรับคำร้อง ${jbNo(j)}`].concat(items.map(it=>`- ${jbItemText(it)}`),j.address?[`ที่อยู่: ${j.address}`]:[]).join('\n'),
    needGA:true,selfDrive:false,gaPattern:T.pat,gaGo:time,gaUrgent:false,gaCargo:{size:jbGaCargo(j).slice(0,80)},gaNote:[`${T.th} · ใบรับคำร้อง ${jbNo(j)}`,j.transportNote].filter(Boolean).join(' · ').slice(0,300),
    transport:'',jobId:j.id,jobTrip:k}}
const JB_GA_CMP=['planNo','customer','location','contact','sale','date','timeNote','detail','needGA','gaPattern','gaGo','gaCargo','gaNote','status'];
/* create (opt.create) / move / withdraw the trips of a request → {add, upd, off, err} */
async function jbGaSync(j,opt){
  opt=opt||{};const R={add:0,upd:0,off:0,err:null};if(!j||!S.canWrite)return R;
  const tr={rec:(j.gaTrips||{}).rec||'',ret:(j.gaTrips||{}).ret||''};const on=jbGaOn(j);const now=new Date().toISOString();
  try{
    for(const k of ['rec','ret']){
      const want=on&&JB_YMD.test(String(j[JB_TRIP[k].d]||''));let t=tr[k]?await jbGaGet(tr[k]):null;
      if(!t){tr[k]='';if(want&&opt.create){const id=newId('t');
          await Store.set('tasks',id,Object.assign({staffIds:[],guests:[],prep:[],calItems:[],insItems:[],teamNeed:0,color:'',request:'',status:'planned',statusNote:''},jbGaFields(j,k),{sample:false,createdAt:now,createdBy:S.me||null},meta()));
          tr[k]=id;R.add++}continue}
      if(t.status==='done')continue;/* the trip happened: a record */
      if(want){const d=Object.assign(jbGaFields(j,k),{status:'planned',statusNote:''});
        if(JB_GA_CMP.some(f=>JSON.stringify(t[f]??'')!==JSON.stringify(d[f]??''))){await Store.update('tasks',t.id,Object.assign(d,meta()));R.upd++}}
      else if(t.needGA||t.status!=='cancelled'){
        const why=j.state==='cancelled'?`ยกเลิกใบรับคำร้อง${j.cancelReason?' · '+j.cancelReason:''}`:j.transportBy!=='flowlab'?'เปลี่ยนเป็น BY CUSTOMER (ลูกค้ารับ / ส่งเอง)':`ไม่มี${JB_TRIP[k].th==='รับเครื่อง'?'วันที่รับเครื่อง':'วันที่ส่งคืน'}ในใบรับคำร้อง`;
        await Store.update('tasks',t.id,Object.assign({needGA:false,status:'cancelled',statusNote:why.slice(0,300)},meta()));R.off++}}
  }catch(e){R.err=e;noteWriteError(e)}
  const was=j.gaTrips||{};
  if((tr.rec||'')!==(was.rec||'')||(tr.ret||'')!==(was.ret||'')){
    try{await Store.update('jobs',j.id,{gaTrips:tr.rec||tr.ret?{rec:tr.rec,ret:tr.ret,at:now,by:S.me||null}:null})}catch(e){R.err=R.err||e;noteWriteError(e)}}
  return R;
}
const jbGaSay=R=>[R.add?`ส่งให้ GA ${R.add} เที่ยว`:'',R.upd?`แก้ข้อมูลรถ GA ${R.upd} เที่ยว`:'',R.off?`ถอนคำขอรถ GA ${R.off} เที่ยว`:''].filter(Boolean).join(' · ');
/* a saved / accepted / cancelled request: its trips follow (only when it has some) */
async function jbGaFollow(j){
  if(!jbGaHas(j))return;const R=await jbGaSync(j);const s=jbGaSay(R);
  if(R.err)toast(`อัปเดตคำขอรถ GA ไม่สำเร็จ: ${errText(R.err)}`);else if(s)toast(`รถ GA (GA Fleet): ${s}`);
}
/* the box under Transportation: what was sent, GA's answer, and the button */
function jbGaHtml(j){
  const st=j&&j.gaTrips||{};const rows=['rec','ret'].map(k=>{const id=st[k];if(!id)return '';const t=jbGaFind(id);const T=JB_TRIP[k];
    if(!t)return `<li data-jbga-wait="${esc(id)}"><b>${T.th}</b><span class="hint">กำลังโหลด…</span></li>`;
    const off=t.status==='cancelled'||!t.needGA;const ans=!off&&typeof gaWaiting==='function'&&!gaWaiting(t)&&typeof gaSummary==='function'?gaSummary(t):'';
    const stx=t.status==='done'?'<span class="c ok">เสร็จแล้ว</span>':off?'<span class="c bad">ถอนคำขอรถแล้ว</span>':ans?`<span class="c ok">GA จัดรถแล้ว</span>`:'<span class="c wait">รอ GA จัดรถ</span>';
    return `<li><b>${T.th}</b><span>${esc(fmtDay(t.date))}${t.gaGo?` · ${esc(t.gaGo)} น.`:''}</span>${stx}${ans?`<span class="jbga-ans">${esc(ans)}</span>`:''}<button type="button" class="lnk" data-edit="${esc(t.id)}">เปิดแผน</button></li>`}).join('');
  /* the open form's choice (BY FLOWLAB / BY CUSTOMER) once it is drawn, else the stored one (v4.92.2) */
  const rb=jbEdit&&jbEdit.live?document.querySelector('#jbBody input[name="jb-transportBy"]:checked'):null;const by=rb?rb.value:(j&&j.transportBy)||'';
  const can=!!j&&!jbIsDraft(j)&&j.state!=='cancelled'&&S.canWrite&&by==='flowlab';const has=jbGaHas(j);
  return `<div class="jbga">
    ${rows?`<ul class="jbga-l">${rows}</ul>`:''}
    ${can?`<div class="jbga-act"><button type="button" class="btn sm${has?'':' primary'}" data-jb-ga>${has?'ส่งข้อมูลรถให้ GA Fleet อีกครั้ง':'🚚 ส่งแผนจองรถไปที่ GA Fleet'}</button><a class="lnk" href="${esc(GA_FLEET_URL)}" target="_blank" rel="noopener">เปิด GA Fleet</a></div>
      <small class="hint">${has?'แก้วันที่ / เวลา / ของที่ขนแล้วกดบันทึกใบรับคำร้อง คำขอรถใน GA Fleet แก้ตามให้เอง · BY CUSTOMER หรือยกเลิกใบ = ถอนคำขอรถ':'BY FLOWLAB + วันที่รับเครื่อง / ส่งคืน → ส่งเป็นแผนขอรถ GA (ไปรับกลับบริษัท / ส่งอย่างเดียว) เข้า Weekly Plan Onsite และ GA Fleet'}</small>`
      :!j||jbIsDraft(j)?'<small class="hint">ส่งใบรับคำร้องก่อน จึงส่งแผนจองรถไปที่ GA Fleet ได้</small>':by!=='flowlab'&&has&&S.canWrite&&j.state!=='cancelled'?'<small class="hint">เลือก BY CUSTOMER แล้ว · กดบันทึกใบรับคำร้องเพื่อถอนคำขอรถใน GA Fleet</small>':''}
  </div>`;
}
function jbGaRedraw(){const b=$('#jbGa');const j=jbEdit&&jbEdit.id?jbById(jbEdit.id):null;if(b&&$('#jbDlg').open)b.innerHTML=jbGaHtml(j)}
async function jbGaLoad(j){if(!jbGaHas(j))return;await Promise.all(['rec','ret'].map(k=>j.gaTrips[k]?jbGaGet(j.gaTrips[k]):null));if(jbEdit&&jbEdit.id===j.id)jbGaRedraw()}
/* the button: the form's Transportation values are written to the request first (when they differ), then the trips */
async function jbGaSend(btn){
  const j0=jbEdit&&jbEdit.id?jbById(jbEdit.id):null;if(!j0||jbIsDraft(j0)||j0.state==='cancelled'||!S.canWrite)return;
  const v=jbEdit.ed?jbRead():{};const keys=['transportBy','receiveDate','returnDate','receiveTime','returnTime','transportCargo','transportNote'];
  const j=Object.assign({},j0);if(jbEdit.ed)keys.forEach(k=>{if(k in v)j[k]=v[k]});
  if(j.transportBy!=='flowlab'){jbErr('เลือก Transportation = BY FLOWLAB ก่อน (BY CUSTOMER = ลูกค้ารับ / ส่งเครื่องเอง ไม่ต้องใช้รถ)');return}
  const trips=['rec','ret'].filter(k=>JB_YMD.test(String(j[JB_TRIP[k].d]||'')));
  if(!trips.length){jbErr('ใส่วันที่รับเครื่อง หรือวันที่ส่งคืน อย่างน้อย 1 วัน');const el=$('#jb-receiveDate');if(el)el.focus();return}
  if(j.receiveDate&&j.returnDate&&j.returnDate<j.receiveDate){jbErr('วันที่ส่งคืนต้องไม่ก่อนวันที่รับเครื่อง');return}
  jbErr('');
  const lines=trips.map(k=>`• ${JB_TRIP[k].th} ${fmtDay(j[JB_TRIP[k].d])}${j[JB_TRIP[k].t]?` · รถออก ${j[JB_TRIP[k].t]} น.`:' · ยังไม่ระบุเวลา'} · ${k==='rec'?'ไปรับกลับบริษัท':'ส่งอย่างเดียว'}`).join('\n');
  if(!await askConfirm(jbGaHas(j)?'ส่งข้อมูลรถให้ GA Fleet อีกครั้ง?':'ส่งแผนจองรถไปที่ GA Fleet?',`${jbNo(j)} · ${j.customer||''}\n${lines}\nของที่ขน: ${jbGaCargo(j)}\nระบบลงแผน "รับ / ส่งคืนเครื่อง (รถ GA)" ใน Weekly Plan Onsite ให้ GA Fleet เห็นคำขอรถ`,jbGaHas(j)?'ส่งอีกครั้ง':'ส่งให้ GA'))return;
  if(btn)btn.disabled=true;
  try{
    const ch=jbEdit.ed?keys.filter(k=>String(j[k]||'')!==String(j0[k]||'')):[];
    if(ch.length){const now=new Date().toISOString();await Store.update('jobs',j.id,Object.assign(Object.fromEntries(ch.map(k=>[k,j[k]])),{updatedAt:now,updatedBy:S.me||null}))}
    const R=await jbGaSync(j,{create:true});
    if(R.err)toast(`ส่งให้ GA ไม่ครบ: ${errText(R.err)}`);else toast(jbGaSay(R)?`รถ GA (GA Fleet): ${jbGaSay(R)}`:'ข้อมูลรถใน GA Fleet ตรงกับใบรับคำร้องแล้ว');
    jbEdit.snap0=JSON.stringify(jbRead());/* the transport fields are saved: closing does not ask about them */
  }finally{if(btn)btn.disabled=false;setTimeout(jbGaRedraw,300)}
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
  /* a saved ฉบับร่าง (v4.91.0) prints the same way: no number, no QR */
  if(jbIsDraft(j))return Object.assign({},j,jbEdit.ed&&$('#jbDlg').open?jbRead():{},{id:null,jobNo:'',planNo:'',bookedAt:'',draft:true});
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
    <h2 id="jbDoneT">ส่งใบรับคำร้อง ${esc(jbNo(j))} แล้ว</h2>
    <p>${esc(j.customer||'')}${n?` · ${n} เครื่อง`:''} · รับคำร้องเมื่อ ${esc(jbWhen(j.bookedAt))}<br>${j.planNo?`เลขที่คำร้อง <b class="mono">${esc(j.planNo)}</b>${n?' · ส่งเครื่องเข้า Master Plan แล้ว':''} · รอ Planner รับงาน`:'รอ Planner รับงาน'}<br>พิมพ์หรือเก็บไฟล์ PDF ของใบรับคำร้องขอรับบริการสอบเทียบ (FLS-F-018) ใบนี้ได้เลย</p>
    <div class="confirm-act"><button type="button" class="btn" data-jbdone="close">ปิด</button><button type="button" class="btn" data-jbdone="print">พิมพ์</button><button type="button" class="btn primary" data-jbdone="pdf">ดาวน์โหลด PDF</button></div></div>`;
  d.showModal();setTimeout(()=>{const b=d.querySelector('[data-jbdone="pdf"]');if(b)b.focus()},30);
}
/* after รับงาน (v4.79.0, user 3 Dec 2026: "ถ้า planer หรือ engineer lab กดรับงานให้เด้ง pop up ขึ้นมาว่า ลงแผนงานเลยไหม"; chose by service type):
   On-site / Mobile ticked → ลงแผน Weekly Plan Onsite (the plan form filled from the request, planFromJob) · In-house only → หน้า Lab (the request's
   tracking table) or Master Plan (its rows, mpInGo) · ไว้ทีหลัง keeps the request open */
function jbAccAsk(j){
  const site=jbSvcSite(j);if(site&&!S.canWrite)return;
  let d=$('#jbAccDlg');
  if(!d){d=document.createElement('dialog');d.id='jbAccDlg';d.className='confirm-dlg';d.setAttribute('aria-labelledby','jbAccT');document.body.appendChild(d);
    d.addEventListener('click',e=>{const b=e.target.closest('[data-jbacc]');if(!b){if(e.target===d)d.close();return}const k=b.dataset.jbacc;const x=d._job;d.close();
      if(k==='plan'){planFromJob(x);return}
      if(k==='lab'||k==='mp'){if($('#jbDlg').open)$('#jbDlg').close();
        if(k==='lab'){S.lb.tab='board';S.lb.q='';S.lb.k='';goView('lab');setTimeout(()=>{if(typeof labReqOpen==='function'&&labJobProg(x.id).n)labReqOpen(x.id)},350)}
        else{const kk=jbKinds(x);mpInGo(kk.fm||!kk.ins?'fm':'ins',String(x.wantFrom||ymd(new Date())).slice(0,7),x.planNo)}}})}
  d._job=j;const k=jbKinds(j);const svc=jbSvcList(j.svcType).map(v=>(JB_SVC.find(x=>x[0]===v)||[])[1]).filter(Boolean).join(' + ');
  const what=[k.fm?`Flow Meter ${k.fm} เครื่อง`:'',k.ins?`Instrument ${k.ins} เครื่อง`:''].filter(Boolean).join(' · ');
  d.innerHTML=`<div class="confirm-wrap"><div class="confirm-ico ok" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 12.5 4 4 8-9"/></svg></div>
    <h2 id="jbAccT">รับงาน <span class="mono">${esc(j.planNo||jbNo(j))}</span> แล้ว · ${site?'ลงแผนงานเลยไหม?':'ไปติดตามงานเลยไหม?'}</h2>
    <p>${esc(j.customer||'')}${j.location?' · '+esc(j.location):''}<br>${esc(svc||'—')}${what?' · '+esc(what):''}${j.wantFrom?`<br>ลูกค้าต้องการ <b>${esc(fmtDay(j.wantFrom))}</b>`:''}<br>
      ${site?'เปิดฟอร์มแผนงาน Weekly Plan Onsite ที่กรอกลูกค้า สถานที่ วันที่ และเครื่องจากใบรับคำร้องให้แล้ว · เลือกทีมและรถแล้วกดบันทึก':'งาน In-house · เครื่องส่งเข้า Master Plan แล้ว · ติดตามรับเครื่อง → Cal → ส่งคืน ได้ที่หน้า Lab'}</p>
    <div class="confirm-act"><button type="button" class="btn" data-jbacc="later">ไว้ทีหลัง</button>${site?'<button type="button" class="btn primary" data-jbacc="plan">ลงแผน Weekly Plan Onsite</button>'
      :`${k.n?'<button type="button" class="btn" data-jbacc="mp">เปิด Master Plan</button>':''}<button type="button" class="btn primary" data-jbacc="lab">เปิดหน้า Lab</button>`}</div></div>`;
  d.showModal();setTimeout(()=>{const b=d.querySelector('.confirm-act .primary');if(b)b.focus()},30);
}
/* ---------- ฉบับร่าง: closing a new / draft form with changes asks to keep it (v4.91.0); deleting a draft ---------- */
function jbCloseAsk(){
  if(!jbEdit||!jbEdit.ed||jbEdit.saved||!$('#jbDlg').open)return false;
  const j=jbEdit.id?jbById(jbEdit.id):null;if(j&&!jbIsDraft(j))return false;/* a sent request closes as before */
  return JSON.stringify(jbRead())!==jbEdit.snap0}
function jbTryClose(){if(!jbCloseAsk()){$('#jbDlg').close();return}jbDraftAsk()}
function jbDraftAsk(){
  let d=$('#jbDraftDlg');
  if(!d){d=document.createElement('dialog');d.id='jbDraftDlg';d.className='confirm-dlg';d.setAttribute('aria-labelledby','jbDraftT');document.body.appendChild(d);
    d.addEventListener('click',async e=>{const b=e.target.closest('[data-jbdr]');if(!b)return;const k=b.dataset.jbdr;
      if(k==='back'){d.close();return}
      if(k==='drop'){d.close();if(jbEdit)jbEdit.saved=true;$('#jbDlg').close();return}
      if(k==='save'){b.disabled=true;d.close();const ok=await saveJobDraft();b.disabled=false;if(!ok)$('#jbErr')&&$('#jbErr').scrollIntoView({block:'center'})}})}
  const v=jbRead();const name=v.customer||v.customerTh;const j=jbEdit.id?jbById(jbEdit.id):null;
  d.innerHTML=`<div class="confirm-wrap"><div class="confirm-ico" aria-hidden="true"><svg viewBox="0 0 24 24" style="width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/></svg></div>
    <h2 id="jbDraftT">${j?'บันทึกการแก้ไขฉบับร่างไหม?':'เก็บเป็นฉบับร่างไว้ก่อนไหม?'}</h2>
    <p>${name?`${esc(name)} · ยังไม่ส่งให้ Planner<br>ฉบับร่างเปิดต่อได้ที่แท็บ "ฉบับร่าง" · เห็นเฉพาะคุณและ Planner`:'ใส่ชื่อลูกค้าอย่างน้อย 1 ภาษาก่อน จึงจะบันทึกร่างได้'}</p>
    <div class="confirm-act"><button type="button" class="btn" data-jbdr="back">กลับไปกรอก</button><button type="button" class="btn" data-jbdr="drop">${j?'ไม่บันทึกที่แก้':'ไม่เก็บ'}</button>${name?'<button type="button" class="btn primary" data-jbdr="save">บันทึกร่าง</button>':''}</div></div>`;
  d.showModal();setTimeout(()=>{const b=d.querySelector('.confirm-act .primary')||d.querySelector('[data-jbdr="back"]');if(b)b.focus()},30);
}
async function jbDraftDelete(){
  const j=jbEdit&&jbEdit.id?jbById(jbEdit.id):null;if(!jbIsDraft(j)||!jbDraftMine(j))return;
  if(!await askConfirm('ลบฉบับร่าง?',`${j.customer||j.customerTh||''} · ยังไม่ได้ส่ง · ลบแล้วกู้คืนไม่ได้`,'ลบฉบับร่าง'))return;
  try{await Store.del('jobs',j.id);jbEdit.saved=true;$('#jbDlg').close();toast('ลบฉบับร่างแล้ว')}catch(err){jbErr(errText(err));noteWriteError(err)}
}
/* Esc on the form = ปิด (asks the same way) */
document.addEventListener('cancel',e=>{if(e.target&&e.target.id==='jbDlg'&&jbCloseAsk()){e.preventDefault();jbDraftAsk()}},true);
/* ---------- ใบรับคำร้องมีการแก้ไข pop-up (v4.90.0, user: "เวลา ส่งใบคำร้องไปแล้ว แล้วมีการแก้ไขให้แจ้งเตือนด้วยว่า ใบคำร้องมีการแก้ไขเป็น Pop Up";
   chose Planner + Engineer Lab + the request's Sale / sender · a box in the middle of the screen until รับทราบ · every field + the meters).
   notify.js keeps jbEdSig per request in its snapshot (per browser, nothing written): a different signature saved by someone else → bell
   notice + jbEdPush. The signature leaves out what has its own notices or is not a change of the request (state, PN, accept, review,
   cancel, Master Plan inbox, JOB No. / เปิด JOB / ขอเปิด JOB). The lines come from the request's ISO history after the last look */
const JB_ED_SKIP=new Set(['id','dept_id','state','planNo','jobNo','acceptedAt','acceptedBy','acceptNote','review','reviewedAt','reviewedBy','cancelReason','cancelledAt','cancelledBy',
  'history','updatedAt','updatedBy','createdAt','createdBy','bookedAt','bookedBy','mpIn','mpAck','sample','src','draft','gaTrips']);
const JB_ED_ISKIP=new Set(['jobNo','jobOpen','jobReq']);
function jbEdSig(j){
  /* empty values left out: a field new to the form ('' on the next save of an older request) is not an edit (v4.90.1) */
  const blank=x=>x==null||x===''||(Array.isArray(x)&&!x.length);
  const o={};Object.keys(j).sort().forEach(k=>{if(JB_ED_SKIP.has(k)||k.startsWith('_')||blank(j[k]))return;
    o[k]=k==='items'?(j.items||[]).map(it=>{const x={};Object.keys(it).sort().forEach(f=>{if(!JB_ED_ISKIP.has(f)&&!blank(it[f]))x[f]=it[f]});return x}):j[k]});
  const s=JSON.stringify(o);let h=5381;for(let i=0;i<s.length;i++)h=(Math.imul(h,33)^s.charCodeAt(i))>>>0;return h.toString(36)+'.'+s.length.toString(36)}
const jbLastAt=j=>{const h=asArr(j.history);return h.length?h[h.length-1].at||'':''};
/* the changed fields after `since` by someone else: [{at, by, c:[name, from, to]}] */
function jbEdLines(j,since){
  const nm=k=>typeof isoFieldName==='function'?isoFieldName(k):k;const skip=new Set([...JB_ED_SKIP].map(nm));
  const own=new RegExp(`·\\s*(${[...JB_ED_ISKIP].map(k=>((typeof ISO_ITEM_F==='object'&&ISO_ITEM_F[k])||k).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')})$`);
  return asArr(j.history).filter(h=>h&&h.a==='edit'&&(!since||h.at>since)&&ntfByOther(h.by))
    .flatMap(h=>asArr(h.ch).filter(c=>Array.isArray(c)&&!skip.has(c[0])&&!own.test(String(c[0]))).map(c=>({at:h.at,by:h.by,c})))}
const jbEdSum=L=>{const n=[...new Set(L.map(x=>String(x.c[0]).split(' · ')[0]))];return n.length?n.slice(0,3).join(', ')+(n.length>3?` และอีก ${n.length-3} เรื่อง`:''):'ดูรายละเอียดในใบ'};
const JBED={q:new Map()};/* request id → {at, by, lines} until รับทราบ (this browser, this session) */
function jbEdPush(j,L){const o=JBED.q.get(j.id);
  JBED.q.set(j.id,{at:j.updatedAt||new Date().toISOString(),by:j.updatedBy||(L.length?L[L.length-1].by:''),lines:(o?o.lines:[]).concat(L)});jbEdShow()}
function jbEdShow(){
  if(!JBED.q.size)return;let d=$('#jbEdDlg');
  if(!d){d=document.createElement('dialog');d.id='jbEdDlg';d.className='confirm-dlg jbed-dlg';d.setAttribute('aria-labelledby','jbEdT');document.body.appendChild(d);
    d.addEventListener('cancel',e=>e.preventDefault());/* stays until รับทราบ (user chose) */
    d.addEventListener('click',e=>{const o=e.target.closest('[data-jbed-open]');
      if(o){const id=o.dataset.jbedOpen;JBED.q.delete(id);if(JBED.q.size)jbEdShow();else d.close();if(typeof ntfReadRef==='function')ntfReadRef('job',id);goView('jobs');if(jbById(id))openJob(id);return}
      if(e.target.closest('[data-jbed-ok]')){[...JBED.q.keys()].forEach(id=>{if(typeof ntfReadRef==='function')ntfReadRef('job',id)});JBED.q.clear();d.close()}})}
  const MAXL=12;const who=b=>b?esc(String(b).split('@')[0]):'—';
  const rows=[...JBED.q.entries()].map(([id,x])=>{const j=jbById(id);if(!j)return '';const L=x.lines;
    const li=L.slice(-MAXL).map(l=>`<li><b>${esc(l.c[0])}</b> <span class="jbed-v">${esc(l.c[1]||'—')} → ${esc(l.c[2]||'—')}</span></li>`).join('');
    return `<li class="jbed-r"><div class="jbed-h"><b class="mono">${esc(jbNo(j))}</b><span>${esc(j.customer||'')}</span><button type="button" class="btn sm" data-jbed-open="${esc(id)}">เปิดใบคำร้อง</button></div>
      <small>แก้โดย ${who(x.by)} · ${esc(jbWhen(x.at))}</small>${L.length?`<ul class="jbed-l">${li}</ul>${L.length>MAXL?`<small>และอีก ${L.length-MAXL} รายการ · ดูทั้งหมดในประวัติการแก้ไขของใบ</small>`:''}`:'<small>ดูรายละเอียดที่ใบคำร้อง</small>'}</li>`}).join('');
  if(!rows){JBED.q.clear();if(d.open)d.close();return}
  d.innerHTML=`<div class="confirm-wrap"><div class="confirm-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg></div>
    <h2 id="jbEdT">ใบรับคำร้องมีการแก้ไข${JBED.q.size>1?` · ${JBED.q.size} ใบ`:''}</h2>
    <ul class="jbed-list">${rows}</ul>
    <div class="confirm-act"><button type="button" class="btn primary" data-jbed-ok>รับทราบ</button></div></div>`;
  if(!d.open)d.showModal();setTimeout(()=>{const b=d.querySelector('[data-jbed-ok]');if(b)b.focus()},30);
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
  const extra=String(j.detail||'').trim();/* v4.89.3: หมายเหตุถึง Planner (note) stays in the app, not on the paper */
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
.hl{display:flex;align-items:center;gap:10px}.hl img:not(.qr){max-height:46px}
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
@media print{html{background:#fff;zoom:.91}body{padding:0}.bar{display:none}.sheet{width:auto;padding:0 2px 0 1px;box-shadow:none;zoom:1}}${typeof isoPageCss==='function'?isoPageCss('jobs'):''}</style>
${sheetZoom(1123)/* fit + zoom bar on phones, no text boosting (export.js, v4.67.3) */}</head><body>
<div class="bar">${printBackHtml()}<button onclick="window.print()">พิมพ์ / บันทึกเป็น PDF</button><span>A4 แนวนอน · FLS-F-018-REV.12</span></div>
<div class="sheet">
<div class="hd"><div class="hl">${j.id?qrBlock(qrLink('job',j.id),[j.planNo||'รอ PN'],50/* square (v4.89.7: the logo's max-height used to squash it to 62 × 46) */):''/* QR opens this request (js/features/qr.js) */}${orgLogo(46)}</div>
 <div class="ht"><h1>ใบรับคำร้องขอรับบริการสอบเทียบ</h1><p>CALIBRATION SERVICE REQUEST FORM</p></div>
 <div class="rq${j.draft?' draft':''}"><div class="rq-top"><span>REQUEST No.</span><span>Page 1 of 1</span></div>
  <div class="rq-no">${j.planNo?esc(j.planNo):j.draft?'<i>ฉบับร่าง · ยังไม่ได้ส่งให้ Planner</i>':'<i>รอออก PN</i>'}</div>
  <div class="rq-g"><b>CONTACT SALE</b>${L(j.sale)}<b>E-MAIL</b>${L(j.reqEmail)}</div>
</div></div>
<div class="sec"><div class="sh"><span>ส่วนที่ 1 · สำหรับ SALE ลงข้อมูล</span></div><div class="s1g"><table class="f"><tbody>
 <tr><th>ความต้องการงานสอบเทียบ</th><td colspan="5"><span class="ck"><span>${box(jbSvcHas(j,'inhouse'))} In-house calibration (งานสอบเทียบในห้องปฏิบัติการ)</span><span>${box(jbSvcHas(j,'onsite'))} On-site calibration (งานสอบเทียบนอกสถานที่)</span><span>${box(jbSvcHas(j,'mobile'))} Mobile calibration (งานสอบเทียบเคลื่อนที่)</span></span></td></tr>
 <tr><th>บริษัท / Customer</th><td style="width:40%">${L([j.customer,j.customerTh].map(x=>String(x||'').trim()).filter(Boolean).join(' / '))/* English / ไทย (v4.90.2) */}</td><th>ผู้ติดต่อ / Contact</th><td>${L(contactName(contactOf(j)))}</td><th>โทร / Tel</th><td style="width:13%">${L(contactPhones(contactOf(j)))}</td></tr>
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
   <div><h4>TRANSPORTATION / RECEIVE &amp; RETURN</h4><p>${box(j.transportBy==='flowlab')} BY FLOWLAB &nbsp;${box(j.transportBy==='customer')} BY CUSTOMER</p><p>Receive ${ln(dMon(j.receiveDate))} Time ${ln(j.receiveTime||'','36px')}</p><p>Return ${ln(dMon(j.returnDate))} Time ${ln(j.returnTime||'','36px')}</p></div>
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
  const b=$('#jobBadge');if(!b)return;const n=isPlanner()?S.jobs.filter(j=>j.state==='pending'||jbNeedsReview(j)||(j.state!=='cancelled'&&jbReqN(j)>0)).length:jbCanAccept()?S.jobs.filter(j=>j.state==='pending').length:0;b.hidden=!n;b.textContent=n;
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
  const qa=e.target.closest('[data-jb-qacc]');if(qa){jbQuickAcc(qa.dataset.jbQacc);return}/* before data-job-open: the button sits on the card */
  const op=e.target.closest('[data-job-open]');if(op){openJob(op.dataset.jobOpen);return}
  const tb=e.target.closest('[data-jb-tab]');if(tb){S.jbF.tab=tb.dataset.jbTab;if(S.jbF.view==='kpi')S.jbF.view='list';render();return}
  const vw=e.target.closest('[data-jb-view]');if(vw){S.jbF.view=vw.dataset.jbView;render();return}
  const ac=e.target.closest('[data-job-accept]');if(ac){acceptJob(ac);return}
  const rv=e.target.closest('[data-job-review]');if(rv){reviewJob(rv.dataset.jobReview==='push');return}
  if(e.target.closest('[data-job-cancel]')){cancelJob();return}
  if(e.target.closest('[data-job-plan]')){planFromJob();return}
  {const gb=e.target.closest('[data-jb-ga]');if(gb){jbGaSend(gb);return}}
  const dl=e.target.closest('#jbDel');if(dl){deleteJob(dl);return}
  if(e.target.closest('[data-jb-close]'))jbTryClose();
  if(e.target.closest('#jbDraft')){saveJobDraft();return}
  if(e.target.closest('#jbDraftDel')){jbDraftDelete();return}
  const pl=e.target.closest('#jbDlg [data-edit]');if(pl)$('#jbDlg').close();/* a plan in the list: the drawer opens (events.js) */
});
document.addEventListener('input',e=>{const t=e.target;if(t.id==='jb-q'){S.jbF.q=t.value;fillJobs();return}
  if(t.dataset&&t.dataset.jbit&&jbEdit){const [i,k]=t.dataset.jbit.split('|');if(jbEdit.items[i])jbEdit.items[i][k]=t.value}});
/* the meters of FLS-F-018: add / remove a row, witness boxes, a select (method / round), the "As above" cert switch */
document.addEventListener('click',e=>{
  if(!jbEdit)return;
  const ad=e.target.closest('[data-jbit-add]');if(ad){const ins=ad.dataset.jbitAdd==='ins';jbEdit.items.push({id:newId('u'),witness:[],kind:ins?'ins':'fm',product:ins?'Instrument':'Flowmeter'});$('#jbItems').innerHTML=jbItemsHtml();jbLineSync();const l=document.querySelectorAll('#jbItems [data-jbit$="|tag"]');if(l.length)l[l.length-1].focus();return}
  const del=e.target.closest('[data-jbit-del]');if(del){jbEdit.items.splice(Number(del.dataset.jbitDel),1);$('#jbItems').innerHTML=jbItemsHtml();jbLineSync();return}
  /* เปิด JOB / ขอเปิดก่อนกำหนด / ไม่อนุมัติ (v4.71.0) */
  const jo=e.target.closest('[data-jbit-open]');if(jo){jbOpenItem(Number(jo.dataset.jbitOpen),jo);return}
  const ja=e.target.closest('[data-jbit-ask]');if(ja){jbAskItem(Number(ja.dataset.jbitAsk),ja);return}
  const jr=e.target.closest('[data-jbit-rej]');if(jr){jbRejectItem(Number(jr.dataset.jbitRej),jr);return}
  if(e.target.closest('#jbPrint')){const j=jbOnScreen();if(j)jbPrintForm(j)}
  const pb=e.target.closest('#jbPdf,#jbPdfAll');if(pb){const j=jbOnScreen();if(j)jbPdf(j,pb.id==='jbPdfAll',pb)}
});
document.addEventListener('change',e=>{const t=e.target;if(!jbEdit)return;
  /* Calibration interval list (v4.89.6): อื่นๆ shows a text box beside it (kept open per meter in jbEdit.ivo) */
  if(t.dataset&&t.dataset.jbiv!=null){const i=Number(t.dataset.jbiv);const it=jbEdit.items[i];if(!it)return;const oth=t.value==='__other';jbEdit.ivo=jbEdit.ivo||new Set();
    if(oth){jbEdit.ivo.add(it.id);if(JB_INTERVALS.includes(jbIvCanon(it.interval)))it.interval=''}else{jbEdit.ivo.delete(it.id);it.interval=t.value}
    const box=$('#jbItems');if(box){box.innerHTML=jbItemsHtml();const f=box.querySelector(oth?`[data-jbit="${i}|interval"]`:`[data-jbiv="${i}"]`);if(f)f.focus()}return}
  if(t.dataset&&t.dataset.jbit){const [i,k]=t.dataset.jbit.split('|');const it=jbEdit.items[i];if(!it)return;it[k]=t.value;
    /* a lab picked: no number any more (v4.71.0: "เปิด JOB" issues it); an open JOB's lab part follows (v4.56.0) */
    if(k==='lab'&&t.value&&String(it.jobNo||'').trim()){it.jobNo=jbJobNoLab(it.jobNo,t.value);jbItemsRedraw(Number(i))}
    if(k==='jobNo'){const v=t.value.trim().toUpperCase();
      if(!jbCanOpen()){it.jobNo=jbEdit.base&&jbEdit.base.get(it.id)?jbEdit.base.get(it.id).jobNo:'';t.value=it.jobNo;return}
      it.jobNo=v;t.value=v;if(!v){delete it.jobOpen;jbItemsRedraw(Number(i))}}
    /* Flow Meter ↔ Instrument: the default Product follows, the card shows that kind's fields, the request's line follows its meters */
    if(k==='kind'){if(!jbMethodOk(t.value,it.method))it.method='';/* Flow Meter = method 1–2, Instrument = 3–4 (v4.74.1) */
      if(t.value==='ins'&&(!it.product||it.product==='Flowmeter'))it.product='Instrument';if(t.value==='fm'&&(!it.product||it.product==='Instrument'))it.product='Flowmeter';jbItemsRedraw(Number(i));jbLineSync()}
    return}
  if(t.dataset&&t.dataset.jbitw){const [i,k]=t.dataset.jbitw.split('|');const it=jbEdit.items[i];if(it){const w=new Set(it.witness||[]);t.checked?w.add(k):w.delete(k);it.witness=[...w]}return}
  if(t.id==='jb-certSame'){const c=document.querySelector('#jbBody .jb-cert');if(c)c.hidden=t.checked}
  if(t.id==='jb-wantFrom'||t.id==='jb-receiveDate'){const b=$('#jbItems');if(b)b.innerHTML=jbItemsHtml()}/* the meters' due dates follow */
  if(t.name==='jb-transportBy')jbGaRedraw();/* BY CUSTOMER hides the GA Fleet button, BY FLOWLAB brings it back (v4.92.2) */
  if(t.id==='jb-workYear'){const s=$('#jbPnShow');if(s&&!(jbEdit.id&&(jbById(jbEdit.id)||{}).planNo))s.innerHTML=`<span>ออกให้ตอนกดส่ง · เลขถัดไป <b class="mono">${esc(nextPlanNo(t.value))}</b></span>`}
});
document.addEventListener('change',e=>{
  if(e.target.id==='jb-mine'){S.jbF.mine=e.target.checked;fillJobs();return}
  if(e.target.id==='jb-ins'){S.jbF.ins=e.target.checked;fillJobs();return}
  const k=e.target.dataset&&e.target.dataset.jbkpi;
  if(k&&can('master')){const v=Math.max(0,Math.min(60,Math.floor(Number(e.target.value)||0)));saveCfg({jobKpi:Object.assign({},jbKpi(),{[k]:v})},'บันทึก KPI ใบรับคำร้องขอรับบริการสอบเทียบแล้ว')}
});
document.addEventListener('submit',e=>{if(e.target.id==='jbForm'){e.preventDefault();saveJob()}});
/* Enter in the PN box accepts the job instead of saving the form */
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.target.id==='jb-pn'||e.target.id==='jb-accNote')){e.preventDefault();acceptJob($('#jbAccBar [data-job-accept]'))}});
document.addEventListener('close',e=>{if(e.target&&e.target.id==='jbDlg'&&S.view==='jobs')render()},true);

/* ---------- นำเข้าจาก Excel: the UUT list (user, 1 Dec 2026: "ในใบคำร้อง ให้เพิ่มปุ่มนำเข้าจาก excel เพื่อ add ข้อมูล รายการเครื่องที่ส่งสอบเทียบ";
   chose: columns read by their head (the team's own file works when the heads are close) + a template to download · a preview first,
   then the rows are added after the meters already in the form; a TAG already there = skip or overwrite (picked in the preview).
   Nothing is saved until ส่ง / บันทึกใบรับคำร้อง. JB_X = [field, template head, head regex]; the first regex that fits a head wins and
   each field takes one column (kind before type, JOB No. / Refer before TAG, Calibration point / interval before Cal). */
const JB_X=[
  ['kind','ชนิด (FM / INS)',/^(ชนิด|kind|fm\s*\/\s*ins|flow\s*meter\s*\/\s*ins)/i],
  ['jobNo','JOB No.',/^job\s*no/i],['refer','Refer Job No.',/^refer/i],
  ['tag','TAG No.',/^(tag|serial|s\s*\/\s*n\b|sn\b)/i],
  ['product','Product',/^(product|ผลิตภัณฑ์)/i],['type','Type',/^(type|ประเภท)/i],['size','Size (inch)',/^(size|inch|ขนาด)/i],['cls','Class',/^class/i],
  ['output','Output signal',/^output/i],['points','Calibration point',/(calibration|cal\.?)\s*point|^point|จุดสอบเทียบ/i],['interval','Calibration interval',/interval|คาบ/i],
  ['range','Range / Set Point',/range|set\s*point|ช่วงวัด/i],['acc','Accuracy (±)',/accura|ความถูกต้อง/i],['method','Method (1-4)',/^method|วิธี/i],
  ['accr','ISO/IEC 17025 Accredit (YES / NO)',/accredit|17025/i],['round','Round',/^round/i],['witness','Witness (Customer, Excise, W&M, Customs, Other)',/witness/i],
  ['lab','Lab',/^lab/i],['plant','Plant',/^plant/i],['remove','Remove (วันที่ถอด)',/^remove|วันที่ถอด/i],['cal','Cal (วันที่สอบเทียบ)',/^cal(\.|\s|$|\s*date)|วันที่สอบเทียบ/i],
  ['install','Install (วันที่ติดตั้ง)',/^install|วันที่ติดตั้ง/i],['bu','BU',/^bu\b/i],['rs','รับ/ส่ง',/^รับ\s*\/?\s*ส่ง/i]];
const JBX={rows:[],dup:'skip',file:''};
const jbxStr=v=>v==null?'':v instanceof Date?ymd(v):String(v).replace(/\s+/g,' ').trim();
function jbxDate(v){
  if(v instanceof Date&&!isNaN(v))return ymd(v);
  if(typeof v==='number'&&v>20000&&v<80000){const d=new Date(Math.round((v-25569)*864e5));return ymd(new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()))}
  const s=jbxStr(v);let m=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);if(m)return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/.exec(s);if(m){let y=+m[3];if(y<100)y+=2000;if(y>2400)y-=543;return `${y}-${pad(+m[2])}-${pad(+m[1])}`}
  return s;
}
/* one sheet row → a meter of the form (only the fields the file holds) */
function jbxItem(get){
  const it={witness:[]};
  JB_X.forEach(([k])=>{const raw=get(k);if(raw==null||raw==='')return;let v=jbxStr(raw);if(!v)return;
    if(k==='kind')v=/ins|instrument/i.test(v)?'ins':'fm';
    else if(k==='method'){const n=/[1-4]/.exec(v);v=n?n[0]:''}
    else if(k==='accr')v=/^(y|yes|ใช่|✓|1)/i.test(v)?'yes':/^(n|no|ไม่)/i.test(v)?'no':'';
    else if(k==='round'){const r=CAL_ROUNDS.find(x=>mdKey(x)===mdKey(v)||x.charAt(0).toUpperCase()===v.charAt(0).toUpperCase()&&v.length<=2);v=r||v}
    else if(k==='witness'){it.witness=v.split(/[,;/|]+/).map(s=>{const t=mdKey(s);const w=JB_WITNESS.find(([id,l])=>mdKey(l)===t||id===t||(id==='wm'&&/w.?m|ชั่ง/i.test(s)));return w&&w[0]}).filter(Boolean);return}
    else if(k==='lab')v=labCanon(v);
    else if(k==='size')v=v.replace(/\s*(inch|in|")\s*$/i,'');
    else if(k==='interval')v=jbIvCanon(v);/* "12 เดือน" → 1 ปี (v4.89.6) */
    else if(k==='jobNo')v=v.toUpperCase();
    else if(k==='remove'||k==='cal'||k==='install')v=jbxDate(raw);
    if(v)it[k]=v});
  if(!it.kind)it.kind=it.plant||it.remove||it.install||/instrument/i.test(it.product||'')?'ins':'fm';
  if(!it.product)it.product=it.kind==='ins'?'Instrument':'Flowmeter';
  if(it.kind==='fm'&&it.type){const t=mdKey(it.type.replace(/\s*meters?$/i,''));const hit=CAL_TYPES.find(x=>mdKey(x.replace(/\s*meter$/i,''))===t);if(hit)it.type=hit}
  return it;
}
function jbxParse(X,wb){
  for(const name of wb.SheetNames){const aoa=X.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:true,defval:''});
    const hr=aoa.slice(0,20).findIndex(r=>r.some(c=>JB_X[3][2].test(jbxStr(c))));if(hr<0)continue;
    const col={};aoa[hr].forEach((c,i)=>{const h=jbxStr(c);if(!h)return;const f=JB_X.find(([k,,re])=>col[k]==null&&re.test(h));if(f)col[f[0]]=i});
    /* a row counts only when a read column holds something (the template's numbered empty rows are skipped) */
    const used=new Set(Object.values(col));
    const rows=aoa.slice(hr+1).filter(r=>r.some((c,i)=>used.has(i)&&jbxStr(c))).map(r=>jbxItem(k=>col[k]==null?'':r[col[k]]));
    return {sheet:name,cols:Object.keys(col),rows};}
  return null;
}
async function jbxRead(file){
  let X;try{X=await loadXLSX()}catch(e){toast('โหลดตัวอ่าน Excel ไม่สำเร็จ ตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่');return}
  try{const wb=X.read(await file.arrayBuffer(),{type:'array',cellDates:true});const p=jbxParse(X,wb);
    if(!p||!p.rows.length){toast('ไม่พบตารางรายการเครื่องในไฟล์ · ต้องมีหัวคอลัมน์ TAG No. (ดูได้จากปุ่ม ดาวน์โหลดฟอร์ม Excel)');return}
    JBX.rows=p.rows.slice(0,200);JBX.file=file.name;JBX.sheet=p.sheet;JBX.cols=p.cols;JBX.more=p.rows.length-JBX.rows.length;jbxShow()}
  catch(e){toast('อ่านไฟล์ไม่สำเร็จ: '+(e&&e.message||e))}
}
const jbxHave=()=>new Map((jbEdit?jbEdit.items:[]).filter(it=>String(it.tag||'').trim()).map(it=>[mdKey(it.tag),it]));
function jbxShow(){
  let d=$('#jbxDlg');
  if(!d){d=document.createElement('dialog');d.id='jbxDlg';d.className='jbx-dlg';d.setAttribute('aria-labelledby','jbxT');document.body.appendChild(d);
    d.addEventListener('click',e=>{if(e.target.closest('[data-jbx-close]')){d.close();return}if(e.target.closest('[data-jbx-ok]'))jbxApply()});
    d.addEventListener('change',e=>{if(e.target.name==='jbx-dup'){JBX.dup=e.target.value;jbxShow()}})}
  const have=jbxHave();const seen=new Set();
  const st=it=>{const k=mdKey(it.tag||'');if(!k)return ['no','ไม่มี TAG · ข้าม'];if(seen.has(k))return ['no','TAG ซ้ำในไฟล์ · ข้าม'];seen.add(k);return have.has(k)?['dup',JBX.dup==='over'?'มีแล้ว · เขียนทับ':'มีแล้ว · ข้าม']:['new','เพิ่มใหม่']};
  const list=JBX.rows.map(it=>[it,st(it)]);JBX.plan=list;
  const nNew=list.filter(x=>x[1][0]==='new').length,nDup=list.filter(x=>x[1][0]==='dup').length,nNo=list.filter(x=>x[1][0]==='no').length;
  const nUse=nNew+(JBX.dup==='over'?nDup:0);
  d.innerHTML=`<div class="jbx-wrap"><h2 id="jbxT">นำเข้ารายการเครื่องจาก Excel</h2>
    <p class="hint">${esc(JBX.file)} · แผ่นงาน ${esc(JBX.sheet)} · อ่านได้ ${JBX.rows.length} แถว${JBX.more>0?` (เกิน 200 แถว ไม่ได้อ่าน ${JBX.more} แถว)`:''} · คอลัมน์ที่อ่าน: ${esc(JBX.cols.map(k=>(JB_X.find(x=>x[0]===k)||[])[1]).join(' · '))}</p>
    <div class="jbx-sum"><span class="new">เพิ่มใหม่ ${nNew}</span>${nDup?`<span class="dup">TAG มีในใบแล้ว ${nDup}</span>`:''}${nNo?`<span class="no">ข้าม ${nNo}</span>`:''}</div>
    ${nDup?`<div class="jb-rad jbx-dup" role="radiogroup" aria-label="TAG ที่มีในใบแล้ว"><label><input type="radio" name="jbx-dup" value="skip"${JBX.dup!=='over'?' checked':''}><span>TAG ที่มีแล้ว: ข้าม</span></label><label><input type="radio" name="jbx-dup" value="over"${JBX.dup==='over'?' checked':''}><span>TAG ที่มีแล้ว: เขียนทับด้วยค่าจากไฟล์ (ช่องว่างในไฟล์ไม่ลบของเดิม)</span></label></div>`:''}
    <div class="scroll-x plain jbx-tw"><table class="mini jbx-t"><thead><tr><th>#</th><th>ผล</th><th>ชนิด</th><th>TAG No.</th><th>Type</th><th>Size / Plant</th><th>Range</th><th>Calibration point</th><th>Lab</th><th>JOB No.</th></tr></thead><tbody>
      ${list.map(([it,[k,l]],i)=>`<tr class="${k}"><td class="num">${i+1}</td><td><span class="jbx-st ${k}">${esc(l)}</span></td><td>${it.kind==='ins'?'Instrument':'Flow Meter'}</td><td class="mono"><b>${esc(it.tag||'—')}</b></td><td>${esc(it.type||'')}</td><td>${esc(it.kind==='ins'?it.plant||'':it.size?it.size+'"':'')}</td><td>${esc(it.range||'')}</td><td>${esc(it.points||'')}</td><td>${esc(it.lab||'')}</td><td class="mono">${esc(it.jobNo||'')}</td></tr>`).join('')}</tbody></table></div>
    <p class="hint">ยังไม่บันทึกจนกว่าจะกด ส่ง / บันทึกใบรับคำร้อง · JOB No. ที่รูปแบบไม่ถูกหรือซ้ำจะถูกเตือนตอนบันทึก</p>
    <div class="jbx-act"><button type="button" class="btn ghost" data-jbx-close>ยกเลิก</button><button type="button" class="btn primary" data-jbx-ok${nUse?'':' disabled'}>เพิ่ม ${nUse} เครื่องในใบ</button></div></div>`;
  if(!d.open)d.showModal();
}
function jbxApply(){
  if(!jbEdit)return;const have=jbxHave();let add=0,over=0;
  /* the one empty starting card (only the default Product) is replaced, not kept above the imported rows */
  const blank=it=>!String(it.tag||'').trim()&&JB_ITEM_F.every(k=>k==='kind'||k==='product'||!String(it[k]||'').trim())&&!(it.witness||[]).length;
  if(jbEdit.items.length&&jbEdit.items.every(blank))jbEdit.items=[];
  /* JOB No. in the file (v4.71.0): kept only for the Planner / Lab (= opened by the import); dropped for everyone else */
  let dropJn=0;const now=new Date().toISOString();
  (JBX.plan||[]).forEach(([it])=>{if(!it.jobNo)return;if(jbCanOpen())it.jobOpen={at:now,by:S.me||null,early:false,src:'xlsx'};else{it.jobNo='';dropJn++}});
  (JBX.plan||[]).forEach(([it,[k]])=>{
    if(k==='new'){jbEdit.items.push(Object.assign({id:newId('u')},it));add++}
    else if(k==='dup'&&JBX.dup==='over'){const x=have.get(mdKey(it.tag));Object.entries(it).forEach(([f,v])=>{if(f==='witness'?v.length:v)x[f]=f==='witness'?v.slice():v});over++}});
  $('#jbxDlg').close();$('#jbItems').innerHTML=jbItemsHtml();jbLineSync();
  toast(`นำเข้าจาก Excel แล้ว · เพิ่ม ${add} เครื่อง${over?` · เขียนทับ ${over} เครื่อง`:''}${dropJn?` · ไม่นำ JOB No. ${dropJn} เลขเข้า (เปิด JOB ได้เฉพาะ Planner / Lab)`:''} · กดส่ง / บันทึกเพื่อบันทึก`);
}
/* the template's two example meters: shown on the sheet "วิธีกรอก" only, so they never come in with an import */
const JBX_EX=[{kind:'FM',tag:'FT-101',product:'Flowmeter',type:'Coriolis meter',size:'2"',cls:'150#',output:'4-20 mA',range:'0–40 m³/h',points:'10%, 50%, 100%',acc:'0.5%',interval:'1 ปี',method:'2',accr:'YES',round:'A (Excise)',witness:'Customer, Excise',lab:'LAB3'},
  {kind:'INS',tag:'PT-201',product:'Instrument',type:'PT',output:'4-20 mA',range:'0–10 bar',points:'0, 25, 50, 75, 100 %',method:'3',lab:'INS7',plant:'HD4',remove:'01/12/2026',cal:'03/12/2026',install:'05/12/2026',bu:'BU1',rs:'ทีมถอด'}];
/* แม่แบบ = a designed workbook (user, 3 Dec 2026: "ตรงปุ่มแม่แบบ … ให้ทำตารางในไฟล์ ให้ทำ design ดีๆ"; chose one sheet with coloured
   group bands · dropdowns · the examples on their own sheet "วิธีกรอก"). SheetJS (community) writes no styles, so the template is made
   with ExcelJS (loaded on the click; the plain SheetJS file is the fallback). Sheet order matters: "UUT" first — jbxParse takes the
   first sheet with a TAG head in its first 20 rows. Rows 1–3 = logo, title, PN / customer boxes (not read); row 5 = group bands;
   row 6 = the heads (JB_X names, so the import maps them; notes = how to fill); rows 7… = 50 numbered empty rows (jbxParse skips
   rows with nothing in a read column). Dropdown lists live on the hidden sheet "Lists". */
const EXJS_LIB='https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
const JBX_GROUPS=[['ข้อมูลเครื่อง (UUT)','0B6FB8','DCEBF8',['kind','tag','product','type','size','cls','output']],
  ['ข้อกำหนดการสอบเทียบ','0E8A6A','DDF2EA',['range','points','acc','interval','method','accr','round','witness']],
  ['เฉพาะ Instrument','B0479A','F5E1EF',['plant','remove','cal','install','bu','rs']],
  ['Lab · JOB No.','34496B','E4E9F1',['lab','jobNo','refer']]];
/* shorter heads for the template (each still fits its JB_X regex, so the import maps it) */
const JBX_HEAD={kind:'ชนิด FM / INS',method:'Method (1–4)',accr:'Accredit ISO/IEC 17025',witness:'Witness',remove:'Remove วันที่ถอด',cal:'Cal วันที่สอบเทียบ',install:'Install วันที่ติดตั้ง',interval:'Calibration interval',acc:'Accuracy (±)'};
const JBX_W={kind:11,tag:17,product:14,type:19,size:10,cls:9,output:14,range:18,points:22,acc:11,interval:12,method:10,accr:15,round:16,witness:26,plant:12,remove:13,cal:13,install:13,bu:8,rs:16,lab:9,jobNo:21,refer:17};
/* [ใช้กับ, how to fill] for the head notes and the sheet "วิธีกรอก" */
const JBX_HELP={kind:['ทั้งคู่','เลือก FM = Flow Meter หรือ INS = Instrument · ว่างไว้ = ระบบดูจาก Plant / วันที่ถอด'],
  tag:['ทั้งคู่','ต้องกรอกทุกแถว · แถวที่ไม่มี TAG ระบบข้าม · TAG ซ้ำในไฟล์นับครั้งเดียว'],
  product:['ทั้งคู่','ว่างไว้ = Flowmeter / Instrument ตามชนิด'],type:['ทั้งคู่','FM เลือกจากรายการ · INS เช่น PT, TT, DPT (พิมพ์เองได้)'],
  size:['Flow Meter','ขนาดท่อ (นิ้ว) เลือกจากรายการ'],cls:['Flow Meter','เช่น 150#, 300#'],output:['ทั้งคู่','เลือกหรือพิมพ์ เช่น 4-20 mA, Pulse, HART'],
  range:['ทั้งคู่','ช่วงวัด / Set Point พร้อมหน่วย'],points:['ทั้งคู่','จุดสอบเทียบ คั่นด้วย ,'],acc:['ทั้งคู่','เช่น 0.5%'],interval:['ทั้งคู่','เลือกจากรายการ 1 เดือน … 3 ปี · ค่าอื่นพิมพ์เองได้ เช่น 18 เดือน'],
  method:['ทั้งคู่','1–4 · Flow Meter ใช้ 1–2 · Instrument ใช้ 3–4\n'+JB_METHODS.join('\n')],accr:['ทั้งคู่','ISO/IEC 17025 Accredit: YES / NO'],
  round:['ทั้งคู่','เลือกจากรายการ'],witness:['ทั้งคู่','เลือกจากรายการ (ค่าเดียว หรือคู่ที่ใช้บ่อย) · None = ไม่มี Witness · ชุดอื่นพิมพ์เองได้ คั่นด้วย , เช่น Excise, Customs'],
  plant:['Instrument','Plant / พื้นที่ของเครื่อง'],remove:['Instrument','วันที่ถอด (วัน/เดือน/ปี ค.ศ.)'],cal:['Instrument','วันที่สอบเทียบ (วัน/เดือน/ปี ค.ศ.)'],
  install:['Instrument','วันที่ติดตั้ง (วัน/เดือน/ปี ค.ศ.)'],bu:['Instrument','BU1, BU2, R, I'],rs:['Instrument','วิธีรับ / ส่งเครื่อง เลือกจากรายการ'],
  lab:['ทั้งคู่','Lab ที่สอบเทียบ LAB1 … INS7'],jobNo:['ทั้งคู่','เว้นว่างได้ · ระบบนำเข้าเฉพาะเมื่อ Planner / Engineer นำเข้า · รูปแบบ JB26-LAB3-0001'],
  refer:['ทั้งคู่','JOB No. ของการสอบเทียบครั้งก่อน (ถ้ามี)']};
/* Witness dropdown (v4.89.5, user: "แม่แบบ excel ให้เป็น Drop Down ในช่อง witness"; chose one column + common pairs): a cell holds one
   value, so the list = None, each witness, then the pairs used most; any other set is typed ("Excise, Customs") — the list warns, never stops.
   The import (jbxItem) splits on , and reads the names; None = no witness */
const JBX_WIT=['None','Customer','Excise','W&M','Customs','Other','Customer, Excise','Customer, W&M','Customer, Customs','Excise, W&M','Excise, Customs','Customer, Excise, W&M'];
/* dropdowns: field → [list, strict]; strict = only the list (others warn and allow typing) */
const jbxLists=()=>({kind:[['FM','INS'],1],type:[CAL_TYPES.filter(x=>x!=='None').concat(JB_INS_TYPES),0],size:[CAL_SIZES,0],output:[JB_OUTPUTS,0],
  method:[['1','2','3','4'],1],accr:[['YES','NO'],1],round:[CAL_ROUNDS,0],interval:[JB_INTERVALS,0],witness:[JBX_WIT,0],lab:[CAL_LABS.map(jbLabCode),0],bu:[['BU1','BU2','R','I'],0],rs:[JB_INS_RS,0]});
/* the request open in the form → the template's reference boxes (v4.89.5, user: "เวลา sale กรอกข้อมูลไปแล้ว … เพิ่มไฟล์ UUT ที่มีข้อมูลของ
   Request No., ชื่อลูกค้าอยู่แล้ว"; chose the next PN marked when none is issued yet). Read from the screen, so typed-but-unsent values count */
function jbxRefOf(){
  if(!jbEdit||!$('#jbDlg')||!$('#jbDlg').open)return null;
  const j=jbEdit.id?jbById(jbEdit.id):null;const g=k=>{const el=$('#jb-'+k);return el?String(el.value||'').trim():''};
  const pn=j&&j.planNo?j.planNo:'';const next=pn?'':nextPlanNo(g('workYear')||jbYearOf(''));
  const at=j&&j.bookedAt?new Date(j.bookedAt):new Date();
  return {pn,next,cust:g('customer')||(j&&j.customer)||'',custTh:g('customerTh')||(j&&j.customerTh)||'',sale:g('sale')||(j&&j.sale)||'',date:new Date(at.getFullYear(),at.getMonth(),at.getDate())};
}
const jbxFileName=ref=>{if(!ref)return 'FLS-F-018_UUT_template.xlsx';
  const part=s=>String(s||'').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim().slice(0,60);
  return [ref.pn||'FLS-F-018',part(ref.cust),'UUT'].filter(Boolean).join('_')+'.xlsx'};
async function jbxTemplate(btn){
  btn.disabled=true;const ref=jbxRefOf();const fname=jbxFileName(ref);
  try{let EX=null;try{EX=await loadLib(EXJS_LIB,'ExcelJS')}catch(e){}
    if(EX)await saveFile(fname,await jbxBook(EX,ref),ref&&(ref.pn||ref.cust)?`ดาวน์โหลดฟอร์ม Excel แล้ว (ใส่ ${[ref.pn||ref.next,ref.cust].filter(Boolean).join(' · ')} ให้แล้ว) · กรอกแผ่น UUT แล้วกด นำเข้าจาก Excel`:'ดาวน์โหลดฟอร์ม Excel แล้ว · กรอกแผ่น UUT แล้วกด นำเข้าจาก Excel');
    else{/* no ExcelJS (offline CDN): the plain heads */
      const X=await loadXLSX();const wb=X.utils.book_new();const ws=X.utils.aoa_to_sheet([JB_X.map(x=>x[1]),...JBX_EX.map(o=>JB_X.map(([k])=>o[k]||''))]);
      ws['!cols']=JB_X.map(([k])=>({wch:JBX_W[k]||12}));X.utils.book_append_sheet(wb,ws,'UUT');
      await saveFile(fname,X.write(wb,{type:'array',bookType:'xlsx'}))}}
  catch(e){toast('สร้างฟอร์ม Excel ไม่สำเร็จ')}finally{btn.disabled=false}
}
async function jbxBook(EX,info){
  const F='Tahoma',N=50,R0=7,HEAD=6;const wb=new EX.Workbook();wb.creator='BU1 LabOps';wb.created=new Date();
  const fields=JBX_GROUPS.flatMap(g=>g[3]);const nc=fields.length+1;const name=k=>JBX_HEAD[k]||(JB_X.find(x=>x[0]===k)||[])[1]||k;
  const grpOf=k=>JBX_GROUPS.find(g=>g[3].includes(k));const colL=i=>{let s='';for(let n=i;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
  const fill=c=>({type:'pattern',pattern:'solid',fgColor:{argb:'FF'+c}});const line=c=>({style:'thin',color:{argb:'FF'+(c||'C9D3E1')}});
  const box=c=>({top:line(c),left:line(c),bottom:line(c),right:line(c)});const font=(o)=>Object.assign({name:F,size:10,color:{argb:'FF0B1B33'}},o||{});
  const ws=wb.addWorksheet('UUT',{properties:{tabColor:{argb:'FF0B6FB8'}},views:[{state:'frozen',xSplit:3,ySplit:HEAD,topLeftCell:'D'+R0,showGridLines:false}],
    pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,margins:{left:.3,right:.3,top:.4,bottom:.5,header:.2,footer:.25},printTitlesRow:`${HEAD-1}:${HEAD}`},
    headerFooter:{oddFooter:'&L&8FLS-F-018 · UUTs List and Calibration Requirements&R&8หน้า &P / &N'}});
  ws.columns=[{width:5}].concat(fields.map(k=>({width:JBX_W[k]||12})));
  /* logo (skipped when it cannot be read) */
  try{const b=await (await fetch(orgLogoUrl())).blob();const url=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(b)});
    ws.addImage(wb.addImage({base64:url,extension:'png'}),{tl:{col:.15,row:.2},ext:{width:118,height:59}})}catch(e){}
  [30,20,24,8,22,40].forEach((h,i)=>ws.getRow(i+1).height=h);
  const put=(a,v,st)=>{const c=ws.getCell(a);c.value=v;Object.assign(c,st||{});return c};
  const L=colL(nc);
  ws.mergeCells(`D1:${colL(nc-4)}1`);put('D1','รายการเครื่องที่ส่งสอบเทียบ · UUTs List and Calibration Requirements',{font:font({size:16,bold:true}),alignment:{vertical:'middle'}});
  ws.mergeCells(`D2:${colL(nc-4)}2`);put('D2','แนบกับใบรับคำร้องขอรับบริการสอบเทียบ (FLS-F-018) · หนึ่งแถวต่อหนึ่งเครื่อง · ชี้ที่หัวคอลัมน์เพื่อดูวิธีกรอก · ตัวอย่างอยู่ที่แผ่น "วิธีกรอก"',{font:font({size:9,color:{argb:'FF4A5B75'}}),alignment:{vertical:'middle'}});
  ws.mergeCells(`${colL(nc-2)}1:${L}1`);put(colL(nc-2)+'1','FLS-F-018',{font:font({size:13,bold:true,color:{argb:'FF0B6FB8'}}),alignment:{horizontal:'center',vertical:'middle'},border:box('0B1B33')});
  ws.mergeCells(`${colL(nc-2)}2:${L}2`);put(colL(nc-2)+'2','ฟอร์มนำเข้า · UUT',{font:font({size:8,color:{argb:'FF4A5B75'}}),alignment:{horizontal:'center',vertical:'middle'},border:box('0B1B33')});
  /* row 3: reference boxes (not read by the import) */
  const ref=[['D3','Request No. (PN)','E3:F3'],['G3','ลูกค้า','H3:K3'],['L3','Sale / ผู้ส่ง','M3:N3'],['O3','วันที่ส่ง','P3:Q3']];
  ref.forEach(([a,l,r])=>{put(a,l,{font:font({size:9,bold:true,color:{argb:'FF34496B'}}),alignment:{horizontal:'right',vertical:'middle'}});ws.mergeCells(r);
    const c=ws.getCell(r.split(':')[0]);c.fill=fill('FFF8DC');c.border={bottom:line('8A979C')};c.font=font({bold:true});c.alignment={vertical:'middle'}});
  ws.getCell('P3').numFmt='dd/mm/yyyy';
  /* filled from the open request (v4.89.5): PN, or the next PN with a note; customer; Sale; the day it was sent (today for a new one) */
  if(info){const pn=ws.getCell('E3');
    if(info.pn)pn.value=info.pn;
    else if(info.next){pn.value={richText:[{text:info.next,font:font({bold:true})},{text:'\nเลขถัดไป · ยืนยันเมื่อส่ง',font:font({size:7.5,italic:true,color:{argb:'FFB45309'}})}]};
      pn.alignment={vertical:'middle',wrapText:true};ws.getRow(3).height=32}
    if(info.cust||info.custTh)ws.getCell('H3').value=[info.cust,info.custTh].filter(Boolean).join(' / ');/* English / ไทย (v4.90.2) */if(info.sale)ws.getCell('M3').value=info.sale;if(info.date)ws.getCell('P3').value=info.date;
    ['E3','H3','M3','P3'].forEach(a=>{const c=ws.getCell(a);c.alignment=Object.assign({},c.alignment,{vertical:'middle',wrapText:true})})}
  put('R3','← ไว้อ้างอิง ระบบไม่อ่านแถวนี้',{font:font({size:8,italic:true,color:{argb:'FF8A979C'}}),alignment:{vertical:'middle'}});
  /* row 5 = group bands, row 6 = heads */
  ws.mergeCells(`A${HEAD-1}:A${HEAD}`);put('A'+(HEAD-1),'#',{font:font({bold:true,color:{argb:'FFFFFFFF'}}),fill:fill('0B1B33'),alignment:{horizontal:'center',vertical:'middle'},border:box('0B1B33')});
  let ci=2;JBX_GROUPS.forEach(([gl,dark,light,ks])=>{const a=colL(ci),b=colL(ci+ks.length-1);ws.mergeCells(`${a}${HEAD-1}:${b}${HEAD-1}`);
    put(a+(HEAD-1),gl,{font:font({bold:true,size:10.5,color:{argb:'FFFFFFFF'}}),fill:fill(dark),alignment:{horizontal:'center',vertical:'middle'},border:box(dark)});
    ks.forEach((k,j)=>{const c=ws.getCell(HEAD,ci+j);const [use,how]=JBX_HELP[k]||['',''];
      c.value=k==='tag'?{richText:[{text:name(k)+' ',font:font({bold:true})},{text:'*',font:font({bold:true,color:{argb:'FFD03B3B'}})}]}:name(k);
      c.font=font({bold:true,size:9.5});c.fill=fill(light);c.alignment={horizontal:'center',vertical:'middle',wrapText:true};
      c.border={top:line(dark),left:line('FFFFFF'),right:line('FFFFFF'),bottom:{style:'medium',color:{argb:'FF'+dark}}};
      c.note={texts:[{font:{bold:true,size:9,name:F},text:name(k)+'\n'},{font:{size:9,name:F},text:`ใช้กับ: ${use}\n${how}`}]}});
    ci+=ks.length});
  ws.getCell('A'+HEAD).border=box('0B1B33');
  /* the hidden list sheet + dropdowns */
  const lists=jbxLists();const ls=wb.addWorksheet('Lists',{state:'veryHidden'});const ref2={};
  Object.entries(lists).forEach(([k,[l]],i)=>{const c=colL(i+1);ls.getCell(c+'1').value=k;l.forEach((v,j)=>ls.getCell(c+(j+2)).value=v);ref2[k]=`Lists!$${c}$2:$${c}$${l.length+1}`});
  /* data rows: numbered, zebra, the Instrument group tinted, dates as dates, codes as text */
  for(let r=R0;r<R0+N;r++){const z=(r-R0)%2===1;ws.getRow(r).height=20;
    const n=ws.getCell(r,1);n.value=r-R0+1;n.font=font({size:9,color:{argb:'FF8A979C'}});n.alignment={horizontal:'center',vertical:'middle'};n.fill=fill(z?'EEF2F7':'F5F7FA');n.border=box();
    fields.forEach((k,j)=>{const c=ws.getCell(r,j+2);const ins=grpOf(k)[0]==='เฉพาะ Instrument';
      c.font=font(k==='tag'||k==='jobNo'?{bold:k==='tag'}:{});c.fill=fill(ins?(z?'F6EAF2':'FCF6FA'):(z?'F5F8FC':'FFFFFF'));c.border=box();
      c.alignment={vertical:'middle',horizontal:['kind','size','cls','method','accr','lab','bu'].includes(k)?'center':'left',wrapText:k==='points'||k==='witness'};
      if(['remove','cal','install'].includes(k)){c.numFmt='dd/mm/yyyy';c.dataValidation={type:'date',operator:'greaterThan',allowBlank:true,formulae:[new Date(2000,0,1)],showErrorMessage:true,errorStyle:'warning',errorTitle:'วันที่',error:'ใส่เป็นวันที่ เช่น 05/12/2026'}}
      else if(['tag','jobNo','refer','size','cls','method'].includes(k))c.numFmt='@';
      const v=lists[k];if(v)c.dataValidation={type:'list',allowBlank:true,formulae:[ref2[k]],showErrorMessage:true,errorStyle:v[1]?'stop':'warning',errorTitle:name(k),error:v[1]?`เลือกจากรายการ: ${v[0].join(' / ')}`:'ค่านี้ไม่อยู่ในรายการ · กด ใช่ เพื่อใช้ค่าที่พิมพ์'}})}
  /* sheet 2: วิธีกรอก + the examples */
  const hs=wb.addWorksheet('วิธีกรอก',{properties:{tabColor:{argb:'FF0E8A6A'}},views:[{showGridLines:false}],pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0}});
  hs.columns=[{width:30},{width:22},{width:13},{width:9},{width:58},{width:22},{width:22}];
  hs.mergeCells('A1:G1');Object.assign(hs.getCell('A1'),{value:'วิธีกรอกฟอร์มรายการเครื่องที่ส่งสอบเทียบ',font:font({size:15,bold:true})});hs.getRow(1).height=28;
  const steps=['กรอกแผ่น "UUT" หนึ่งแถวต่อหนึ่งเครื่อง · มี 50 แถว เพิ่มแถวต่อท้ายได้ (นำเข้าได้ครั้งละไม่เกิน 200 เครื่อง)',
    'ทุกแถวต้องมี TAG No. · เลือกชนิด FM หรือ INS · กลุ่มสีชมพู "เฉพาะ Instrument" ไม่ต้องกรอกสำหรับ Flow Meter',
    'ช่องที่มีปุ่มลูกศรลงเมื่อคลิก เลือกจากรายการได้ · ชี้ที่หัวคอลัมน์เพื่อดูคำอธิบาย',
    'ห้ามเปลี่ยนชื่อหัวคอลัมน์ (ลบหรือย้ายคอลัมน์ที่ไม่ใช้ได้) · ช่อง Request No. / ลูกค้า ด้านบนไว้อ้างอิง ระบบไม่อ่าน',
    'ในระบบ: ใบรับคำร้อง › รายการเครื่องที่ส่งสอบเทียบ › นำเข้าจาก Excel › ตรวจในหน้าตัวอย่าง › เพิ่มในใบ › ส่ง / บันทึกใบรับคำร้อง'];
  steps.forEach((s,i)=>{const r=i+3;hs.mergeCells(`B${r}:G${r}`);Object.assign(hs.getCell('A'+r),{value:`ขั้นที่ ${i+1}`,font:font({bold:true,color:{argb:'FF0E8A6A'}}),alignment:{horizontal:'right',vertical:'middle'}});
    Object.assign(hs.getCell('B'+r),{value:s,font:font(),alignment:{vertical:'middle',wrapText:true}});hs.getRow(r).height=20});
  const H=10;['คอลัมน์','กลุ่ม','ใช้กับ','ต้องกรอก','วิธีกรอก / ค่าที่รับได้','ตัวอย่าง Flow Meter','ตัวอย่าง Instrument'].forEach((t,i)=>{const c=hs.getCell(H,i+1);
    Object.assign(c,{value:t,font:font({bold:true,color:{argb:'FFFFFFFF'}}),fill:fill('0B1B33'),alignment:{horizontal:'center',vertical:'middle'},border:box('0B1B33')})});hs.getRow(H).height=22;
  fields.forEach((k,i)=>{const r=H+1+i;const g=grpOf(k);const [use,how]=JBX_HELP[k]||['',''];const z=i%2===1;
    [name(k),g[0],use,k==='tag'?'✓':'',how,(JBX_EX[0][k]||''),(JBX_EX[1][k]||'')].forEach((v,j)=>{const c=hs.getCell(r,j+1);c.value=v;
      c.font=font(j===0?{bold:true}:j===3?{bold:true,color:{argb:'FFD03B3B'}}:j>=5?{color:{argb:'FF34496B'}}:{});c.border=box();
      c.fill=fill(j===0?g[2]:z?'F5F8FC':'FFFFFF');c.alignment={vertical:'top',wrapText:true,horizontal:j===3?'center':'left'}});
    hs.getCell(r,1).border=Object.assign(box(),{left:{style:'thick',color:{argb:'FF'+g[1]}}})});
  wb.views=[{activeTab:0}];
  return await wb.xlsx.writeBuffer();
}
document.addEventListener('click',e=>{
  if(e.target.closest('[data-jbx-imp]')){const f=$('#jbXlsx');if(f){f.value='';f.click()}return}
  const tp=e.target.closest('[data-jbx-tpl]');if(tp)jbxTemplate(tp);
});
document.addEventListener('change',e=>{if(e.target.id==='jbXlsx'&&e.target.files&&e.target.files[0]){JBX.dup='skip';jbxRead(e.target.files[0])}});
