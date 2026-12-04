'use strict';
/* BU1 Weekly Plan · Check Sheet ในระบบ (user, 15 Oct 2026: "เพิ่มข้อมูลของการทำ Check Sheet และการทำ Check Sheet เสร็จต้องมีการ approve เป็น step";
   chose: every section confirmed one by one (QC Pass / Fail + who + when) then the whole sheet approved · approvers listed in ข้อมูลหลัก ·
   all four forms · signatures drawn on screen).
   The team's paper forms, as data (CS_FORMS): QC LAB FLS-F-161 · Data Flow Meter Check Sheet FLS-F-122 (one per meter of a booking) ·
   Remove-Reinstall Transmitter Check Sheet FLS-F-162 (per meter) · Service Report FLS-F-158 (per plan / day).
   collection "checks" ↔ app_settings rows bu1wp_chk:<id> = {form, no, jobId, itemId, taskId, planNo, title,
     h:{header fields}, v:{check items}, tb:{tables: rows}, steps:{sectionId:{res pass|fail|ok, by, at, note}}, sig:{key:{name, img, at, kind}},
     state draft|submitted|approved|rejected, submittedAt/By, approvedAt/By, approveNote, rejectedAt/By, rejectReason, createdAt/By, updatedAt/By, history}.
   Workflow: draft → (every required section confirmed, signatures) ส่งตรวจ → approver อนุมัติ / ตีกลับ (reason) → rejected is edited and sent again;
   an approver may reopen an approved sheet (reason). The person who sent it cannot approve it. Status chip Delay / On Process / Timely. */
S.checks=[];S.checksReady=false;S.csF={tab:'draft',form:'',q:'',view:''};
const CS_SIGN_GOV=[['excise','Excise'],['wm','W&M'],['custom','Custom']];
const CS_FORMS={
  qc:{code:'FLS-F-161',pre:'QC',name:'QC LAB',sub:'ขั้นตอนการปฏิบัติงานสอบเทียบใน Lab',per:'item',
    head:[['customer','Customer'],['tag','Tag No.'],['receiveDate','Receive Date','date'],['requestNo','Request No.'],
      ['sensorMfr','Sensor · Manufacturer'],['sensorModel','Sensor · Model'],['sensorSerial','Sensor · Serial No.'],['txMfr','Transmitter · Manufacturer'],['txModel','Transmitter · Model'],['txSerial','Transmitter · Serial No.']],
    secs:[
      {id:'s1',t:'1. รับอุปกรณ์',qc:1,items:['ถ่ายรูปอุปกรณ์ขณะอยู่ในบรรจุภัณฑ์ / ขณะอยู่ในยานพาหนะ / อุปกรณ์ต่อพ่วง','ตรวจเช็คสารตกค้างใน Flowmeter ก่อนเข้าพื้นที่แลป','ตรวจสอบข้อมูลจากแผนงานเทียบกับอุปกรณ์','ตรวจสอบข้อมูลจากใบคำร้องขอรับบริการสอบเทียบ (FLS-F-018) เทียบกับอุปกรณ์','เขียนใบรับส่งของ (FLS-F-024) จัดเก็บเอกสารตามเลข Request No.','ติดป้ายชี้บ่ง (FLS-F-023)','เช็คสภาพอุปกรณ์แต่ละตัว พร้อมถ่ายรูปประกอบ','เช็ค On Power แต่ละตัว']},
      {id:'s2',t:'2. Check Configuration (Before)',qc:1,items:['Save Configuration Before','จดบันทึก Configuration Before ลง Data flow meter Form (FLS-F-122)','Set configuration For Calibrate','Up load Configuration Before จัดเก็บ']},
      {id:'s3',t:'3. Install For Calibrate',qc:1,items:['เช็ค Alignment','เช็ค Leak']},
      {id:'s4',t:'4. Wiring For Calibrate',qc:1,items:['เช็ค Wiring','เช็ค สัญญาณ']},
      {id:'s5',t:'5. Calibrate',qc:1,items:['Mode calibration (Mass / Volume)','เลือกใช้แบบ Form excel','เช็ค Input K-Factor to Flowcom ค่าต้องเท่ากับ Set output Flowmeter (ถ้าหน้างานมี Flowcom)','On Process Calibrate','ตรวจสอบข้อมูลจากกราฟมือ (ตัวเลขที่ใช้ในการคำนวณถูกต้องหรือไม่)','แจ้งผล Report (กราฟ) ให้ทีมงาน Lab ทราบก่อนส่งให้ลูกค้า / Sale ทราบ','ติดสติ๊กเกอร์ cal (FLS-F-011)','นำข้อมูลใส่ลงใน file กลาง ครบถ้วน เช่น config ข้อมูลดิบ รูป']},
      {id:'s6',t:'6. Disconnect & Remove Wiring',qc:1,items:['เช็คความครบถ้วนของน็อต Terminal หลัง Remove Wiring และต่อพ่วงอื่นๆ ให้ครบถ้วนเหมือนเดิม','เช็ค วาล์ว ก่อน เดรน','Drain น้ำ / vent pressure','ปิดหน้าแปลนบน Skid','Purge น้ำออกจาก Flow meter ให้แห้ง','ติดสติกเกอร์หน้าแปลน']},
      {id:'s7',t:'7. Check Configuration (After)',qc:1,items:['Save Configuration After','จดบันทึก Configuration After ลง Data flow meter Form (FLS-F-122)','ปรับ configuration มาตรวจสอบ','Up load Configuration After จัดเก็บ']},
      {id:'s8',t:'8. Cleaning',qc:1,items:['ทำความสะอาด Flowmeter','ปรับ configuration มาเช็ค และ Recheck configuration (เป็นคนละคนกับคนคืน configuration)','จัดเก็บในพื้นที่เตรียมส่ง'],other:'s7'},
      {id:'s9',t:'9. Report',qc:1,items:['ออกรายงานผลการสอบเทียบ (Report / Certificate)']},
      {id:'s10',t:'10. ส่งอุปกรณ์',qc:1,items:['ถ่ายรูปอุปกรณ์ขณะอยู่ในบรรจุภัณฑ์ / ขณะอยู่ในยานพาหนะ / อุปกรณ์ต่อพ่วง พร้อมถ่ายรูปประกอบ','เตรียมเอกสารใบคำร้องขอรับบริการสอบเทียบ (FLS-F-018) สำหรับให้ลูกค้าเซ็นต์','เขียนใบรับส่งของ (FLS-F-024)','ถอดป้ายชี้บ่ง (FLS-F-023)','Scan และนำเอกสารใบรับส่งของ (FLS-F-024) / รูปถ่าย จัดเก็บเอกสารตามเลข Request No.']}]},
  data:{code:'FLS-F-122',rev:'5',pre:'DF',name:'Data Flow Meter Check Sheet',sub:'ข้อมูลมิเตอร์ และ Configuration ก่อน / ระหว่าง / หลังสอบเทียบ',per:'item',
    head:[['customer','Customer'],['highPressure','High Pressure Flowmeter','yn'],['type','Meter · Type'],['tag','Meter · Tag'],['size','Connection size'],['receiveDate','Receive Date','date'],['calDate','Cal. Date','date'],
      ['cfgStatus','Configuration Status','yn'],['cfgLocation','Configuration · Location'],['saveName','Save Name'],['sensorMake','Sensor · Make'],['sensorModel','Sensor · Model'],['sensorSerial','Sensor · Serial No.'],
      ['txMake','Transmitter · Make'],['txModel','Transmitter · Model'],['txSerial','Transmitter · Serial No.'],['referJob','Data History · Refer Job No.']],
    secs:[
      {id:'cfg',t:'Configuration',ok:1,table:{k:'cfg',min:12,cols:[['d','Description',3],['b','Before calibration',2],['p','Process calibration',2],['a','After calibration',2],['c','ตรวจ','sel',['','Yes','No','แก้ไขแล้ว']]],
        quick:['Name plate · GK','Name plate · GKL','GK','GKL','Density','terminals A','measurement A','range max A','terminals D','pulse shape','100% pulse rate','measurement D','range max D','LFC threshold','LFC hysteresis']},
        fields:[['hpBefore','Config Before ถูก set ตาม High Pressure Cert.','yn'],['hpAfter','Config After ถูก set ตาม High Pressure Cert.','yn']]},
      {id:'rec',t:'บันทึกข้อมูล (Record data)',ok:1,note:'ผู้บันทึกข้อมูล Configuration'},
      {id:'re',t:'ตรวจซ้ำข้อมูล (Recheck data)',ok:1,other:'rec',note:'ต้องเป็นคนละคนกับผู้บันทึก'},
      {id:'ri1',t:'Recheck data หลังติดตั้ง · ครั้งที่ 1',ok:1,opt:1},
      {id:'ri2',t:'Recheck data หลังติดตั้ง · ครั้งที่ 2',ok:1,opt:1}]},
  rr:{code:'FLS-F-162',pre:'RR',name:'Remove-Reinstall Transmitter Check Sheet',sub:'ถอด-ติดตั้งหน้างาน',per:'item',
    head:[['inst','Instrument Transmitter','checks',['Pressure','D/P','Flow Tx','Level','Temp Tx','Temp. Sensor']],['fm','Flow meter','checks',['Mass Flow','Vortex flow','Magnetic flow','PD Meter','Ultrasonic','Other']],
      ['plant','Plant'],['location','Location'],['tag','Tag no.'],['flange','Flange size'],['cls','Class'],['rangeTrans','Range Trans.'],['rangeDisplay','Range display'],['rangeDcs','Range DCS'],
      ['scaffold','Scaffolding','checks',['Require','Not require','Installation','Remove']],['heavy','Heavy Equipment','checks',['Crane','Hiab','Hanging Hoist','Other']],['craneTon','Crane (Ton)'],
      ['gasket','Gasket','checks',['Non-Asbestos','Spiral Wound PTFE','Spiral Wound Graphite','Teflon (PTFE)']],['insul','Insulation','checks',['Hot','Cold','Remove','Install']]],
    secs:[
      {id:'rm',t:'Inspection Activity · ถอด (Remove)',ok:1,note:'Tested and inspected by · REMOVE',items:['ถอดสาย Signal อุปกรณ์','ถอด Power Cable','ถอด flange','ถอด accessories','Mark ทิศทาง Flow meter flange / pipe',['Check flange flow meter','o',['Pass','Not pass']],'ติดตั้ง wood plate or Plastic Cover @ Flange Meter','ติดตั้ง Plastic Cover ป้องกัน Diaphragm Transmitter','ติดตั้ง blind flange or blind plate @ pipe line after remove']},
      {id:'in',t:'Inspection Activity · ติดตั้ง (Reinstall)',ok:1,note:'Tested and inspected by · REINSTALL',items:['ติดตั้งสาย Signal อุปกรณ์','ติดตั้ง Power Cable','ติดตั้ง flange','ติดตั้ง accessories',['Bolts & Nuts','o',['ใหม่','เก่า']],'Use new gasket','Bolt alignment after reinstall','Leakage test','Loop Test','Service / manifold valve open and balance valve',['Torque Value (if require)','val'],['Flange Torque Value (if require)','val'],['ตรวจสอบจอ Transmitter','o',['Normal','Fail']],'หมีบซีล Flow Transmitter','Save configuration']},
      {id:'fc',t:'Flow Computer',ok:1,opt:1,items:['Print Before / After of Snapshort + Configuration','Save file configuration Flow computer','คืนค่า Override Temp / Pressure / Flow','ตรวจสอบ Temp / Pressure / Flow ทุกค่ากลับมาอ่าน online','หมีบซีลตู้ FLOW COMPUTER','Lock switch Controller (กรณีพื้นที่ Tuckload)']},
      {id:'res',t:'Inspection Result',ok:1,table:{k:'tb',min:4,cols:[['n','สาย',1],['tb1','TB',1],['c1','Color',1],['tb2','TB',1],['c2','Color',1]],seed:[{n:'Power'},{n:'Signal'},{n:'Sensor'},{n:'Sensor'}]},
        table2:{k:'loop',min:5,title:'Loop Test Signal',cols:[['uf','Upward · Field simulation',1],['ud','Upward · DCS Reading',1],['df','Downward · Field simulation',1],['dd','Downward · DCS Reading',1]]},
        fields:[['temp','Confirm Temp Sensor with DCS · Temp Value (°C)'],['density','ค่า Density (kg/m3)'],['zBefore','ค่าก่อน Verify Zero'],['zAfter','ค่าหลัง Verify Zero'],['zCal','ค่า Calibrate Zero (ถ้าจำเป็น)'],['zLive','ค่า Live ZERO']],
        items:['ZERO: เปิด Produce เข้าสู่ระบบ meter ก่อนทำการ Zero','ZERO: ตรวจสอบ Produce ต้องเต็มให้เต็มท่อ และไม่มีอากาศเหลือภายในท่อ ก่อน ZERO METER','ZERO: ตรวจสอบ Density ก่อนทำการ Zero','ZERO: ตรวจสอบ Pressure ในท่อก่อนทำการ Zero Meter']},
      {id:'sig',t:'Customer Witness',sign:[['customer','Customer witness']],opt:1/* Government witness removed (user, 1 Dec 2026); a stored sig.gov stays in the record, not shown */}]},
  sr:{code:'FLS-F-158',pre:'SR',name:'Service Report',sub:'รายงานบริการหน้างาน',per:'plan',noAppr:1/* no approval step (user, 1 Dec 2026) — csNoAppr */,
    head:[['requestNo','Request No.'],['customer','Customer'],['location','Location'],['attn','Attn. Person'],['tel','Tel. No.'],['serviceDate','Service date','date'],
      ['team','Flowlab Team','area'],['transport','Transport','radio',['Request transport from GA','Pickup truck of Laboratory department','Other']],['plate','License plate / Other'],
      ['w1s','Working time · First · Start','time'],['w1f','First · Finished','time'],['w2s','Second · Start','time'],['w2f','Second · Finished','time'],['w3s','Third · Start','time'],['w3f','Third · Finished','time']],
    secs:[
      {id:'work',t:'งานที่ทำต่อ Tag',ok:1,table:{k:'items',min:3,cols:[['tag','Tag / SN',2],['product','Product',1],['type','Type',1],['size','Size',1],['cls','Class',1],['gasket','Gasket','sel',['','Customer','FLS']],
        ['dis','Disconnection','chk'],['ins','Installation','chk'],['torque','Test Torque','chk'],['zero','Set zero','chk'],['loop','Loop test','chk'],['linear','Input linear','chk'],['leak','Test leak','chk'],['hiab','Hiab (Ton)',1],['crane','Crane (Ton)',1],['other','Other',2]]}},
      {id:'result',t:'ผล / ปัญหาของงาน',ok:1,fields:[['remark','Remark','area'],['result','Result / Work Problem','area'],['additional','Additional','area']]},
      /* user, 1 Dec 2026 (v4.67.2): "แก้ตรงลายเซ็นแก้เป็น Flowlab leader, customer และ government (W&M, Excise) ตามลำดับ"; chose Sale out (a stored
         sig.sale stays, unshown) · Government optional with W&M / Excise. Supersedes v4.62.1 (label Flowlab), v4.63.2 (no Government), v4.63.3 (Sale).
         Key gov = the same key as before v4.63.2, so a Government signature saved then shows again */
      {id:'sig',t:'ลายเซ็น',sign:[['leader','Flowlab leader'],['customer','Customer'],['gov','Government',[['wm','W&M'],['excise','Excise']]]],need:['leader','customer']}]}
};
const CS_STATE={draft:{th:'กำลังทำ',c:'var(--warn)'},submitted:{th:'รออนุมัติ',c:'var(--accent)'},approved:{th:'เสร็จแล้ว',c:'var(--good)'},rejected:{th:'ตีกลับแก้ไข',c:'var(--crit)'}};
/* Service Report has no approval step (user, 1 Dec 2026: "service report ลบการอนุมัติออก"; chose the whole step + older sheets read as done):
   ยืนยันเสร็จ writes state 'approved' at once (same fields as before, approvedBy = the person who finished it), so every "approved SR" rule
   (after-job document, ติดตามเอกสาร Onsite) keeps working; an older SR still 'submitted' is read as done by csNorm on load (nothing written) */
/* v4.77.0 (user, 2 Dec 2026: "ลบการแสดงการอนุมัติที่โชว์ในเอกสารออกทั้งหมด"; chose Check Sheet print / PDF + the app's screen): NO form has an
   approval step any more — every Check Sheet works like the Service Report did since v4.64.0 (ยืนยันเสร็จ = state approved at once, an
   older "submitted" one reads as done via csNorm, no approver list, no approval box / status row on the print). Stored fields unchanged. */
function csNoAppr(c){return !!c}
function csNorm(c){return csNoAppr(c)&&c.state==='submitted'?Object.assign({},c,{state:'approved',approvedAt:c.approvedAt||c.submittedAt||'',approvedBy:c.approvedBy||c.submittedBy||null}):c}
const CS_DONE={th:'เสร็จแล้ว',c:'var(--good)'};
const csSt=c=>csNoAppr(c)&&c.state==='approved'?CS_DONE:(CS_STATE[c&&c.state]||CS_STATE.draft);
/* reopen a finished SR: the person who finished it, or admin / planner */
const csCanReopen=c=>csNoAppr(c)&&c.state==='approved'&&canWork()&&(can('master')||(!!csMe()&&String(c.approvedBy||c.submittedBy||'').toLowerCase()===csMe()));
const csById=id=>S.checks.find(c=>c.id===id)||null;
/* the meter's JOB No. from its request (v4.69.0, linked across the system): a sheet of one meter (itemId) reads it live */
function csJobNo(c){if(!c||!c.itemId)return '';const j=c.jobId?jbById(c.jobId):S.jobs.find(x=>(x.items||[]).some(i=>i.id===c.itemId));
  const it=j&&(j.items||[]).find(i=>i.id===c.itemId);return String((it&&it.jobNo)||'').toUpperCase()}
const csMe=()=>String(S.me||'').trim().toLowerCase();
const csWho=b=>b?esc(String(b).split('@')[0]):'—';
/* approvers per form (ข้อมูลหลัก › ผู้อนุมัติ Check Sheet); none listed / off the central DB = admin + planner */
const csApprovers=f=>String(((S.cfg||{}).csApprovers||{})[f]||'').split(/[\s,;]+/).map(x=>x.trim().toLowerCase()).filter(Boolean);
function canApprove(c){
  if(!c||csNoAppr(c)||c.state!=='submitted'&&c.state!=='approved')return false;
  const l=csApprovers(c.form);const ok=S.backend==='supabase'&&l.length?l.includes(csMe()):can('master');
  return ok&&!(S.backend==='supabase'&&csMe()&&String(c.submittedBy||'').toLowerCase()===csMe());/* not your own */
}
const canEditCs=c=>!!c&&(c.state==='draft'||c.state==='rejected')&&canWork();
/* every item key of a section */
const csItemKey=(s,i)=>`${s.id}.${i}`;
const csItemDef=it=>Array.isArray(it)?{l:it[0],t:it[1],o:it[2]}:{l:it,t:'chk'};
function csSecDone(c,s){const st=c.steps&&c.steps[s.id];return !!(st&&st.at)}
const csReqSecs=f=>CS_FORMS[f].secs.filter(s=>!s.opt&&(s.qc||s.ok||s.need));
function csProgress(c){const req=csReqSecs(c.form);const n=req.filter(s=>s.sign?csSignOk(c,s):csSecDone(c,s)).length;return [n,req.length]}
const csSignOk=(c,s)=>(s.need||[]).every(k=>c.sig&&c.sig[k]&&c.sig[k].img);

/* Delay / On Process / Timely (the same chips as ใบรับคำร้องขอรับบริการสอบเทียบ): 1 working day to approve after it is sent; a sheet still open
   a working day after its date (plan date / receive date / made) is Delay */
function csFlow(c){
  if(!c)return null;const days=Math.max(1,Number(((S.cfg||{}).jobKpi||{}).csDays)||1);
  if(csNoAppr(c)&&c.state==='approved')return ['timely',`เสร็จ ${jbWhen(c.approvedAt)}`];
  if(c.state==='approved'){const due=addWorkDays(new Date(c.submittedAt||c.createdAt),days);return new Date(c.approvedAt)<=due?['timely',`อนุมัติ ${jbWhen(c.approvedAt)}`]:['delay',`อนุมัติช้า (${jbWhen(c.approvedAt)})`]}
  if(c.state==='submitted'){const due=addWorkDays(new Date(c.submittedAt),days);return Date.now()>due?['delay',`รออนุมัติเกินกำหนด ${jbWhen(due)}`]:['process',`ต้องอนุมัติภายใน ${jbWhen(due)}`]}
  if(c.state==='rejected')return ['delay',`ตีกลับ: ${c.rejectReason||''}`];
  const ref=c.h&&(c.h.serviceDate||c.h.calDate||c.h.receiveDate)||String(c.createdAt||'').slice(0,10);
  const due=ref?addWorkDays(parseD(ref.slice(0,10)),days):null;
  return due&&Date.now()>due?['delay',csNoAppr(c)?'ยังไม่เสร็จ · เลยกำหนด':'ยังไม่ส่งตรวจ · เลยกำหนด']:['process','กำลังทำ'];
}
function nextCsNo(form){
  const d=new Date();const pre=`${CS_FORMS[form].pre}-${String(d.getFullYear()).slice(-2)}-${pad(d.getMonth()+1)}`;
  const max=S.checks.map(c=>String(c.no||'')).filter(x=>x.startsWith(pre)).map(x=>Number(x.slice(pre.length))||0).reduce((a,b)=>Math.max(a,b),0);
  return pre+String(max+1).padStart(3,'0');
}
/* ---------- new sheet: the header comes from the booking / plan (nothing typed twice) ---------- */
function csPrefill(form,job,item,task){
  const j=job||{},it=item||{},t=task||{};const h={};
  if(form==='qc')Object.assign(h,{customer:j.customer||t.customer||'',tag:it.tag||'',receiveDate:j.receiveDate||'',requestNo:j.planNo||t.planNo||''});
  if(form==='data')Object.assign(h,{customer:j.customer||t.customer||'',highPressure:j.highPressure?'yes':'',type:it.type||'',tag:it.tag||'',size:[it.size?it.size+'"':'',it.cls].filter(Boolean).join(' '),receiveDate:j.receiveDate||'',calDate:t.date||'',referJob:it.refer||''});/* made from a plan: Cal. Date = the plan's day */
  if(form==='rr'){const ty=norm(it.type||'');Object.assign(h,{plant:j.location||t.location||'',location:t.location||j.location||'',tag:it.tag||'',flange:it.size?it.size+'"':'',cls:it.cls||'',
    fm:/coriolis|mass/.test(ty)?['Mass Flow']:/vortex/.test(ty)?['Vortex flow']:/mag/.test(ty)?['Magnetic flow']:/ultra/.test(ty)?['Ultrasonic']:/pd|positive/.test(ty)?['PD Meter']:[],rangeTrans:it.range||''})}
  if(form==='sr'){const cars=typeof deptCars==='function'?deptCars(t):[];
    Object.assign(h,{requestNo:t.planNo||j.planNo||'',customer:t.customer||j.customer||'',location:t.location||j.location||'',attn:contactName(contactOf(t))||contactName(contactOf(j)),tel:contactPhones(contactOf(t))||contactPhones(contactOf(j)),serviceDate:t.date||'',
      team:(t.staffIds||[]).map(staffName).concat(t.guests||[]).map((n,i)=>`${i+1}) ${n}`).join('\n'),transport:t.needGA?'Request transport from GA':cars.length?'Pickup truck of Laboratory department':'',plate:cars.join(', ')})}
  const tb={};
  if(form==='sr'&&job)tb.items=(job.items||[]).map(x=>({tag:x.tag||'',product:x.product||'',type:x.type||'',size:x.size||'',cls:x.cls||''}));
  const f=CS_FORMS[form];f.secs.forEach(s=>{[s.table,s.table2].filter(Boolean).forEach(T=>{if(!tb[T.k])tb[T.k]=(T.seed||[]).map(r=>Object.assign({},r))})});
  return {h,tb};
}
/* quiet (v4.75.0, Lab "สร้าง QC ทั้งใบ"): no dialog / toast, returns the new id (null when one exists), errors thrown; no = a number given by the caller (a batch numbers itself) */
async function csCreate(form,{jobId,itemId,taskId,quiet,no}={}){
  if(!canWork())return null;const task=taskId?findTask(taskId):null;const job=jbById(jobId||(task&&task.jobId)||'');/* a plan made from a booking brings its meters */const item=job&&itemId?(job.items||[]).find(x=>x.id===itemId):null;
  /* one sheet per meter of a booking (Remove-Reinstall: per meter and plan) · Service Report / Remove-Reinstall one per plan · a meter typed by hand
     (QC LAB / Data Flow Meter without a booking meter) may be added again and again: one sheet per meter on the plan */
  const dup=S.checks.find(c=>c.form===form&&(itemId?c.itemId===itemId&&(form!=='rr'||c.taskId===(taskId||'')):(form==='sr'||form==='rr')&&c.taskId===taskId)&&c.state!=='rejected');
  if(dup){if(quiet)return null;openCs(dup.id);return null}
  const p=csPrefill(form,job,item,task);const now=new Date().toISOString();const id=newId('cs');
  const data={form,no:no||nextCsNo(form),jobId:jobId||(task&&task.jobId)||'',itemId:itemId||'',taskId:taskId||'',planNo:(job&&job.planNo)||(task&&task.planNo)||'',
    title:item?jbItemText(item):task?`${fmtDay(task.date)} · ${typeLabel(task)}`:'',h:p.h,v:{},tb:p.tb,steps:{},sig:{},state:'draft',createdAt:now,createdBy:S.me||null,updatedAt:now,updatedBy:S.me||null};
  if(quiet){await Store.set('checks',id,data);return id}
  try{await Store.set('checks',id,data);toast(`สร้าง ${data.no} · ${CS_FORMS[form].name} แล้ว`);openCs(id,data)}catch(err){toast(errText(err));noteWriteError(err)}
  return id;
}

/* ---------- the sheet (dialog #csDlg) ---------- */
let csEdit=null;
function openCs(id,fresh){
  const c=csById(id)||(fresh?Object.assign({id},fresh):null);if(!c)return;
  csEdit=JSON.parse(JSON.stringify(c));csEdit.id=id;
  csDraw();const d=$('#csDlg');if(!d.open)d.showModal();
  qrReady();/* the QR on the print head (js/features/qr.js) is ready before พิมพ์ / PDF is pressed */
}
function csDraw(){
  const c=csEdit;const F=CS_FORMS[c.form];const ed=canEditCs(c);const dis=ed?'':' disabled';const st=csSt(c);const na=csNoAppr(c);
  const [n,tot]=csProgress(c);const job=c.jobId?jbById(c.jobId):null;
  $('#csTitle').textContent=`${c.no} · ${F.name}`;
  $('#csSub').textContent=`${F.code} · ${c.planNo||'—'}${csJobNo(c)?' · JOB No. '+csJobNo(c):''}${c.title?' · '+c.title:''}${job?' · '+job.customer:''}`;
  const hf=([k,l,t,o])=>{const val=c.h[k]==null?'':c.h[k];const nm=`data-cs="h|${k}"`;
    const inner=t==='date'?`<input type="date" ${nm} value="${esc(val)}"${dis}>`:t==='time'?`<input type="time" ${nm} value="${esc(val)}"${dis}>`:t==='area'?`<textarea rows="3" ${nm}${dis}>${esc(val)}</textarea>`
      :t==='yn'?`<div class="jb-rad">${[['yes','Yes'],['no','No']].map(([v,x])=>`<label><input type="radio" name="csh-${k}" ${nm} value="${v}"${val===v?' checked':''}${dis}><span>${x}</span></label>`).join('')}</div>`
      :t==='radio'?`<div class="jb-rad">${o.map(x=>`<label><input type="radio" name="csh-${k}" ${nm} value="${esc(x)}"${val===x?' checked':''}${dis}><span>${esc(x)}</span></label>`).join('')}</div>`
      :t==='checks'?`<div class="jb-chk">${o.map(x=>`<label><input type="checkbox" data-cs="hc|${k}" value="${esc(x)}"${(val||[]).includes(x)?' checked':''}${dis}><span>${esc(x)}</span></label>`).join('')}</div>`
      :`<input ${nm} value="${esc(val)}" maxlength="200"${dis}>`;
    return `<div class="field${t==='area'||t==='checks'||t==='radio'?' wide':''}"><label>${esc(l)}</label>${inner}</div>`};
  $('#csBody').innerHTML=`<div class="cs-top"><span class="ncr-st" style="--c:${st.c}">${esc(st.th)}</span>${flowChip(csFlow(c))}<span class="cs-prog"><b>${n}/${tot}</b> หัวข้อยืนยันแล้ว</span>
      <span class="cs-meta">สร้าง ${esc(jbWhen(c.createdAt))} · ${csWho(c.createdBy)}${na?(c.state==='approved'&&c.approvedAt?` · เสร็จ ${esc(jbWhen(c.approvedAt))} · ${csWho(c.approvedBy)}`:''):`${c.submittedAt?` · ส่งตรวจ ${esc(jbWhen(c.submittedAt))} · ${csWho(c.submittedBy)}`:''}${c.approvedAt?` · อนุมัติ ${esc(jbWhen(c.approvedAt))} · ${csWho(c.approvedBy)}`:''}`}</span></div>
    ${c.state==='rejected'?`<div class="reason-box cancelled"><b>ตีกลับเมื่อ ${esc(jbWhen(c.rejectedAt))} โดย ${csWho(c.rejectedBy)} · ${na?'แก้แล้วกดยืนยันเสร็จอีกครั้ง':'แก้แล้วส่งตรวจใหม่'}</b><span>${esc(c.rejectReason||'')}</span></div>`:''}
    ${typeof airHtml==='function'?airHtml(c,ed):''}
    <fieldset class="jb-sec"><legend>ข้อมูล · ${esc(F.sub)}</legend><div class="ncr-grid jb-grid">${F.head.map(hf).join('')}</div></fieldset>
    ${F.secs.map(s=>csSecHtml(c,s,ed)).join('')}
    ${csApproveHtml(c)}
    ${isoHistoryHtml(c)}<p class="form-err" id="csErr" hidden></p>`;
  $('#csSave').hidden=!ed;$('#csSubmit').hidden=!ed;$('#csSubmit').textContent='ยืนยันเสร็จ';$('#csDel').hidden=!(can('del')||(c.state==='draft'&&c.createdBy&&String(c.createdBy).toLowerCase()===csMe()));
  csPads();
}
function csSecHtml(c,s,ed){
  const dis=ed?'':' disabled';const step=(c.steps||{})[s.id];const done=!!(step&&step.at);const lock=done||!ed;const ld=lock?' disabled':'';
  const items=(s.items||[]).map((raw,i)=>{const it=csItemDef(raw);const k=csItemKey(s,i);const v=c.v[k];
    const extra=it.t==='o'?`<span class="cs-o">${it.o.map(x=>`<label><input type="radio" name="csv-${k}" data-cs="vo|${k}" value="${esc(x)}"${v===x?' checked':''}${ld}>${esc(x)}</label>`).join('')}</span>`
      :it.t==='val'?`<input class="cs-val" data-cs="v|${k}|val" value="${esc(v&&v.val||'')}" placeholder="ค่า"${ld}>`:'';
    const box=it.t==='o'?'':`<input type="checkbox" data-cs="vc|${k}"${(v===true||(v&&v.on))?' checked':''}${ld}>`;
    return `<li class="cs-it">${box?`<label class="cs-chk">${box}<span>${esc(it.l)}</span></label>`:`<span class="cs-l">${esc(it.l)}</span>`}${extra}</li>`}).join('');
  const table=T=>!T?'':`<div class="cs-tbw">${T.title?`<b class="cs-tbt">${esc(T.title)}</b>`:''}<div class="scroll-x plain"><table class="mini cs-tb"><thead><tr><th>#</th>${T.cols.map(([,l])=>`<th>${esc(l)}</th>`).join('')}${!lock?'<th></th>':''}</tr></thead><tbody>
      ${csRows(c,T).map((r,ri)=>`<tr><td class="num">${ri+1}</td>${T.cols.map(([ck,,w,o])=>`<td>${w==='chk'?`<input type="checkbox" data-cs="tbc|${T.k}|${ri}|${ck}"${r[ck]?' checked':''}${ld}>`:w==='sel'?`<select data-cs="tb|${T.k}|${ri}|${ck}"${ld}>${o.map(x=>`<option${x===(r[ck]||'')?' selected':''}>${esc(x)}</option>`).join('')}</select>`:`<input data-cs="tb|${T.k}|${ri}|${ck}" value="${esc(r[ck]||'')}"${ck==='d'&&T.quick?' list="cs-dl-'+T.k+'"':''}${ld}>`}</td>`).join('')}${!lock?`<td><button type="button" class="ph-x2" data-cs-rowdel="${T.k}|${ri}" aria-label="ลบแถว">×</button></td>`:''}</tr>`).join('')}</tbody></table></div>
      ${!lock?`<button type="button" class="btn sm" data-cs-rowadd="${T.k}">+ เพิ่มแถว</button>`:''}${T.quick?`<datalist id="cs-dl-${T.k}">${T.quick.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`:''}</div>`;
  const fields=(s.fields||[]).map(([k,l,t])=>{const val=c.h[k]==null?'':c.h[k];
    return `<div class="field${t==='area'?' wide':''}"><label>${esc(l)}</label>${t==='area'?`<textarea rows="3" data-cs="h|${k}"${ld}>${esc(val)}</textarea>`:t==='yn'?`<div class="jb-rad">${[['yes','ใช่'],['no','ไม่ใช่']].map(([v,x])=>`<label><input type="radio" name="csh-${k}" data-cs="h|${k}" value="${v}"${val===v?' checked':''}${ld}><span>${x}</span></label>`).join('')}</div>`:`<input data-cs="h|${k}" value="${esc(val)}"${ld}>`}</div>`}).join('');
  const sign=(s.sign||[]).map(([k,l,gov])=>{const g=(c.sig||{})[k];
    return `<div class="cs-sig"><b>${esc(l)}${(s.need||[]).includes(k)?' <b class="req">*</b>':''}</b>${gov?`<div class="jb-chk">${(Array.isArray(gov)?gov:CS_SIGN_GOV).map(([v,x])=>`<label><input type="radio" name="csg-${k}" data-cs="sk|${k}" value="${v}"${g&&g.kind===v?' checked':''}${ed&&!(g&&g.img)?'':' disabled'}>${x}</label>`).join('')}</div>`:''}
      ${g&&g.img?`<img src="${g.img}" alt="ลายเซ็น ${esc(g.name||'')}"><span>${esc(g.name||'')} · ${esc(jbWhen(g.at))}</span>${ed?`<button type="button" class="lnk" data-cs-sigclr="${k}">เซ็นใหม่</button>`:''}`
        :ed?`<canvas class="cs-pad" data-cs-pad="${k}" width="520" height="170" aria-label="ช่องเซ็นชื่อ ${esc(l)}"></canvas><div class="cs-sigrow"><input data-cs-signame="${k}" placeholder="ชื่อ-นามสกุล ผู้เซ็น" maxlength="80"><button type="button" class="lnk" data-cs-padclr="${k}">ล้าง</button><button type="button" class="btn sm primary" data-cs-sigsave="${k}">บันทึกลายเซ็น</button></div>`:'<span class="hint">ยังไม่ได้เซ็น</span>'}</div>`}).join('');
  const conf=s.qc||s.ok?(done?`<div class="cs-done ${step.res==='fail'?'bad':''}"><b>${step.res==='pass'?'✓ QC Pass':step.res==='fail'?'✗ QC Fail':'✓ ยืนยันแล้ว'}</b><span>${csWho(step.by)} · ${esc(jbWhen(step.at))}</span>${step.note?`<span>📝 ${esc(step.note)}</span>`:''}${ed?`<button type="button" class="lnk" data-cs-undo="${s.id}">ยกเลิกการยืนยัน</button>`:''}</div>`
      :ed?`<div class="cs-conf"><input data-cs-note="${s.id}" placeholder="${s.qc?'เอกสารอ้างอิง / Remark (ไม่บังคับ)':'หมายเหตุ (ไม่บังคับ)'}" maxlength="200">${s.qc?`<button type="button" class="btn sm cs-pass" data-cs-step="${s.id}|pass">✓ QC Pass</button><button type="button" class="btn sm danger" data-cs-step="${s.id}|fail">✗ Fail</button>`:`<button type="button" class="btn sm primary" data-cs-step="${s.id}|ok">ยืนยันหัวข้อนี้</button>`}</div>`:'<span class="hint">ยังไม่ยืนยัน</span>'):'';
  return `<fieldset class="jb-sec cs-sec${done?' done':''}${s.opt?' opt':''}"><legend>${esc(s.t)}${s.opt?' <small>(ถ้ามี)</small>':''}${s.note?` <small>· ${esc(s.note)}</small>`:''}</legend>
    ${items?`<ul class="cs-items">${items}</ul>`:''}${table(s.table)}${table(s.table2)}${fields?`<div class="ncr-grid jb-grid">${fields}</div>`:''}${sign?`<div class="cs-sigs">${sign}</div>`:''}${conf}</fieldset>`;
}
const csRows=(c,T)=>{const r=(c.tb&&c.tb[T.k])||[];return r.length>=(T.min||0)?r:r.concat(Array.from({length:(T.min||0)-r.length},()=>({})))};
function csApproveHtml(c){
  if(csNoAppr(c))return c.state==='approved'?`<fieldset class="jb-sec cs-appr ok"><legend>เสร็จแล้ว</legend><p>ยืนยันโดย <b>${csWho(c.approvedBy)}</b> · ${esc(jbWhen(c.approvedAt))}</p>
    ${csCanReopen(c)?'<div class="cs-conf"><button type="button" class="btn sm" data-cs-reopen>เปิดแก้ไข</button></div>':''}</fieldset>`:'';
  const appr=csApprovers(c.form);
  const who=appr.length?appr.map(x=>x.split('@')[0]).join(', '):'ผู้ดูแลระบบ / ผู้วางแผน';
  if(c.state==='submitted')return `<fieldset class="jb-sec cs-appr"><legend>อนุมัติ Check Sheet</legend><p class="hint">ผู้อนุมัติ: ${esc(who)} · ผู้ส่งตรวจอนุมัติใบของตัวเองไม่ได้</p>
    ${canApprove(c)?`<div class="cs-conf"><input id="cs-apNote" placeholder="ความเห็น / เหตุผล (ตีกลับต้องใส่)" maxlength="300"><button type="button" class="btn primary" data-cs-approve>อนุมัติ</button><button type="button" class="btn danger" data-cs-reject>ตีกลับแก้ไข</button></div>`:'<p class="hint">รอผู้อนุมัติ</p>'}</fieldset>`;
  if(c.state==='approved')return `<fieldset class="jb-sec cs-appr ok"><legend>อนุมัติแล้ว</legend><p><b>${csWho(c.approvedBy)}</b> · ${esc(jbWhen(c.approvedAt))}${c.approveNote?` · ${esc(c.approveNote)}`:''}</p>
    ${canApprove(c)?`<div class="cs-conf"><input id="cs-apNote" placeholder="เหตุผลที่เปิดแก้ไขใหม่" maxlength="300"><button type="button" class="btn sm" data-cs-reopen>ยกเลิกอนุมัติ (เปิดแก้ไข)</button></div>`:''}</fieldset>`;
  return '';
}
function csErr(m){const e=$('#csErr');if(e){e.textContent=m||'';e.hidden=!m}}
/* signature pads: draw with mouse / finger / pen */
function csPads(){
  document.querySelectorAll('#csBody canvas[data-cs-pad]').forEach(cv=>{if(cv.dataset.on)return;cv.dataset.on='1';const x=cv.getContext('2d');x.lineWidth=2.4;x.lineCap='round';x.lineJoin='round';x.strokeStyle='#0b1b33';let down=false,last=null;
    const pt=e=>{const r=cv.getBoundingClientRect();return [(e.clientX-r.left)*cv.width/r.width,(e.clientY-r.top)*cv.height/r.height]};
    cv.addEventListener('pointerdown',e=>{down=true;last=pt(e);cv.setPointerCapture(e.pointerId);cv.dataset.ink='1'});
    cv.addEventListener('pointermove',e=>{if(!down)return;const p=pt(e);x.beginPath();x.moveTo(last[0],last[1]);x.lineTo(p[0],p[1]);x.stroke();last=p});
    ['pointerup','pointercancel','pointerleave'].forEach(n=>cv.addEventListener(n,()=>{down=false}))});
}
/* ---------- saving ---------- */
async function csSave(patch,msg){
  const c=csEdit;if(!c)return false;const now=new Date().toISOString();
  const data=Object.assign({},c,patch||{},{updatedAt:now,updatedBy:S.me||null});delete data.id;delete data.dirty;
  try{await Store.set('checks',c.id,data);csEdit=Object.assign({id:c.id},JSON.parse(JSON.stringify(data)));if(msg)toast(msg);csDraw();return true}
  catch(err){csErr(errText(err));noteWriteError(err);return false}
}
async function csStep(sid,res){
  const c=csEdit;const s=CS_FORMS[c.form].secs.find(x=>x.id===sid);if(!s||!canEditCs(c))return;
  if(s.other){const o=(c.steps||{})[s.other];if(o&&o.by&&S.me&&String(o.by).toLowerCase()===csMe()){csErr(`"${s.t}" ต้องเป็นคนละคนกับผู้ยืนยัน "${CS_FORMS[c.form].secs.find(x=>x.id===s.other).t}"`);return}}
  if(s.items&&s.items.length&&res!=='fail'){const miss=s.items.map((raw,i)=>[csItemDef(raw),csItemKey(s,i)]).filter(([it,k])=>{const v=c.v[k];return it.t==='o'?!v:it.t==='val'?false:!(v===true||(v&&v.on))});
    if(miss.length&&!await askConfirm('ยังติ๊กไม่ครบ',`ยังไม่ได้ติ๊ก ${miss.length} รายการในหัวข้อนี้\n${miss.slice(0,4).map(m=>'· '+m[0].l).join('\n')}${miss.length>4?'\n…':''}\nยืนยันหัวข้อนี้ต่อหรือไม่?`,'ยืนยันต่อ'))return}
  const note=String(($(`[data-cs-note="${sid}"]`)||{}).value||'').trim();
  c.steps=Object.assign({},c.steps,{[sid]:{res,by:S.me||null,at:new Date().toISOString(),note}});
  csSave(null,`${s.t}: ${res==='pass'?'QC Pass':res==='fail'?'QC Fail':'ยืนยันแล้ว'}`);
}
async function csSubmit(){
  const c=csEdit;if(!c||!canEditCs(c))return;const F=CS_FORMS[c.form];
  const miss=csReqSecs(c.form).filter(s=>s.sign?!csSignOk(c,s):!csSecDone(c,s));
  if(miss.length){csErr(`ยังไม่ครบ: ${miss.map(s=>s.sign?s.t+' (ลายเซ็น)':s.t).join(' · ')}`);return}
  const fail=F.secs.filter(s=>(c.steps||{})[s.id]&&c.steps[s.id].res==='fail');
  if(fail.length&&!await askConfirm('มีหัวข้อ QC Fail',`มีหัวข้อที่ QC Fail: ${fail.map(s=>s.t).join(' · ')}\nยืนยันเสร็จต่อหรือไม่?`,'ยืนยันเสร็จ'))return;
  const now=new Date().toISOString();
  if(csNoAppr(c))return csSave({state:'approved',submittedAt:now,submittedBy:S.me||null,approvedAt:now,approvedBy:S.me||null,approveNote:'',rejectReason:'',rejectedAt:'',rejectedBy:''},`${c.no} เสร็จแล้ว`);
  await csSave({state:'submitted',submittedAt:now,submittedBy:S.me||null,rejectReason:'',rejectedAt:'',rejectedBy:''},`ส่ง ${c.no} ให้ผู้อนุมัติแล้ว`);
}
async function csDecide(kind){
  const c=csEdit;if(!c)return;
  if(csNoAppr(c)){if(kind!=='reopen'||!csCanReopen(c))return;
    if(!await askConfirm('เปิดแก้ไข',`เปิด ${c.no} กลับมาแก้ไข?\nแก้เสร็จแล้วกด ยืนยันเสร็จ อีกครั้ง`,'เปิดแก้ไข'))return;
    return csSave({state:'draft',submittedAt:'',submittedBy:'',approvedAt:'',approvedBy:'',approveNote:''},`เปิดแก้ไข ${c.no} แล้ว`)}
  if(!canApprove(c))return;const note=String(($('#cs-apNote')||{}).value||'').trim();const now=new Date().toISOString();
  if(kind==='approve')return csSave({state:'approved',approvedAt:now,approvedBy:S.me||null,approveNote:note},`อนุมัติ ${c.no} แล้ว`);
  if(!note){csErr(kind==='reject'?'ใส่เหตุผลที่ตีกลับ':'ใส่เหตุผลที่เปิดแก้ไข');$('#cs-apNote').focus();return}
  return csSave({state:'rejected',rejectedAt:now,rejectedBy:S.me||null,rejectReason:note,approvedAt:'',approvedBy:'',approveNote:''},kind==='reject'?`ตีกลับ ${c.no} แล้ว`:`เปิดแก้ไข ${c.no} แล้ว`);
}
async function csDelete(btn){
  const c=csEdit;if(!c)return;if(!arm(btn,'cs:'+c.id,'ลบ Check Sheet','กดอีกครั้งเพื่อลบ'))return;
  try{await Store.del('checks',c.id);$('#csDlg').close();toast(`ลบ ${c.no} แล้ว`)}catch(err){csErr(errText(err));noteWriteError(err)}
}

/* ---------- lists in the booking and the plan ---------- */
const csChip=c=>{const st=csSt(c);const [n,t]=csProgress(c);return `<button type="button" class="cs-chip" data-cs-open="${esc(c.id)}" style="--c:${st.c}" title="${esc(c.no)} · ${esc(st.th)} · ${n}/${t} หัวข้อ"><b>${esc(CS_FORMS[c.form].pre)}</b>${esc(st.th)}${c.state==='draft'||c.state==='rejected'?` ${n}/${t}`:''}</button>`};
const csNew=(form,attrs,label)=>canWork()?`<button type="button" class="cs-add" data-cs-new="${form}" ${attrs} title="สร้าง ${esc(CS_FORMS[form].name)} (${CS_FORMS[form].code})">+ ${label||CS_FORMS[form].pre}</button>`:'';
function csJobHtml(j){
  if(!j||j.state!=='accepted'||!(j.items||[]).length)return '';
  const rows=(j.items||[]).map((it,i)=>{const of=f=>S.checks.filter(c=>c.form===f&&c.itemId===it.id);
    return `<tr><td class="num">${i+1}</td><td><b class="mono">${esc(it.tag||'—')}</b><span class="sub">${esc([it.type,it.size?it.size+'"':''].filter(Boolean).join(' · '))}</span></td>
      ${['qc','data','rr'].map(f=>`<td>${of(f).map(csChip).join('')}${of(f).some(c=>c.state!=='rejected')&&f!=='rr'?'':csNew(f,`data-cs-job="${esc(j.id)}" data-cs-item="${esc(it.id)}"`)}</td>`).join('')}</tr>`}).join('');
  return `<fieldset class="jb-sec"><legend>Check Sheet ของแต่ละเครื่อง</legend><div class="scroll-x plain"><table class="mini cs-list"><thead><tr><th>#</th><th>TAG</th><th>QC LAB <small>F-161</small></th><th>Data Flow Meter <small>F-122</small></th><th>Remove-Reinstall <small>F-162</small></th></tr></thead><tbody>${rows}</tbody></table></div>
    <small class="hint">แต่ละใบ: ทำทีละหัวข้อ (ยืนยัน / QC Pass-Fail ลงชื่อและเวลาให้เอง) → ยืนยันเสร็จ · Service Report ทำที่แผนรายวัน</small></fieldset>`;
}
function csPlanHtml(t){
  if(!t||isLeave(t))return '';const job=t.jobId?jbById(t.jobId):null;
  const sr=S.checks.filter(c=>c.form==='sr'&&c.taskId===t.id);const rr=S.checks.filter(c=>c.form==='rr'&&c.taskId===t.id);
  const items=job?(job.items||[]):[];
  /* Data Flow Meter FLS-F-122 (user, 18 Nov 2026: "เพิ่ม data flow meter check sheet"): per meter of the booking, or meters typed by hand on the plan */
  const df=S.checks.filter(c=>c.form==='data'&&(c.taskId===t.id||(c.itemId&&items.some(it=>it.id===c.itemId))));
  const dfChip=c=>`${csChip(c)}${c.h&&c.h.tag?`<small class="cs-tag mono">${esc(c.h.tag)}</small>`:''}`;
  return `<div class="cs-plan"><b>Check Sheet ของงานนี้</b>
    <div class="cs-pl-row"><span>Service Report</span>${sr.map(csChip).join('')}${sr.some(c=>c.state!=='rejected')?'':csNew('sr',`data-cs-task="${esc(t.id)}"`,'สร้าง Service Report')}</div>
    ${items.map(it=>{const mine=rr.filter(c=>c.itemId===it.id);return `<div class="cs-pl-row"><span>Remove-Reinstall · <b class="mono">${esc(it.tag||'—')}</b></span>${mine.map(csChip).join('')}${mine.some(c=>c.state!=='rejected')?'':csNew('rr',`data-cs-task="${esc(t.id)}" data-cs-job="${esc(job.id)}" data-cs-item="${esc(it.id)}"`,'สร้าง')}</div>`}).join('')}
    ${!items.length?`<div class="cs-pl-row"><span>Remove-Reinstall</span>${rr.map(csChip).join('')}${csNew('rr',`data-cs-task="${esc(t.id)}"`,'สร้าง')}</div>`:''}
    ${items.map(it=>{const mine=df.filter(c=>c.itemId===it.id);return `<div class="cs-pl-row"><span>Data Flow Meter · <b class="mono">${esc(it.tag||'—')}</b></span>${mine.map(csChip).join('')}${mine.some(c=>c.state!=='rejected')?'':csNew('data',`data-cs-task="${esc(t.id)}" data-cs-job="${esc(job.id)}" data-cs-item="${esc(it.id)}"`,'สร้าง')}</div>`}).join('')}
    <div class="cs-pl-row"><span>Data Flow Meter${items.length?' · เครื่องอื่น':''}</span>${df.filter(c=>!c.itemId||!items.some(it=>it.id===c.itemId)).map(dfChip).join('')}${csNew('data',`data-cs-task="${esc(t.id)}"${job?` data-cs-job="${esc(job.id)}"`:''}`,'เพิ่มเครื่อง')}</div></div>`;
}
/* an approved Service Report / Remove-Reinstall sheet of the plan counts as its after-job document (js/dialog/report.js) */
function csApprovedFor(t,kind){
  if(!t)return null;const f=kind==='sr'?'sr':kind==='qc'?'rr':'';if(!f)return null;
  return S.checks.find(c=>c.form===f&&c.taskId===t.id&&c.state==='approved')||null;
}

/* ---------- page ---------- */
const CS_TABS=[['draft','กำลังทำ'],['rejected','ตีกลับ (เดิม)'],['approved','เสร็จแล้ว'],['all','ทั้งหมด']];/* no approval tabs (v4.77.0); ตีกลับ shows only while an older one exists */
const csTabOk=(c,tab)=>tab==='all'||(tab==='mine'?c.state==='submitted'&&canApprove(c):tab==='todo'?c.state==='submitted':c.state===tab);
function csFiltered(skipForm){
  const q=norm(S.csF.q);const tab=S.csF.tab;
  return S.checks.filter(c=>csTabOk(c,tab)&&(skipForm||!S.csF.form||c.form===S.csF.form)
    &&(!q||norm([c.no,c.planNo,csJobNo(c),c.title,c.h&&c.h.customer,c.h&&c.h.tag,CS_FORMS[c.form].name].join(' ')).includes(q)))
    .sort((a,b)=>String(b.submittedAt||b.updatedAt||'').localeCompare(String(a.submittedAt||a.updatedAt||'')));
}
/* ---------- page (v4.74.0 redesign, page 3 of 4, user 1 Dec 2026: "ปรับ design หน้า check sheet และ lab ใหม่หมดจด"; the language of the
   new ใบรับคำร้อง): counters = the state tabs (+ รอฉันอนุมัติ) · form chips · search / QR / การ์ด | ตาราง / + ใบใหม่ · cards by default ---------- */
const CS_VIEWS=['card','list'];
function csView(){if(CS_VIEWS.includes(S.csF.view))return S.csF.view;let v='';try{v=localStorage.getItem('bu1wp.csView')||''}catch(e){}return CS_VIEWS.includes(v)?v:'card'}
const CS_FORM_C={qc:'#0b8fd6',data:'#0f9d8a',rr:'#c2410c',sr:'#7c4dce'};
function csCardHtml(c){
  const st=csSt(c);const [n,t]=csProgress(c);const F=CS_FORMS[c.form]||{};const mine=c.state==='submitted'&&canApprove(c);const jn=csJobNo(c);
  return `<article class="jbl-card csr-card${mine?' mine':''}" data-cs-open="${esc(c.id)}" tabindex="0" role="button" aria-label="${esc(`${c.no} ${F.name||''} ${st.th}`)}" style="--c:${st.c};--fc:${CS_FORM_C[c.form]||'var(--accent)'}">
    <header><b class="mono csr-no">${esc(c.no)}</b><span class="ncr-st" style="--c:${st.c}">${esc(st.th)}</span>${mine?'<span class="csr-mine">รอคุณอนุมัติ</span>':''}<span class="grow"></span>${flowChip(csFlow(c))}</header>
    <div class="csr-form"><i>${esc(F.pre||'')}</i><span>${esc(F.name||c.form)}<small>${esc(F.code||'')}</small></span></div>
    <div class="jbl-cust"><b>${esc((c.h&&c.h.customer)||'—')}</b>${c.title?`<span>${esc(c.title)}</span>`:''}</div>
    <dl class="jbl-info"><div><dt>PN</dt><dd class="mono">${esc(c.planNo||'—')}</dd></div><div><dt>JOB No. / Tag</dt><dd class="mono">${esc(jn||(c.h&&c.h.tag)||'—')}</dd></div><div><dt>ผู้ทำ</dt><dd>${csWho(c.createdBy)}<small>${esc(c.createdAt?fmtShort(new Date(c.createdAt)):'')}</small></dd></div></dl>
    <div class="csr-prog"><div class="cs-bar"><i style="width:${t?Math.round(n/t*100):0}%"></i></div><span>${n}/${t} หัวข้อ</span></div></article>`;
}
function fillChecks(){
  const box=$('#csRows');if(!box)return;const list=csFiltered();
  const empty=`<div class="jbl-empty"><b>${S.checks.length?'ไม่พบ Check Sheet ที่ตรงกับตัวกรอง':'ยังไม่มี Check Sheet'}</b><span>${S.checks.length?'ลองเปลี่ยนตัวเลขสถานะ ฟอร์ม หรือคำค้น':'สร้างได้จากใบรับคำร้อง (ต่อเครื่อง) หน้าดูแผน (Service Report) หรือปุ่ม "+ Check Sheet ใบใหม่"'}</span></div>`;
  if(csView()==='card'){box.className='jbl-grid csr-grid';box.innerHTML=list.map(csCardHtml).join('')||empty}
  else{box.className='csr-listbox';box.innerHTML=list.length?`<section class="mp-card"><div class="scroll-x plain"><table class="mini ftab cs-tab"><thead><tr><th>เลขที่</th><th>PN</th><th>ลูกค้า / เครื่อง</th><th>ผู้ทำ</th><th>ความคืบหน้า</th><th>สถานะ</th></tr></thead><tbody>${list.map(c=>{const st=csSt(c);const [n,t]=csProgress(c);
    return `<tr data-cs-open="${esc(c.id)}"><td data-l="เลขที่"><b class="mono">${esc(c.no)}</b><span class="sub">${esc(CS_FORMS[c.form].name)}</span></td><td class="mono" data-l="PN">${esc(c.planNo||'—')}</td>
      <td data-l="ลูกค้า">${esc((c.h&&c.h.customer)||'—')}<span class="sub">${esc(c.title||'')}</span></td><td data-l="ผู้ทำ">${csWho(c.createdBy)}<span class="sub">${esc(jbWhen(c.createdAt))}</span></td>
      <td data-l="ความคืบหน้า"><div class="cs-bar"><i style="width:${t?Math.round(n/t*100):0}%"></i></div><span class="sub">${n}/${t} หัวข้อ</span></td>
      <td data-l="สถานะ"><span class="ncr-st" style="--c:${st.c}">${esc(st.th)}</span>${flowChip(csFlow(c))}</td></tr>`}).join('')}</tbody></table></div></section>`:empty}
  const n=$('#csCount');if(n)n.textContent=`${list.length} ใบ`;
  const fc=$('#csForms');if(fc)fc.innerHTML=csFormChips();
}
/* the form chips, counted inside the open state tab and search */
function csFormChips(){const base=csFiltered(true);
  return `<button type="button" class="csr-fc" data-cs-formf="" aria-pressed="${!S.csF.form}">ทุกฟอร์ม <b>${base.length}</b></button>`+Object.entries(CS_FORMS).map(([k,f])=>`<button type="button" class="csr-fc" data-cs-formf="${k}" aria-pressed="${S.csF.form===k}" style="--fc:${CS_FORM_C[k]||'var(--accent)'}" title="${esc(f.name)} (${esc(f.code)})"><i></i>${esc(f.name)} <b>${base.filter(c=>c.form===k).length}</b></button>`).join('')}
function renderChecks(){
  if(notReady()||(S.mode==='live'&&!S.checksReady))return loading();
  const n=id=>S.checks.filter(c=>csTabOk(c,id)).length;const mine=0;const view=csView();
  if(!CS_TABS.some(([id])=>id===S.csF.tab))S.csF.tab='draft';/* an older tab (รออนุมัติ) */
  const tabs=CS_TABS.filter(([id])=>id!=='rejected'||n(id)||S.csF.tab==='rejected');
  return `<div class="csr">
    <section class="jbl-bar">
      <div class="jbl-stats" role="tablist" aria-label="สถานะ Check Sheet">${tabs.map(([id,l])=>`<button type="button" role="tab" class="jbl-st csr-st s-${id}${(id==='mine'&&mine)||(id==='rejected'&&n(id))?' alert':''}" data-cs-tab="${id}" aria-selected="${S.csF.tab===id}"><b>${n(id)}</b><span>${l}</span></button>`).join('')}</div>
      <div class="csr-forms" id="csForms" role="group" aria-label="ชนิดฟอร์ม">${csFormChips()}</div>
      <div class="jbl-tools">
        <label class="jbl-q"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg><input type="search" id="cs-q" placeholder="ค้นหาเลขที่ · PN · JOB No. · ลูกค้า · Tag" value="${esc(S.csF.q)}" autocomplete="off" aria-label="ค้นหา Check Sheet"></label>
        <button type="button" class="btn" data-qr-scan title="สแกน QR code บนหัวกระดาษ เพื่อเปิดใบนั้น"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16"/></svg> สแกน QR</button>
        <div class="jbl-view" role="group" aria-label="มุมมอง"><button type="button" data-cs-view="card" aria-pressed="${view==='card'}">การ์ด</button><button type="button" data-cs-view="list" aria-pressed="${view==='list'}">ตาราง</button></div>
        <span class="grow"></span>${canWork()?'<button type="button" class="btn primary" data-cs-newask>+ Check Sheet ใบใหม่</button>':''}</div>
    </section>
    <div class="jbl-meta"><b id="csCount"></b><span>ทำทีละหัวข้อ → ยืนยันเสร็จ · กดการ์ดเพื่อเปิด</span></div>
    <div id="csRows" class="jbl-grid csr-grid"></div></div>`;
}
document.addEventListener('click',e=>{
  const v=e.target.closest('[data-cs-view]');if(v){S.csF.view=v.dataset.csView;try{localStorage.setItem('bu1wp.csView',S.csF.view)}catch(err){}fillChecks();document.querySelectorAll('[data-cs-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.csView===S.csF.view)));return}
  const f=e.target.closest('[data-cs-formf]');if(f){S.csF.form=f.dataset.csFormf;fillChecks()}
});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.classList&&e.target.classList.contains('csr-card')){e.preventDefault();e.target.click()}});
function csBadge(){
  const n=S.checks.filter(c=>c.state==='submitted'&&canApprove(c)).length;['#csBadge','#csBadgeM'].forEach(s=>{const b=$(s);if(b){b.hidden=!n;b.textContent=n}});
}
/* ข้อมูลหลัก › Check Sheet (v4.77.0: no approvers any more — only how many working days a sheet may stay open before it is Delay;
   a stored S.cfg.csApprovers is left untouched and unused) */
function csApproverSection(){
  const dis=can('master')?'':' disabled';const d=Math.max(1,Number(((S.cfg||{}).jobKpi||{}).csDays)||1);
  return {id:'csappr',title:'กำหนดเสร็จ Check Sheet',sub:'ไม่มีขั้นอนุมัติ',count:d+' วัน',
    desc:'Check Sheet ทุกฟอร์มไม่ต้องอนุมัติ: ทำครบทุกหัวข้อแล้วกด ยืนยันเสร็จ จบในตัว · ใบที่ยังไม่เสร็จหลังวันงาน (วันที่แผน / วันรับเครื่อง / วันที่สร้าง) เกินจำนวนวันทำงานนี้ขึ้น Delay',
    body:`<div class="cs-aset"><label><b>ต้องเสร็จภายใน (วันทำงาน)</b> <small>เกินแล้วขึ้น Delay</small><input type="number" min="1" max="30" class="w-num" data-csdays value="${d}"${dis}></label></div>`};
}

/* ---------- + Check Sheet ใบใหม่ on the page (user, 18 Nov 2026): pick the form, the plan (PN), then the booking's meter or a meter typed by hand ---------- */
const CSN={q:'',plan:'',wait:null};
function csnPlans(){
  const m=new Map();(typeof NTF!=='undefined'&&NTF.range||[]).concat([...known.values()],ALL.data||[],S.tasks).forEach(t=>{if(t&&!isLeave(t)&&t.status!=='cancelled')m.set(t.id,t)});
  const q=mdKey(CSN.q);const today=ymd(new Date());
  return [...m.values()].filter(t=>!q||mdKey([t.planNo,t.customer,t.location,typeLabel(t),fmtDay(t.date),t.date].join(' ')).includes(q))
    .sort((a,b)=>Math.abs(parseD(a.date)-parseD(today))-Math.abs(parseD(b.date)-parseD(today))||String(b.date).localeCompare(String(a.date))).slice(0,60);
}
function csnDraw(){
  const d=$('#csNewDlg');if(!d)return;const form=($('#csn-form')||{}).value||'data';const l=csnPlans();
  if(!l.some(t=>t.id===CSN.plan))CSN.plan=l[0]?l[0].id:'';
  $('#csn-plan').innerHTML=l.map(t=>`<option value="${esc(t.id)}"${t.id===CSN.plan?' selected':''}>${esc([t.planNo||'ไม่มี PN',fmtDay(t.date),t.customer,typeLabel(t)].filter(Boolean).join(' · '))}</option>`).join('')||'<option value="">ไม่พบแผน</option>';
  const t=findTask(CSN.plan)||l.find(x=>x.id===CSN.plan);const job=t&&t.jobId?jbById(t.jobId):null;const items=job?job.items||[]:[];
  const per=CS_FORMS[form].per==='item';$('#csn-itemWrap').hidden=!per;
  $('#csn-item').innerHTML=items.map(it=>`<option value="${esc(it.id)}">${esc(jbItemText(it)||it.tag||'เครื่อง')}</option>`).join('')+'<option value="">เครื่องอื่น · กรอกข้อมูลเครื่องเอง</option>';
  $('#csn-hint').textContent=ALL.loading?'กำลังโหลดแผนทุกสัปดาห์…':`${l.length} แผน · เรียงจากวันที่ใกล้วันนี้`;
  clearTimeout(CSN.wait);if(ALL.loading)CSN.wait=setTimeout(()=>{if(d.open)csnDraw()},700);
}
function csNewAsk(){
  if(!canWork())return;let d=$('#csNewDlg');
  if(!d){d=document.createElement('dialog');d.id='csNewDlg';d.className='confirm-dlg csn-dlg';d.setAttribute('aria-labelledby','csnT');document.body.appendChild(d);
    d.innerHTML=`<div class="confirm-wrap"><h2 id="csnT">Check Sheet ใบใหม่</h2>
      <label class="csn-f">ฟอร์ม<select id="csn-form">${Object.entries(CS_FORMS).map(([k,f])=>`<option value="${k}"${k==='data'?' selected':''}>${esc(f.name)} (${f.code})</option>`).join('')}</select></label>
      <label class="csn-f">แผนงาน (PN)<input type="search" id="csn-q" placeholder="ค้นหา PN · ลูกค้า · สถานที่ · วันที่" autocomplete="off"></label>
      <select id="csn-plan" size="6" aria-label="เลือกแผนงาน"></select><small class="hint" id="csn-hint"></small>
      <label class="csn-f" id="csn-itemWrap">เครื่อง<select id="csn-item"></select></label>
      <div class="confirm-act"><button type="button" class="btn" data-csn="close">ยกเลิก</button><button type="button" class="btn primary" data-csn="ok">สร้าง</button></div></div>`;
    d.addEventListener('click',e=>{if(e.target===d){d.close();return}const b=e.target.closest('[data-csn]');if(!b)return;if(b.dataset.csn==='close'){d.close();return}
      const form=$('#csn-form').value;const t=findTask(CSN.plan)||csnPlans().find(x=>x.id===CSN.plan);if(!t){toast('เลือกแผนงานก่อน');return}
      const per=CS_FORMS[form].per==='item';known.set(t.id,t);d.close();csCreate(form,{jobId:t.jobId||'',itemId:per?$('#csn-item').value:'',taskId:t.id})});
    d.addEventListener('input',e=>{if(e.target.id==='csn-q'){CSN.q=e.target.value;if(CSN.q.trim().length>=2&&!ALL.data&&!ALL.loading)allTasks();csnDraw()}});
    d.addEventListener('change',e=>{if(e.target.id==='csn-plan'){CSN.plan=e.target.value;csnDraw()}else if(e.target.id==='csn-form')csnDraw()})}
  CSN.q='';$('#csn-q').value='';csnDraw();d.showModal();setTimeout(()=>$('#csn-q').focus(),30);
}

/* ---------- print (the paper form, A4) ---------- */
function csOpenPrint(html,fname){
  let w=null;try{w=window.open('','_blank')}catch(e){}
  if(w&&w.document){w.document.open();w.document.write(html);w.document.close();return}
  saveFile(fname,html,'ดาวน์โหลดแบบฟอร์มแล้ว เปิดไฟล์แล้วกด "พิมพ์ / บันทึกเป็น PDF"');
}
async function csPrint(){const c=csEdit;if(!c)return;await qrReady();csOpenPrint(csPrintHtml(c),`${c.no}_${CS_FORMS[c.form].code}.html`)}
/* the PDF file (js/features/pdf-export.js): the same page, A4 portrait */
async function csPdf(btn){const c=csEdit;if(!c)return;await qrReady();pdfExport([csPdfDoc(c)],`${c.no}_${CS_FORMS[c.form].code}.pdf`,btn)}
const csPdfDoc=c=>({html:csPrintHtml(c),orient:'p',foot:`${CS_FORMS[c.form].code} · ${c.no}${c.planNo?' · '+c.planNo:''}`});
function csPrintHtml(c){
  /* v4.62.0 (user, 29 Nov 2026: every document as an A4 sheet in the middle of the screen, bigger text, balanced tables, equal boxes): the head
     = print kit (QR · logo · form name · number box), the head fields two pairs a row (lists of choices / long text take the whole row),
     every section a box with a title band (its confirm on the right), checklists two to a row, tables with columns weighted like the form
     (tick columns narrow, their labels upright when there are many), equal signature boxes. FLS-F-122 keeps its paper layout (csDataBody). */
  const F=CS_FORMS[c.form];const box=b=>b?'☑':'☐';const df=c.form==='data';
  const val=([k,,t,o])=>{const v=c.h[k];return t==='checks'?o.map(x=>`<span class="op">${box((v||[]).includes(x))} ${esc(x)}</span>`).join(''):t==='yn'?`<span class="op">${box(v==='yes')} Yes</span><span class="op">${box(v==='no')} No</span>`:t==='radio'?o.map(x=>`<span class="op">${box(v===x)} ${esc(x)}</span>`).join(''):t==='date'&&v?esc(fmtDay(v)):esc(v||'')};
  const wide=d=>d[2]==='checks'||d[2]==='radio'||d[2]==='area';
  const kv=defs=>{const out=[];let row=[];const flush=()=>{if(!row.length)return;out.push(`<tr>${row.map(d=>`<th>${esc(d[1])}</th><td${row.length===1?' colspan="3"':''}>${val(d)||'&nbsp;'}</td>`).join('')}</tr>`);row=[]};
    defs.forEach(d=>{if(wide(d)){flush();row=[d];flush()}else{row.push(d);if(row.length===2)flush()}});flush();return out.length?`<table class="pk-kv pt">${out.join('')}</table>`:''};
  const item=(s,raw,i)=>{const it=csItemDef(raw);const v=c.v[csItemKey(s,i)];
    return `<div class="iv"><span class="b">${it.t==='o'?'•':box(v===true||(v&&v.on))}</span><span>${esc(it.l)}${it.t==='o'?` · ${it.o.map(x=>`<span class="op">${box(v===x)} ${esc(x)}</span>`).join('')}`:''}${it.t==='val'?` : <b>${esc(v&&v.val||'')}</b>`:''}</span></div>`};
  /* two equal columns, read down the left one first; the line between them sits in the middle of every box */
  const items=s=>{const l=s.items||[];if(!l.length)return '';const h=Math.ceil(l.length/2);
    return `<div class="it pt" style="grid-template-rows:repeat(${h},auto)">${l.map((raw,i)=>item(s,raw,i)).join('')}</div>`};
  const tbl=T=>{if(!T)return '';const cols=T.cols;const tot=cols.reduce((a,[,,w])=>a+(w==='chk'?0:typeof w==='number'?w:1),0)||1;const up=cols.filter(x=>x[2]==='chk').length>3;
    const th=([,l,w])=>w==='chk'?`<th class="ck">${up?`<span class="vt">${esc(l)}</span>`:esc(l)}</th>`:`<th style="width:${Math.round((typeof w==='number'?w:1)/tot*(up?72:94))}%">${esc(l)}</th>`;
    return `${T.title?`<p class="tt pt">${esc(T.title)}</p>`:''}<table class="tb pt${cols.length>9?' many':''}"><thead><tr><th style="width:22px">#</th>${cols.map(th).join('')}</tr></thead><tbody>${csRows(c,T).map((r,ri)=>`<tr><td class="c">${ri+1}</td>${cols.map(([k,,w])=>`<td${w==='chk'?' class="c"':''}>${w==='chk'?box(r[k]):esc(r[k]||'')}</td>`).join('')}</tr>`).join('')}</tbody></table>`};
  const sigs=s=>(s.sign||[]).length?`<div class="pk-sig cs pt">${s.sign.map(([k,l,gov])=>{const g=(c.sig||{})[k];
    return `<div><b>${esc(l)}${gov&&g&&g.kind?' · '+esc((CS_SIGN_GOV.find(x=>x[0]===g.kind)||[])[1]||''):''}</b><i>${g&&g.img?`<img src="${g.img}" alt="">`:''}</i><span>${g&&g.img?`${esc(g.name||'')} · ${esc(jbWhen(g.at))}`:'ชื่อ ............................ วันที่ ........ / ........ / ........'}</span></div>`}).join('')}</div>`:'';
  const sec=s=>{const st=(c.steps||{})[s.id];
    return `<div class="pk-sec${(s.table&&csRows(c,s.table).length>12)?' split':''}"><div class="pk-sh"><span>${esc(s.t)}</span>${st&&st.at?`<small class="okc">✓ ${st.res==='pass'?'QC Pass':st.res==='fail'?'QC Fail':'ยืนยันแล้ว'} · ${csWho(st.by)} · ${esc(jbWhen(st.at))}${st.note?' · '+esc(st.note):''}</small>`:''}</div>
      ${items(s)}${tbl(s.table)}${tbl(s.table2)}${kv(s.fields||[])}${sigs(s)}</div>`};
  const st=csSt(c);
  /* QR on the head = a link that opens this sheet (js/features/qr.js); FLS-F-122 is laid out like the paper form */
  const jn=csJobNo(c);const qr=qrBlock(qrLink('cs',c.id),[c.planNo,jn,c.no].filter(Boolean),50);/* square 50 px (v4.89.7; .pk-lg img max-height squashed the 62 px QR) */
  const head=df?`<div class="df-hd"><div class="df-qr">${qr||`<b>${esc(c.planNo||'')}</b><span>${esc(c.no)}</span>`}</div><h1>DATA FLOW METER CHECK SHEET</h1><div class="df-org">${orgLogo(34)}</div></div>`
    :pkHead({qr,title:esc(F.name),sub:esc(F.sub||''),logo:42,box:{label:esc(F.code),no:esc(c.no),rows:[['Request No.',esc(c.planNo||'—')]].concat(jn?[['JOB No.',`<b>${esc(jn)}</b>`]]:[])/* no status / approval row (v4.77.0) */}});
  const body=df?csDataBody(c):`<div class="pk-sec"><div class="pk-sh"><span>ข้อมูลทั่วไป</span></div>${kv(F.head)}</div>${F.secs.map(sec).join('')}`;
  const appr='';/* no approval box on any Check Sheet (v4.77.0, user: "ลบการแสดงการอนุมัติที่โชว์ในเอกสารออกทั้งหมด") */
  const html=`<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.no)} · ${esc(F.code)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600;700&family=IBM+Plex+Mono:wght@600;700&display=swap">
<style>@page{size:A4 portrait;margin:11mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font:${df?10.5:11.5}px/1.45 "IBM Plex Sans Thai",Tahoma,sans-serif;color:#0b1b33;margin:14px;max-width:188mm}
.bar{display:flex;gap:10px;align-items:center;margin-bottom:10px;padding:8px 12px;background:#eef3fa;border-radius:8px}.bar button{font:inherit;font-weight:600;padding:6px 14px;border-radius:6px;border:0;background:#1462d0;color:#fff;cursor:pointer}
.op{display:inline-block;margin-right:12px;white-space:nowrap}.okc{color:#1f6f43!important;font-weight:600!important}
.pk-sec>.pt+.pt{border-top:1px solid #0b1b33}
.it{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-auto-flow:column;background:linear-gradient(#c9d3e1,#c9d3e1) 50% 0/1px 100% no-repeat}.iv{display:flex;gap:7px;padding:3px 9px;border-bottom:1px solid #e1e7ef;align-items:baseline}.iv .b{flex:none;width:14px;text-align:center}table.pk-kv th{width:21%}
table.tb{border-collapse:collapse;width:100%}table.tb th,table.tb td{border:1px solid #9fb0c8;padding:3px 6px;text-align:left;vertical-align:middle}table.tb th{background:#f3f6fb;text-align:center;font-weight:600;font-size:.92em;line-height:1.2}
table.tb tr>*:first-child{border-left:0}table.tb tr>*:last-child{border-right:0}table.tb thead tr>*{border-top:0}table.tb tbody tr:last-child>td{border-bottom:0}table.tb td{height:22px}table.tb td.c{text-align:center}table.tb tbody tr:nth-child(even) td{background:#fafbfd}
table.tb th.ck{width:24px;padding:3px 1px}table.tb.many{font-size:.86em}table.tb.many th,table.tb.many td{padding:2px 3px}.vt{writing-mode:vertical-rl;transform:rotate(180deg);white-space:nowrap;display:inline-block}
.tt{margin:0;padding:3px 9px;font-weight:700;background:#f5f8fc}
.pk-sig.cs{margin:0;padding:8px 9px;gap:10px}.pk-sig.cs i{min-height:46px;display:flex;align-items:flex-end;justify-content:center}.pk-sig.cs img{max-width:100%;height:50px;object-fit:contain}
.df-hd{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:10px;margin-bottom:6px}.df-hd h1{font-size:17px;margin:0;letter-spacing:.02em;text-align:center}.df-qr{justify-self:start;display:grid;justify-items:center;font-size:9px}.df-org{justify-self:end}
.df-cu{display:flex;justify-content:space-between;gap:12px;margin:2px 0 6px;font-size:11px}.df-cu u{text-decoration:none;border-bottom:1px solid #0b1b33;padding:0 8px}
.df-two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:8px}.df-col{display:grid;gap:6px;align-content:start}
table.df-box,table.df-cfg{border:2px solid #0b1b33;margin:0;width:100%;border-collapse:collapse}
th.df-t{width:auto!important;text-align:center!important;background:#d9dde3!important;border-bottom:2px solid #0b1b33!important;font-weight:700;padding:2px 0!important;font-size:10.5px}
table.df-box th,table.df-box td{border:0;padding:2px 5px;background:none;height:19px;vertical-align:bottom;text-align:left}table.df-box th{width:38%;text-align:right;font-weight:600;white-space:nowrap}table.df-box td.df-cl{width:8px;padding:2px 0}table.df-box .df-v{word-break:break-word}.df-yn{padding:3px 12px!important}
table.df-box tr:not(:last-child)>*{border-bottom:1px solid #9fb0c8}/* one line across the whole box under every row (user, 19 Nov 2026: "แก้ไขเส้นไม่เต็มกรอบ") */
table.df-cfg th,table.df-cfg td{border:1px solid #9fb0c8}table.df-cfg th{text-align:center;font-size:9.5px;background:#f3f5f8;padding:2px 3px}table.df-cfg td{height:17px;padding:1px 4px;font-size:10px;word-break:break-word}table.df-cfg tr>:nth-child(n+2):nth-child(-n+4){border-left:2px solid #0b1b33}
.df-c{text-align:center!important;padding:1px 0!important;font-size:11px!important}.df-hp{font-size:9px!important;line-height:1.3}
.df-sg{display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:10px;margin-top:10px}.df-sg div{display:grid;gap:3px}.df-sg span{border-bottom:1px solid #0b1b33;min-height:20px;display:flex;gap:6px;align-items:flex-end}.df-sg small{color:#4a5b75;font-size:8.5px}.df-ri i{font-style:normal;color:#4a5b75}
@media print{.bar{display:none}body{margin:0;max-width:none}}${typeof isoPageCss==='function'?isoPageCss('docs'):''}</style>${sheetHead('a4p',11)}</head><body>
<div class="bar">${printBackHtml()}<button onclick="window.print()">พิมพ์ / บันทึกเป็น PDF</button><span>${esc(F.code)} · ${esc(c.no)}</span></div>
<div class="sheet">${head}${body}
${appr}
<div class="pk-ft"><span>${esc(ORG_NAME)} · พิมพ์จากระบบ ${esc(jbWhen(new Date()))}</span><span><b>${esc(F.code)}${F.rev?' REV.'+esc(F.rev):''}</b></span></div></div></body></html>`;
  return html;
}

/* FLS-F-122 Rev.5 as the paper form (user, 18 Nov 2026): CUSTOMER + High Pressure · Meter Information / Configuration Status | Senser / Transmitter /
   Data History · CONFIGURATION (Before · Process · After · Yes / No / แก้ไขแล้ว) · RECORD / RECHECK DATA By · RECHECK DATA (หลังติดตั้ง) 1 / 2 */
function csDataBody(c){
  const h=c.h||{};const box=b=>b?'☑':'☐';const dmy=k=>{const m=/^(\d{4})-(\d\d)-(\d\d)/.exec(k||'');return m?`${+m[3]}/${+m[2]}/${m[1]}`:esc(k||'')};
  /* plain rows only: no <caption> / <colgroup> — html-to-image (the PDF file) drew captions over the rows and dropped the last columns (user, 18 Nov 2026) */
  const kv=(l,v)=>`<tr><th>${l}</th><td class="df-cl">:</td><td class="df-v">${v}</td></tr>`;const e=k=>esc(h[k]||'');const tt=l=>`<tr><th colspan="3" class="df-t">${l}</th></tr>`;
  const who=id=>{const s=(c.steps||{})[id];return s&&s.at?`${csWho(s.by)}<small>${esc(jbWhen(s.at))}</small>`:''};
  const T=CS_FORMS.data.secs[0].table;const rows=csRows(c,T);const n=Math.max(rows.length,22);
  const cfg=Array.from({length:n},(_,i)=>{const r=rows[i]||{};return `<tr><td>${esc(r.d||'')}</td><td>${esc(r.b||'')}</td><td>${esc(r.p||'')}</td><td>${esc(r.a||'')}</td>${['Yes','No','แก้ไขแล้ว'].map(x=>`<td class="df-c">${box(r.c===x)}</td>`).join('')}</tr>`}).join('');
  const hp=(k,l)=>`<b>Config ${l} ถูก set ตาม High Pressure Cert. ใช่หรือไม่</b><br>${box(h[k]==='yes')} ใช่ &nbsp; ${box(h[k]==='no')} ไม่ใช่`;
  return `<div class="df-cu"><span><b>CUSTOMER :</b> <u>${e('customer')}</u></span><span><b>High Pressure Flowmeter :</b> ${box(h.highPressure==='yes')} Yes &nbsp; ${box(h.highPressure==='no')} No</span></div>
<div class="df-two"><div class="df-col"><table class="df-box">${tt('Meter Information')}${kv('Type',e('type'))}${kv('Tag',e('tag'))}${kv('Connection size',e('size'))}${kv('Receive Date',dmy(h.receiveDate))}${kv('Cal. Date',dmy(h.calDate))}</table>
  <table class="df-box">${tt('Configuration Status')}<tr><td colspan="3" class="df-yn">${box(h.cfgStatus==='yes')} Yes &nbsp; ${box(h.cfgStatus==='no')} No</td></tr>${kv('Location',e('cfgLocation'))}${kv('Save Name',e('saveName'))}</table></div>
 <div class="df-col"><table class="df-box">${tt('Senser Data')}${kv('Make',e('sensorMake'))}${kv('Model',e('sensorModel'))}${kv('Serial No.',e('sensorSerial'))}</table>
  <table class="df-box">${tt('Transmitter Data')}${kv('Make',e('txMake'))}${kv('Model',e('txModel'))}${kv('Serial No.',e('txSerial'))}</table>
  <table class="df-box">${tt('Data History')}${kv('Refer Job No.',e('referJob'))}</table></div></div>
<table class="df-cfg"><thead><tr><th colspan="7" class="df-t">CONFIGURATION</th></tr>
<tr><th style="width:24%">Description</th><th style="width:20%">BEFORE CALIBRATION</th><th style="width:20%">PROCESS CALIBRATION</th><th style="width:20%">AFTER CALIBRATION</th><th class="df-c" style="width:5%">Yes</th><th class="df-c" style="width:5%">No</th><th class="df-c" style="width:6%">แก้ไข<br>แล้ว</th></tr></thead>
<tbody><tr><td></td><td class="df-hp">${hp('hpBefore','Before')}</td><td></td><td></td><td></td><td></td><td></td></tr>${cfg}
<tr><td colspan="3"></td><td colspan="4" class="df-hp">${hp('hpAfter','After')}</td></tr></tbody></table>
<div class="df-sg"><div><b>RECORD DATA By :</b><span>${who('rec')}</span></div><div><b>RECHECK DATA By :</b><span>${who('re')}</span></div><div><b>RECHECK DATA (หลังติดตั้ง) :</b><span class="df-ri"><i>1</i>${who('ri1')}</span><span class="df-ri"><i>2</i>${who('ri2')}</span></div></div>`;
}

/* ---------- events ---------- */
document.addEventListener('click',async e=>{
  const t=e.target;
  if(t.closest('[data-cs-newask]')){csNewAsk();return}
  const nw=t.closest('[data-cs-new]');if(nw){const d=nw.dataset;if(d.csJob&&$('#jbDlg').open)$('#jbDlg').close();if(dlg.open&&d.csTask)dlg.close();csCreate(d.csNew,{jobId:d.csJob||'',itemId:d.csItem||'',taskId:d.csTask||''});return}
  const op=t.closest('[data-cs-open]');if(op){if($('#jbDlg').open&&t.closest('#jbDlg'))$('#jbDlg').close();if(dlg.open&&t.closest('#dlg'))dlg.close();openCs(op.dataset.csOpen);return}
  const tb=t.closest('[data-cs-tab]');if(tb){S.csF.tab=tb.dataset.csTab;render();return}
  if(!csEdit||!t.closest('#csDlg'))return;
  const sp=t.closest('[data-cs-step]');if(sp){const [sid,res]=sp.dataset.csStep.split('|');csStep(sid,res);return}
  const un=t.closest('[data-cs-undo]');if(un){const s=Object.assign({},csEdit.steps);delete s[un.dataset.csUndo];csEdit.steps=s;csSave(null,'ยกเลิกการยืนยันหัวข้อแล้ว');return}
  const ra=t.closest('[data-cs-rowadd]');if(ra){const k=ra.dataset.csRowadd;const T=csTable(k);csEdit.tb[k]=csRows(csEdit,T).concat([{}]);csDraw();return}
  const rd=t.closest('[data-cs-rowdel]');if(rd){const [k,ri]=rd.dataset.csRowdel.split('|');const T=csTable(k);const r=csRows(csEdit,T).slice();r.splice(Number(ri),1);csEdit.tb[k]=r;csDraw();return}
  const pc=t.closest('[data-cs-padclr]');if(pc){const cv=document.querySelector(`#csBody canvas[data-cs-pad="${pc.dataset.csPadclr}"]`);if(cv){cv.getContext('2d').clearRect(0,0,cv.width,cv.height);delete cv.dataset.ink}return}
  const ss=t.closest('[data-cs-sigsave]');if(ss){const k=ss.dataset.csSigsave;const cv=document.querySelector(`#csBody canvas[data-cs-pad="${k}"]`);const nm=String(($(`[data-cs-signame="${k}"]`)||{}).value||'').trim();
    if(!cv||!cv.dataset.ink){csErr('เซ็นชื่อในช่องก่อน');return}if(!nm){csErr('ใส่ชื่อผู้เซ็น');$(`[data-cs-signame="${k}"]`).focus();return}
    const kind=(document.querySelector(`input[name="csg-${k}"]:checked`)||{}).value||'';
    if(!kind&&document.querySelector(`input[name="csg-${k}"]`)){csErr('เลือกหน่วยงานของผู้เซ็น (W&M หรือ Excise) ก่อน');return}/* Government signature (v4.67.2) */
    csEdit.sig=Object.assign({},csEdit.sig,{[k]:{name:nm,img:cv.toDataURL('image/png'),at:new Date().toISOString(),kind}});csSave(null,`บันทึกลายเซ็น ${nm} แล้ว`);return}
  const sc=t.closest('[data-cs-sigclr]');if(sc){const s=Object.assign({},csEdit.sig);delete s[sc.dataset.csSigclr];csEdit.sig=s;csSave(null,'ลบลายเซ็นแล้ว');return}
  if(t.closest('#csSave')){csSave(null,`บันทึก ${csEdit.no} แล้ว`);return}
  if(t.closest('#csSubmit')){csSubmit();return}
  if(t.closest('[data-cs-approve]')){csDecide('approve');return}
  if(t.closest('[data-cs-reject]')){csDecide('reject');return}
  if(t.closest('[data-cs-reopen]')){csDecide('reopen');return}
  if(t.closest('#csPrint')){csPrint();return}
  if(t.closest('#csPdf')){csPdf(t.closest('#csPdf'));return}
  const dl=t.closest('#csDel');if(dl){csDelete(dl);return}
  if(t.closest('[data-cs-close]'))$('#csDlg').close();
});
const csTable=k=>{for(const s of CS_FORMS[csEdit.form].secs)for(const T of [s.table,s.table2])if(T&&T.k===k)return T;return {k,min:0}};
/* typing / ticking only changes the open copy; บันทึก / a section confirm writes it */
function csInput(e){
  const el=e.target;const a=el.dataset&&el.dataset.cs;if(!a||!csEdit||!el.closest('#csDlg'))return;const p=a.split('|');
  if(p[0]==='h'){csEdit.h[p[1]]=el.value}
  else if(p[0]==='hc'){const s=new Set(csEdit.h[p[1]]||[]);el.checked?s.add(el.value):s.delete(el.value);csEdit.h[p[1]]=[...s]}
  else if(p[0]==='vc'){const cur=csEdit.v[p[1]];csEdit.v[p[1]]=cur&&typeof cur==='object'?Object.assign({},cur,{on:el.checked}):el.checked}
  else if(p[0]==='vo'){csEdit.v[p[1]]=el.value}
  else if(p[0]==='v'){csEdit.v[p[1]]=Object.assign({},typeof csEdit.v[p[1]]==='object'?csEdit.v[p[1]]:{},{[p[2]]:el.value,on:true})}
  else if(p[0]==='tb'||p[0]==='tbc'){const T=csTable(p[1]);const r=csRows(csEdit,T).map(x=>Object.assign({},x));r[Number(p[2])][p[3]]=p[0]==='tbc'?el.checked:el.value;csEdit.tb[p[1]]=r}
  csEdit.dirty=true;
}
document.addEventListener('input',e=>{if(e.target.id==='cs-q'){S.csF.q=e.target.value;fillChecks();return}csInput(e)});
document.addEventListener('change',e=>{const t=e.target;
  if(t.id==='cs-form'){S.csF.form=t.value;fillChecks();return}
  const k=t.dataset&&t.dataset.csappr;if(k!==undefined&&can('master')){saveCfg({csApprovers:Object.assign({},(S.cfg||{}).csApprovers||{},{[k]:t.value.trim()})},'บันทึกผู้อนุมัติแล้ว');return}
  if(t.dataset&&t.dataset.csdays!==undefined&&can('master')){saveCfg({jobKpi:Object.assign({},(S.cfg||{}).jobKpi||{},{csDays:Math.max(1,Math.min(30,Math.floor(Number(t.value)||1)))})},'บันทึกแล้ว');return}
  csInput(e)});
/* closing with unsaved typing asks first */
document.addEventListener('cancel',e=>{if(e.target&&e.target.id==='csDlg'&&csEdit&&csEdit.dirty){e.preventDefault();askConfirm('ยังไม่ได้บันทึก','มีข้อมูลที่ยังไม่บันทึก ปิดโดยไม่บันทึกหรือไม่?','ปิดโดยไม่บันทึก').then(ok=>{if(ok){csEdit.dirty=false;$('#csDlg').close()}})}},true);
document.addEventListener('click',e=>{const x=e.target.closest&&e.target.closest('#csDlg [data-cs-close]');if(x&&csEdit&&csEdit.dirty){e.stopImmediatePropagation();askConfirm('ยังไม่ได้บันทึก','มีข้อมูลที่ยังไม่บันทึก ปิดโดยไม่บันทึกหรือไม่?','ปิดโดยไม่บันทึก').then(ok=>{if(ok){csEdit.dirty=false;$('#csDlg').close()}})}},true);
document.addEventListener('close',e=>{if(e.target&&e.target.id==='csDlg'&&!e.target.open){/* the close event comes late: a sheet opened right after must stay */csEdit=null;if(S.view==='checks')render();if(dlg.open&&editing)refreshDrawerView()}},true);
