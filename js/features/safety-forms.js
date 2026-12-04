'use strict';
/* BU1 Weekly Plan · Safety forms: ขออบรม (request training) and บันทึกย้อนหลัง (backlog record)
   Same fields, checks and write order as BU2 (old BU1 v2.8.0 bundle):
   - ขออบรม: insert training_requests → request_people → request_documents (from the area's area_documents)
     → upload files last, one by one, each in its own try: a failed file never spoils the request.
     Status: requested, or draft when the area was already requested before (the officer decides).
     Documents: per request (doc type not per person) · per person kept for next time (stored, reused while not expired)
     · per person fresh (must be attached every time). Person files go to "<emp_code>/docs/<uuid>-<safe name>",
     request files to "requests/<request_id>/<uuid>-<safe name>"; the real file name goes to attachments.note.
     "เพิ่มพื้นที่" (add_area) only for a sub-area, and everyone must already hold a valid card of the main area group.
   - บันทึกย้อนหลัง: training that already happened → one completed request "[บันทึกย้อนหลัง]" + people with results
     + certificates for those who passed (planner may INSERT certificates of own-department people only, migration 0027)
     + ID-card photos.
   Both write to the production database: refused while BU1_CONFIG.readOnly is on (sfGuard). */
const sfToday=()=>ymd(new Date());
const sfAddMonths=(s,n)=>{if(!s)return '';const d=parseD(s);return ymd(new Date(d.getFullYear(),d.getMonth()+Number(n||0),d.getDate()))};
const sfActiveAreas=()=>{const a=SAFE.areas.filter(x=>x.active!==false);const by=(x,y)=>x.name.localeCompare(y.name,'th');const ids=new Set(a.map(x=>x.id));
  const out=[];a.filter(x=>!x.parent_id||!ids.has(x.parent_id)).sort(by).forEach(m=>{out.push(m);a.filter(x=>x.parent_id===m.id).sort(by).forEach(s=>out.push(s))});return out};
const sfPeopleList=(sel,q,id,pick)=>{const n=norm(q);const list=(SF.emps||[]).filter(e=>!n||norm(e.full_name+' '+e.emp_code).includes(n));
  return list.map(e=>{const on=sel.has(e.emp_code);const why=pick?pick(e):'';return `<label class="sf-prow${on?' on':''}"><input type="checkbox" data-${id}="${esc(e.emp_code)}"${on?' checked':''}><span><b>${esc(e.full_name)}</b><small>${esc(e.emp_code)} · ${esc(e.position_code||'—')}</small></span>${why}</label>`}).join('')||'<p class="hint">ไม่พบพนักงาน</p>'};
const sfTags=(sel,attr)=>[...sel].map(c=>`<span class="tp-tag">${esc(empName(c))}<button type="button" data-${attr}="${esc(c)}" aria-label="เอา ${esc(empName(c))} ออก">×</button></span>`).join('');

/* =================== ขออบรม =================== */
const RF={};
function rfReset(area){if(typeof sfxFree==='function')sfxFree(RF.xf);Object.assign(RF,{xf:[],/* หนังสือยินยอม / ไฟล์แนบ (js/features/safety-files.js) */sel:new Set(),q:'',area:area||'',newArea:'',cert:'',type:'new',date:'',session:'morning',health:'',work:'',
  cName:'',cTel:'',cMail:'',note:'',prev:[],docs:[],docTypes:new Map(),stored:new Map(),files:new Map(),busy:false,done:null,err:'',tok:0,want:''})}
const rfIsNew=()=>RF.area==='__new__';
const rfKey=(docId,emp)=>`${docId}|${emp||''}`;
function rfMode(doc){const t=doc.doc_type_id?RF.docTypes.get(doc.doc_type_id):null;return !t||!t.per_person?'per_request':t.fresh_required?'person_fresh':'person_stored'}
const attState=a=>!a?'missing':a.expiry_date&&a.expiry_date<sfToday()?'expired':'ok';
function rfDocReady(doc){
  const m=rfMode(doc);if(m==='per_request')return RF.files.has(rfKey(doc.id,null));
  return RF.sel.size>0&&[...RF.sel].every(c=>RF.files.has(rfKey(doc.id,c))||m==='person_stored'&&doc.doc_type_id&&attState(RF.stored.get(`${c}|${doc.doc_type_id}`))==='ok');
}
function rfCerts(){
  if(rfIsNew())return (SAFE.typeRows||[]).filter(t=>t.scope==='area'&&t.active!==false).map(t=>({id:t.id,name:t.name,validity_months:t.validity_months}));
  return SAFE.rules.filter(r=>r.area_id===RF.area&&r.active!==false).map(r=>({id:r.cert_type_id,name:SAFE.types.get(r.cert_type_id)||r.cert_type_id,validity_months:r.validity_months}));
}
const rfParent=()=>{const a=SAFE.areas.find(x=>x.id===RF.area);return a&&a.parent_id||null};
/* add_area: people holding a valid card of the chosen type for the main area group (main + its sub-areas, or a general card) */
function rfHolders(){
  const p=rfParent();if(RF.type!=='add_area'||!p||!RF.cert)return null;
  const group=new Set([p].concat(SAFE.areas.filter(a=>a.parent_id===p).map(a=>a.id)));const today=sfToday();
  return new Set((SAFE.certs||[]).filter(c=>c.cert_type_id===RF.cert&&c.expiry_date&&c.expiry_date>=today&&(c.area_id==null||group.has(c.area_id))).map(c=>c.emp_code));
}
async function rfLoadArea(){
  const tok=++RF.tok;RF.docs=[];RF.prev=[];RF.cert=RF.want&&rfCerts().some(c=>c.id===RF.want)?RF.want:'';RF.want='';/* want = the card type of a "ขอต่ออายุ" button (v4.86.0) */
  if(!RF.area||rfIsNew()){drawRF();return}
  try{
    const [docs,types,prev]=await sfTimeout(Promise.all([
      sfDb().from('area_documents').select('*').eq('area_id',RF.area).eq('active',true).order('sort_order'),
      sfDb().from('doc_types').select('*').order('sort_order').order('name'),
      sfDb().from('training_requests').select('id,request_no,status,training_date,course_name,requested_at').eq('area_id',RF.area).eq('dept_id',DEPT()).order('requested_at',{ascending:false}).limit(5)]));
    if(tok!==RF.tok)return;
    RF.docs=docs.data||[];RF.docTypes=new Map((types.data||[]).map(t=>[t.id,t]));RF.prev=prev.data||[];
  }catch(e){}
  drawRF();rfLoadStored();
}
async function rfLoadStored(){
  const types=RF.docs.filter(d=>rfMode(d)==='person_stored').map(d=>d.doc_type_id).filter(Boolean);
  if(!RF.sel.size||!types.length){RF.stored=new Map();return}
  const tok=RF.tok;
  try{const r=await sfDb().from('attachments').select('*').in('emp_code',[...RF.sel]).in('doc_type_id',types).is('request_id',null).order('uploaded_at',{ascending:false});
    if(tok!==RF.tok||r.error)return;const m=new Map();(r.data||[]).forEach(a=>{const k=`${a.emp_code}|${a.doc_type_id}`;if(!m.has(k))m.set(k,a)});RF.stored=m;drawRF()}catch(e){}
}
/* opt (v4.86.0, from the Dashboard's ขอต่ออายุ / ขออบรม buttons) = {area, cert, type, people} → the form opens filled in */
function openRequestForm(opt){
  opt=opt&&typeof opt==='object'?opt:{};sfLoad('emps',loadEmps);loadSafety();rfReset('area' in opt?opt.area||'':S.sf.area||'');
  (opt.people||[]).filter(Boolean).forEach(c=>RF.sel.add(c));if(opt.type&&RQ_TYPE[opt.type])RF.type=opt.type;RF.want=opt.cert||'';
  /* waits for the HR list and the Safety data; a failed or timed-out read shows why, with ลองใหม่, instead of loading forever */
  if(!SAFE.ready||!SF.emps){sfOpen('ขออบรม','',loading(),'',true);const t0=Date.now();
    const wait=setInterval(()=>{const dlgOpen=$('#sfDlg').open;const err=(!SAFE.ready&&SAFE.err)||(!SF.emps&&SF.err.emps);
      if(SAFE.ready&&SF.emps){clearInterval(wait);if(dlgOpen)rfLoadArea();return}
      if(!dlgOpen){clearInterval(wait);return}
      if(err||Date.now()-t0>SF_TIMEOUT+5000){clearInterval(wait);$('#sfDlgBody').innerHTML=sfError(err||'หมดเวลารอข้อมูล');
        const b=$('#sfDlgBody [data-sf-retry]');if(b)b.addEventListener('click',()=>{$('#sfDlg').close();setTimeout(openRequestForm,50)},{once:true})}},300);return}
  rfLoadArea();
}
/* v4.86.0 redesign: numbered sections (1 พื้นที่และใบรับรอง · 2 รายชื่อ · 3 วันที่และผู้ติดต่อ · 4 เอกสาร · 5 หมายเหตุ); the area comes
   first so each name shows that person's card for the area; the footer says what is still missing. Fields, checks and writes unchanged. */
const sfSec=(no,title,sub,body,done,cls)=>`<section class="sfr-fs${done?' done':''}${cls?' '+cls:''}"><header><span class="sfr-fn" aria-hidden="true">${done?'✓':no}</span><div><h3>${title}</h3>${sub?`<p>${sub}</p>`:''}</div></header><div class="sfr-fb">${body}</div></section>`;
/* a person's card for the chosen area (and the main-card check of "เพิ่มพื้นที่") beside the name */
const rfRule=()=>RF.area&&!rfIsNew()?areaRule(SAFE,RF.area):null;
function rfStat(e,h,rule){
  let x='';if(h&&!h.has(e.emp_code))x+='<small class="bad">ยังไม่มีบัตรหลัก</small>';
  if(rule){const exp=latestExpiry(SAFE,e.emp_code,rule,RF.area);const k=certStatus(exp,rule.warn_days_before);x+=sfPill(k,k==='ok'?`มีบัตร · ถึง ${sfDate(exp)}`:k==='none'?'ไม่มีบัตร':`${KIND_LABEL[k]} · ${sfDate(exp)}`)}
  return x;
}
const rfPick=()=>{const h=rfHolders();const r=rfRule();return h||r?e=>rfStat(e,h,r):null};
/* people of BU1 who cannot enter the chosen area yet (no card, expired or expiring) */
const rfNeed=()=>{const r=rfRule();if(!r)return [];return (SF.emps||[]).filter(e=>certStatus(latestExpiry(SAFE,e.emp_code,r,RF.area),r.warn_days_before)!=='ok').map(e=>e.emp_code)};
function drawRF(){
  if(RF.done){const d=RF.done;
    sfOpen('ขออบรม','',`<div class="sf-done sfr-done"><span class="sfr-doneic" aria-hidden="true">✓</span><b class="ok">ส่งคำขอแล้ว</b><span>รหัสคำขอ <b class="mono">${esc(reqCode(d.request_no,d.requested_at,d.id))}</b></span>${d.attached?`<span class="ok">แนบเอกสารแล้ว ${d.attached} ไฟล์</span>`:''}
      ${d.failed.length?`<p class="bad"><b>คำขอบันทึกแล้ว แต่ไฟล์ ${d.failed.length} รายการอัปโหลดไม่สำเร็จ</b> — แจ้งเจ้าหน้าที่ให้แนบเพิ่มทีหลัง<br>${esc(d.failed.join(' · '))}</p>`:''}
      <span class="hint">ติดตามสถานะได้ที่แท็บ "คำขอของฉัน"</span></div>`,'<span class="grow"></span><button type="button" class="btn primary" data-sf-close>ปิด</button>',true);return}
  const areas=sfActiveAreas();const certs=rfCerts();const parent=rfParent();const holders=rfHolders();
  const lacking=holders?[...RF.sel].filter(c=>!holders.has(c)):[];
  const addAreaBad=RF.type==='add_area'&&(!parent||lacking.length>0);
  const ready=RF.docs.filter(rfDocReady).length;const selList=[...RF.sel];
  const fileBtn=key=>{const f=RF.files.get(key);return f?`<span class="sf-file">📎 ${esc(f.name)} <button type="button" class="lnk" data-rf-unfile="${esc(key)}">ลบ</button></span>`
    :`<label class="sf-attach">+ แนบไฟล์<input type="file" class="sr-only" data-rf-file="${esc(key)}"></label>`};
  const docsHtml=RF.docs.map(doc=>{const m=rfMode(doc);const off=doc.owner==='safety_officer';const ok=rfDocReady(doc);
    return `<div class="sf-doc${ok?' ok':''}"><div class="sf-doc-h"><span>${ok?'<b class="ok">✓</b> ':''}<b>${esc(doc.name)}</b>
        <small>${off?'เจ้าหน้าที่จัดเตรียม · แนบได้ถ้ามี':doc.requirement_level==='mandatory'?'บังคับ':'ถ้ามี'}${m==='person_fresh'?' · ต้องแนบใหม่ทุกครั้ง':m==='person_stored'?' · แนบครั้งเดียว เก็บไว้ใช้ครั้งหน้า':''}</small></span>
        ${m==='per_request'?fileBtn(rfKey(doc.id,null)):selList.length>1?`<label class="sf-attach" title="สแกนรวมหลายคนในไฟล์เดียว — ใส่ให้ทุกคนที่ยังไม่มีในแถวนี้">+ ไฟล์เดียวให้ทุกคน<input type="file" class="sr-only" data-rf-fileall="${esc(doc.id)}"></label>`:''}</div>
      ${m!=='per_request'&&selList.length?`<div class="sf-doc-p">${selList.map(c=>{const st=m==='person_stored'&&doc.doc_type_id?RF.stored.get(`${c}|${doc.doc_type_id}`):null;const s=m==='person_stored'?attState(st):'missing';const k=rfKey(doc.id,c);
        return `<div><span>${esc(empName(c))}</span>${s==='ok'&&!RF.files.has(k)?`<span class="ok">✓ มีในระบบแล้ว${st&&st.expiry_date?` · ถึง ${esc(sfDate(st.expiry_date))}`:''}</span>`:`${s==='expired'&&!RF.files.has(k)?'<span class="bad">หมดอายุ</span>':''}${fileBtn(k)}`}</div>`}).join('')}</div>`:''}</div>`}).join('');
  const need=rfNeed().filter(c=>!RF.sel.has(c));
  const areaDone=!!RF.area&&!(rfIsNew()&&!RF.newArea.trim())&&!(RF.type==='add_area'&&!parent);
  const s1=sfSec(1,'พื้นที่และใบรับรอง','เลือกพื้นที่ก่อน รายชื่อด้านล่างจะบอกว่าใครมีบัตรพื้นที่นี้แล้ว',`
    <div class="field"><label class="lbl" for="rf-area">พื้นที่ที่ต้องเข้า <b class="req">*</b></label>
      <select id="rf-area"><option value="">— เลือกพื้นที่ —</option>${areas.map(a=>`<option value="${esc(a.id)}"${RF.area===a.id?' selected':''}>${a.parent_id?'　└ ':''}${esc(a.name)} (${esc(a.id)})</option>`).join('')}<option value="__new__"${rfIsNew()?' selected':''}>➕ เพิ่มพื้นที่ใหม่ — ไม่มีในรายการข้างบน (พิมพ์ชื่อเอง)</option></select>
      ${rfIsNew()?`<input id="rf-newArea" placeholder="พิมพ์ชื่อพื้นที่ เช่น PTT GC#5 / ROC Unit 3" value="${esc(RF.newArea)}" maxlength="120"><span class="hint">พื้นที่ที่พิมพ์เองยังไม่ได้ลงทะเบียน — เจ้าหน้าที่ความปลอดภัยจะเพิ่มเข้าระบบให้ตอนรับคำขอ</span>`:'<span class="hint">ไม่เจอพื้นที่ที่ต้องการ? เลือก "➕ เพิ่มพื้นที่ใหม่" ท้ายรายการ</span>'}</div>
    ${RF.prev.length?`<div class="sf-warnbox"><b>เคยขอพื้นที่นี้มาแล้ว ${RF.prev.length} ครั้ง — คำขอนี้จะเป็น Draft</b>${RF.prev.map(p=>`<span>${esc(reqCode(p.request_no,p.requested_at,p.id))} · ${esc((RQ_STATUS[p.status]||[])[1]||p.status)} · ${esc(p.training_date?sfDate(p.training_date):'ยังไม่นัดวัน')}</span>`).join('')}</div>`:''}
    <div class="field"><span class="lbl">ประเภทใบรับรอง</span>${certs.length?`<div class="sfr-opts">${certs.map(c=>`<label class="sfr-opt"><input type="radio" class="sr-only" name="rf-cert" value="${esc(c.id)}"${RF.cert===c.id?' checked':''}><i class="sfr-ck" aria-hidden="true"></i><span><b>${esc(c.name)}</b>${c.validity_months?`<small>อายุ ${esc(c.validity_months)} เดือน</small>`:''}</span></label>`).join('')}</div>`:'<span class="hint">เลือกพื้นที่ก่อน หรือยังไม่ได้ตั้งค่าประเภทใบรับรองของพื้นที่นี้</span>'}</div>
    <div class="field"><span class="lbl">ประเภทคำขอ</span><div class="seg sfr-seg" role="radiogroup" aria-label="ประเภทคำขอ">${Object.entries(RQ_TYPE).map(([v,l])=>`<label><input type="radio" name="rf-type" value="${v}"${RF.type===v?' checked':''}><span>${l}</span></label>`).join('')}</div></div>
    ${RF.type==='add_area'&&!parent&&RF.area&&!rfIsNew()?`<div class="sf-warnbox"><b>"${esc(areaName(RF.area))}" เป็นพื้นที่หลัก ไม่ใช่พื้นที่ที่เพิ่มเข้าไปได้</b><span>โหมด "เพิ่มพื้นที่" ใช้กับพื้นที่รองเท่านั้น (เช่น GC#2 ที่อยู่ใต้ PTT GC) — ถ้าจะขออบรมบัตรหลักใบใหม่ ให้เลือก "อบรมบัตรใหม่" แทน</span></div>`:''}
    ${RF.type==='add_area'&&parent?`<div class="${lacking.length?'sf-badbox':'sf-okbox'}">${!RF.cert?'เลือกประเภทใบรับรองก่อน ระบบจะตรวจบัตรหลักให้':!RF.sel.size?`เลือกรายชื่อก่อน ระบบจะตรวจให้ว่าทุกคนมีบัตรหลักของ <b>${esc(areaName(parent))}</b> แล้วหรือยัง`
      :lacking.length?`<b>ส่งคำขอไม่ได้ — ${lacking.length} คนยังไม่มีบัตรหลักของ ${esc(areaName(parent))}</b><br>${esc(lacking.map(empName).join(', '))}<br><small>ต้องขออบรมบัตรหลักให้ผ่านก่อน หรือเอาคนเหล่านี้ออกจากรายชื่อ · ถ้ามีบัตรจริงแต่ยังไม่ได้บันทึกเข้าระบบ ให้แจ้งเจ้าหน้าที่ความปลอดภัยบันทึกย้อนหลังให้ก่อน</small>`
      :`✓ ทุกคนที่เลือก (${RF.sel.size} คน) มีบัตรหลักของ <b>${esc(areaName(parent))}</b> ที่ยังไม่หมดอายุแล้ว`}</div>`:''}`,areaDone&&(!certs.length||!!RF.cert),'rf-a');
  const s2=sfSec(2,`รายชื่อผู้เข้าอบรม <small>(${RF.sel.size} คน)</small>`,RF.type==='add_area'&&holders?'เลือกได้เฉพาะคนที่ถือบัตรหลักอยู่แล้ว':rfRule()?'ข้างชื่อ = บัตรพื้นที่นี้ของแต่ละคน':'',`
    <div class="sfr-ptools">${sfQ('rf-q','ค้นหาชื่อหรือรหัสพนักงาน',RF.q)}${need.length?`<button type="button" class="btn sm" data-sf="rf-need" title="${esc(need.map(empName).join(', '))}">+ เลือกคนที่ยังเข้าไม่ได้ (${need.length})</button>`:''}</div>
    ${RF.sel.size?`<div class="tp-sel">${sfTags(RF.sel,'rf-unsel')}<button type="button" class="lnk" data-sf="rf-clear">ล้างทั้งหมด</button></div>`:''}
    <div class="sf-pick sfr-pick" id="rfPeople">${sfPeopleList(RF.sel,RF.q,'rf-emp',rfPick())}</div>`,RF.sel.size>0&&!lacking.length,'rf-p');
  const s3=sfSec(3,'วันที่และผู้ติดต่อ','เว้นว่างได้ถ้ายังไม่กำหนด',`<div class="sf-grid2">
      <div class="field"><label class="lbl" for="rf-date">วันที่ส่งอบรม</label><input type="date" id="rf-date" value="${esc(RF.date)}">
        <div class="seg" role="radiogroup" aria-label="รอบอบรม">${Object.entries(RQ_SESSION).map(([v,l])=>`<label><input type="radio" name="rf-session" value="${v}"${RF.session===v?' checked':''}><span>${l}</span></label>`).join('')}</div></div>
      <div class="field"><label class="lbl" for="rf-health">วันที่ส่งตรวจสุขภาพ</label><input type="date" id="rf-health" value="${esc(RF.health)}"><span class="hint">ต้องตรวจก่อนวันอบรม</span></div>
      <div class="field"><label class="lbl" for="rf-work">วันที่ปฏิบัติงาน</label><input type="date" id="rf-work" value="${esc(RF.work)}"></div></div>
    <div class="field"><span class="lbl">เจ้าของงาน (ผู้ติดต่อ)</span><div class="sfr-c3"><input id="rf-cName" placeholder="ชื่อผู้ติดต่อ" value="${esc(RF.cName)}" aria-label="ชื่อผู้ติดต่อ"><input id="rf-cTel" placeholder="เบอร์โทร" value="${esc(RF.cTel)}" aria-label="เบอร์โทร"><input id="rf-cMail" type="email" placeholder="อีเมล" value="${esc(RF.cMail)}" aria-label="อีเมล"></div>
      <span class="hint">ผู้จอง: ${esc(S.auth.email)} (${esc(DEPT())})</span></div>`,!!RF.date,'rf-d');
  const s4=!rfIsNew()&&RF.docs.length?sfSec(4,`เอกสารที่ต้องเตรียม <small>(${ready}/${RF.docs.length} พร้อม)</small>`,'แนบตรงนี้ให้เจ้าหน้าที่ได้เลย ไม่ต้องส่งแยก',`${RF.sel.size?'':'<span class="hint">เลือกรายชื่อก่อน จะเห็นว่าใครมีเอกสารในระบบแล้วบ้าง</span>'}${docsHtml}`,ready===RF.docs.length,'rf-x'):'';
  /* v4.89.0: หนังสือยินยอมอบรม + any other file / photo of the request (optional, js/features/safety-files.js) */
  const sC=sfSec(s4?5:4,`หนังสือยินยอมอบรม / ไฟล์แนบ <small>(${RF.xf.length} ไฟล์)</small>`,'ถ่ายรูปหรือแนบหนังสือยินยอมเข้าอบรม และไฟล์อื่นให้เจ้าหน้าที่ · ไม่บังคับ',sfxBagHtml('rf',RF.busy),RF.xf.length>0,'rf-c');
  const s5=sfSec(s4?6:5,'หมายเหตุ','',`<textarea id="rf-note" rows="3" placeholder="เช่น ต้องเข้าไซต์ 2 ก.ย. ขออบรมก่อน 30 ส.ค." aria-label="หมายเหตุ">${esc(RF.note)}</textarea>`,false,'rf-n');
  const body=`<div class="sfr-form sfr-rf">${s1}${s2}${s3}${s4}${sC}${s5}${RF.err?`<p class="form-err">${esc(RF.err)}</p>`:''}${isReadOnly()?`<p class="hint">${esc(SF_RO_MSG)}</p>`:''}</div>`;
  const miss=[!RF.area&&'เลือกพื้นที่',rfIsNew()&&!RF.newArea.trim()&&'พิมพ์ชื่อพื้นที่ใหม่',!RF.sel.size&&'เลือกรายชื่อ',addAreaBad&&(parent?'เอาคนที่ไม่มีบัตรหลักออก':'เปลี่ยนประเภทคำขอ')].filter(Boolean);
  const can=!RF.busy&&!miss.length;
  const top=$('#sfDlgBody')?$('#sfDlgBody').scrollTop:0;
  sfOpen('ขออบรม',`ส่งคำขอให้เจ้าหน้าที่ความปลอดภัย · แผนก ${DEPT()}`,body,`<span class="sfr-miss" id="rfMiss">${miss.length?`ยังขาด: ${esc(miss.join(' · '))}`:`<b class="ok">✓ พร้อมส่ง</b> · ${RF.sel.size} คน${RF.prev.length?' · จะเป็น Draft':''}`}</span><span class="grow"></span><button type="button" class="btn" data-sf-close>ปิด</button><button type="button" class="btn primary" data-sf="rf-submit"${can?'':' disabled'}>${RF.busy?'กำลังส่ง…':'ส่งคำขอ'}</button>`,true);
  $('#sfDlg').classList.add('rf');$('#sfDlgBody').scrollTop=top;
}
function rfRedrawPeople(){const el=$('#rfPeople');if(!el)return;el.innerHTML=sfPeopleList(RF.sel,RF.q,'rf-emp',rfPick())}
async function rfSubmit(){
  if(!sfGuard()||RF.busy)return;RF.busy=true;RF.err='';drawRF();
  try{
    const isNew=rfIsNew();
    const {data:rq,error}=await sfDb().from('training_requests').insert({dept_id:DEPT(),area_id:isNew?null:RF.area||null,requested_area_name:isNew?RF.newArea.trim():null,
      cert_type_id:RF.cert||null,request_type:RF.type,training_date:RF.date||null,session:RF.session||null,health_check_date:RF.health||null,work_date:RF.work||null,
      client_contact_name:RF.cName||null,client_contact_phone:RF.cTel||null,client_contact_email:RF.cMail||null,note:RF.note||null,status:RF.prev.length?'draft':'requested'})
      .select('id,request_no,requested_at').single();
    if(error)throw error;
    const rid=rq.id;
    {const {error:e2}=await sfDb().from('request_people').insert([...RF.sel].map(c=>({request_id:rid,emp_code:c})));if(e2)throw e2}
    const docRow=new Map();
    if(!isNew&&RF.docs.length){
      const {data:rd,error:e3}=await sfDb().from('request_documents').insert(RF.docs.map(d=>({request_id:rid,area_document_id:d.id,name:d.name,requirement_level:d.requirement_level,owner:d.owner,status:'missing'}))).select('id,area_document_id');
      if(e3)throw e3;(rd||[]).forEach(x=>docRow.set(x.area_document_id,x.id));
    }
    /* files last, each on its own */
    const failed=[],sent=new Set();
    for(const [key,file] of RF.files){
      const [docId,emp]=key.split('|');const doc=RF.docs.find(d=>d.id===docId);if(!doc)continue;
      const m=rfMode(doc);const t=doc.doc_type_id?RF.docTypes.get(doc.doc_type_id):null;
      try{
        const path=emp?`${emp}/docs/${uuid()}-${safeFileName(file.name)}`:`requests/${rid}/${uuid()}-${safeFileName(file.name)}`;
        const up=await sb.storage.from('safety-docs').upload(path,file);if(up.error)throw up.error;
        const expiry=m==='person_stored'&&t&&t.validity_months?sfAddMonths(sfToday(),t.validity_months):null;
        const ins=await sfDb().from('attachments').insert({request_id:m==='person_stored'?null:rid,emp_code:emp||null,area_document_id:doc.id,doc_type_id:doc.doc_type_id||null,kind:'document',storage_path:path,expiry_date:expiry,note:file.name});
        if(ins.error)throw ins.error;sent.add(key);
      }catch(err){failed.push(`${doc.name}${emp?` (${empName(emp)})`:''}: ${(err&&err.message)||err}`)}
    }
    for(const doc of RF.docs){const id=docRow.get(doc.id);if(!id)continue;const m=rfMode(doc);
      const ok=m==='per_request'?sent.has(rfKey(doc.id,null)):RF.sel.size>0&&[...RF.sel].every(c=>sent.has(rfKey(doc.id,c))||m==='person_stored'&&doc.doc_type_id&&attState(RF.stored.get(`${c}|${doc.doc_type_id}`))==='ok');
      if(ok)await sfDb().from('request_documents').update({status:'ready'}).eq('id',id)}
    /* หนังสือยินยอม / ไฟล์แนบ: after the area documents, each file on its own */
    let xok=0;if(RF.xf.length){const u=await sfxUpload(rid,RF.xf);xok=u.ok.length;failed.push(...u.failed);sfxFree(RF.xf);RF.xf=[]}
    RF.done={id:rid,request_no:rq.request_no,requested_at:rq.requested_at,attached:sent.size+xok,failed};sfLoad('reqs',loadReqs,true);
  }catch(err){RF.err=(err&&err.message)||String(err)}
  finally{RF.busy=false;drawRF()}
}

/* =================== บันทึกย้อนหลัง =================== */
const BL={};
function blReset(){Object.assign(BL,{sel:new Set(),q:'',free:false,areaText:'',cert:'',validity:12,areas:new Set(),date:sfToday(),note:'',rows:new Map(),busy:false,done:null,err:''})}
blReset();
const blType=()=>(SAFE.typeRows||[]).find(t=>t.id===BL.cert)||null;
const blGeneral=()=>{const t=blType();return !!t&&t.scope==='general'};
const blAreaChoices=()=>SAFE.rules.filter(r=>r.cert_type_id===BL.cert&&r.active!==false).map(r=>({id:r.area_id,name:areaName(r.area_id),validity_months:r.validity_months})).sort((a,b)=>a.name.localeCompare(b.name,'th'));
const blIssues=()=>!BL.free&&!!BL.cert&&(blGeneral()||BL.areas.size>0);
function blRow(c){if(!BL.rows.has(c))BL.rows.set(c,{health:'na',result:'passed',expiry:sfAddMonths(BL.date,BL.validity),card:false,photo:null});return BL.rows.get(c)}
function drawBacklog(){
  sfLoad('emps',loadEmps);loadSafety();
  if(!SAFE.ready||!SF.emps){sfPut('',SAFE.err?sfError(SAFE.err):loading());return}
  const head=`<p class="jbl-meta sfr-blh"><b>บันทึกอบรมที่จัดไปแล้ว</b><span>สำหรับอบรมก่อนมีระบบนี้ — เลือกคน · ใบรับรอง / พื้นที่ · กรอกผลรายคนและแนบรูปหน้าบัตร แล้วบันทึกครั้งเดียว ระบบออกใบรับรองให้ทันที</span></p>`;
  if(BL.done){const d=BL.done;sfPut(head,`<section class="sfr-fs sfr-done">${d.issued?`<span class="sfr-doneic" aria-hidden="true">✓</span><b class="ok">บันทึกแล้ว · ออกใบรับรอง ${d.issued} ใบ</b>`:'<b class="warn">บันทึกประวัติแล้ว — แต่ยังไม่ได้ออกใบรับรอง</b><span>เพราะพื้นที่ยังไม่ได้ลงทะเบียน หรือยังไม่ได้เลือกประเภทใบรับรอง</span>'}
      ${d.failedPhotos.length?`<span class="warn">รูปหน้าบัตรของ ${esc(d.failedPhotos.join(', '))} อัปโหลดไม่สำเร็จ — ข้อมูลอื่นบันทึกครบแล้ว แนบรูปเพิ่มทีหลังได้ ไม่ต้องกรอกใหม่</span>`:''}
      <span class="hint">ใบรับรองจะขึ้นในหน้า "Dashboard พื้นที่" ให้เลย · ดูรายการย้อนหลังได้ที่แท็บ "คำขอของฉัน" · รหัสรายการ ${esc(reqCode(d.request_no,d.requested_at,d.id))}</span>
      <button type="button" class="btn primary" data-sf="bl-next">บันทึกรายการถัดไป</button></section>`);return}
  const types=(SAFE.typeRows||[]).filter(t=>t.active!==false).sort((x,y)=>x.name.localeCompare(y.name,'th'));const choices=blAreaChoices();
  const can=!BL.busy&&BL.sel.size>0&&!!BL.date&&(BL.free?!!BL.areaText.trim():!!BL.cert&&(blGeneral()||BL.areas.size>0));
  const certOk=BL.free?!!BL.areaText.trim():!!BL.cert&&(blGeneral()||BL.areas.size>0);
  const s1=sfSec(1,`ผู้เข้าอบรม <small>(${BL.sel.size} คน)</small>`,'',`${sfQ('bl-q','ค้นหาชื่อหรือรหัสพนักงาน',BL.q)}
      ${BL.sel.size?`<div class="tp-sel">${sfTags(BL.sel,'bl-unsel')}</div>`:''}<div class="sf-pick sfr-pick" id="blPeople">${sfPeopleList(BL.sel,BL.q,'bl-emp')}</div>`,BL.sel.size>0);
  const s2=sfSec(2,'ใบรับรองและพื้นที่','',`<label class="check sfr-chk"><input type="checkbox" id="bl-free"${BL.free?' checked':''}> พื้นที่ยังไม่มีในระบบ (พิมพ์ชื่อเอง · จะยังไม่ออกใบรับรอง)</label>
      ${BL.free?`<div class="field"><label class="lbl" for="bl-areaText">ชื่อพื้นที่</label><input id="bl-areaText" placeholder="ชื่อพื้นที่" value="${esc(BL.areaText)}" maxlength="120"></div>`:`
      <div class="field"><label class="lbl" for="bl-cert">ประเภทใบรับรอง</label><select id="bl-cert"><option value="">— เลือก —</option>${types.map(t=>`<option value="${esc(t.id)}"${BL.cert===t.id?' selected':''}>${esc(t.name)}${t.scope==='general'?' (ทั่วไป)':''}</option>`).join('')}</select></div>
      ${BL.cert&&!blGeneral()?`<div class="field"><span class="lbl">พื้นที่ที่ได้บัตร</span><div class="sfr-opts">${choices.map(a=>`<label class="sfr-opt"><input type="checkbox" class="sr-only" data-bl-area="${esc(a.id)}"${BL.areas.has(a.id)?' checked':''}><i class="sfr-ck box" aria-hidden="true"></i><span><b>${esc(a.name)}</b>${a.validity_months?`<small>อายุ ${esc(a.validity_months)} เดือน</small>`:''}</span></label>`).join('')}</div>${choices.length?'':'<span class="hint">ใบรับรองนี้ยังไม่ได้ผูกกับพื้นที่ใดในระบบ</span>'}</div>`:''}`}
      <div class="sf-grid2"><div class="field"><label class="lbl" for="bl-date">วันที่อบรม</label><input type="date" id="bl-date" value="${esc(BL.date)}"></div>
        <div class="field"><label class="lbl" for="bl-validity">อายุบัตร (เดือน)</label><input type="number" id="bl-validity" min="1" max="120" value="${esc(BL.validity)}"></div></div>
      <div class="field"><label class="lbl" for="bl-note">หมายเหตุ</label><input id="bl-note" value="${esc(BL.note)}" maxlength="300"></div>`,certOk&&!!BL.date);
  const s3=sfSec(3,'ผลรายคน','ผลอบรม วันหมดอายุ และรูปหน้าบัตร · เฉพาะคนที่ "ผ่าน" จะได้ใบรับรอง',BL.sel.size?`<div class="scroll-x plain"><table class="list sf-table sfr-blt"><thead><tr><th>ชื่อ</th><th>ตรวจสุขภาพ</th><th>ผลอบรม</th><th>บัตรหมดอายุ</th><th>ออกบัตรแล้ว</th><th>รูปหน้าบัตร</th></tr></thead><tbody>
      ${[...BL.sel].map(c=>{const r=blRow(c);const sel=(k,opts,v)=>`<select data-bl-row="${esc(c)}" data-k="${k}" aria-label="${esc(empName(c))}">${opts.map(([o,l])=>`<option value="${o}"${v===o?' selected':''}>${l}</option>`).join('')}</select>`;
        return `<tr><td data-l="ชื่อ"><b>${esc(empName(c))}</b><span class="sub">${esc(c)}</span></td><td data-l="ตรวจสุขภาพ">${sel('health',[['na','ไม่ต้องตรวจ'],['passed','ผ่าน'],['failed','ไม่ผ่าน'],['pending','รอผล']],r.health)}</td>
          <td data-l="ผลอบรม">${sel('result',[['passed','ผ่าน'],['failed','ไม่ผ่าน'],['no_show','ไม่มา'],['pending','รอผล']],r.result)}</td>
          <td data-l="บัตรหมดอายุ"><input type="date" data-bl-row="${esc(c)}" data-k="expiry" value="${esc(r.expiry)}" aria-label="บัตรหมดอายุ ${esc(empName(c))}"></td><td data-l="ออกบัตรแล้ว"><input type="checkbox" data-bl-row="${esc(c)}" data-k="card"${r.card?' checked':''} aria-label="ออกบัตรแล้ว"></td>
          <td data-l="รูปหน้าบัตร">${r.photo?`<span class="sf-file">📎 ${esc(r.photo.name)} <button type="button" class="lnk" data-bl-unphoto="${esc(c)}">ลบ</button></span>`:`<label class="sf-attach">+ รูป<input type="file" accept="image/*" class="sr-only" data-bl-photo="${esc(c)}"></label>`}</td></tr>`}).join('')}
      </tbody></table></div><button type="button" class="lnk" data-sf="bl-allpass">ตั้งทุกคนเป็น "ผ่าน"</button>`:'<p class="hint">เลือกผู้เข้าอบรมในข้อ 1 ก่อน</p>',false);
  const miss=[!BL.sel.size&&'เลือกผู้เข้าอบรม',!BL.date&&'วันที่อบรม',!certOk&&(BL.free?'ชื่อพื้นที่':!BL.cert?'ประเภทใบรับรอง':'พื้นที่ที่ได้บัตร')].filter(Boolean);
  sfPut(head,`<div class="sfr-form sfr-bl">${s1}${s2}${s3}
    ${BL.err?`<p class="form-err">${esc(BL.err)}</p>`:''}
    <div class="sfr-bar2">${isReadOnly()?`<span class="hint">${esc(SF_RO_MSG)}</span>`:''}<span class="sfr-miss">${miss.length?`ยังขาด: ${esc(miss.join(' · '))}`:`<b class="ok">✓ พร้อมบันทึก</b> · ${BL.sel.size} คน`}</span><span class="grow"></span><button type="button" class="btn" data-sf="bl-reset">ล้างฟอร์ม</button><button type="button" class="btn primary" data-sf="bl-submit"${can?'':' disabled'}>${BL.busy?'กำลังบันทึก…':'บันทึก'}</button></div></div>`);
}
function blRedrawPeople(){const el=$('#blPeople');if(el)el.innerHTML=sfPeopleList(BL.sel,BL.q,'bl-emp')}
async function blSubmit(){
  if(!sfGuard()||BL.busy)return;
  const issues=blIssues();
  if(!issues&&!confirm('รายการนี้จะยังไม่มีใบรับรองออกให้\n\n'+(BL.free?'เพราะพื้นที่นี้ยังไม่ได้ลงทะเบียนในระบบ (พิมพ์เป็นข้อความอิสระ) — การเพิ่มพื้นที่เป็นสิทธิ์ของเจ้าหน้าที่ความปลอดภัย ':'เพราะยังไม่ได้เลือกประเภทใบรับรอง ')+'ประวัติการอบรมจะถูกบันทึกไว้ครบ แล้วให้เจ้าหน้าที่ออกใบรับรองย้อนหลังให้ทีหลังได้\n\nกด OK เพื่อบันทึกต่อไป'))return;
  BL.busy=true;BL.err='';drawBacklog();
  try{
    const general=blGeneral();const areas=[...BL.areas];const rows=[...BL.sel].map(c=>({c,r:blRow(c)}));
    const {data:rq,error}=await sfDb().from('training_requests').insert({dept_id:DEPT(),area_id:BL.free||general?null:areas[0]||null,requested_area_name:BL.free?BL.areaText.trim():null,
      cert_type_id:BL.cert||null,request_type:'new',training_date:BL.date,note:['[บันทึกย้อนหลัง]',BL.note.trim()].filter(Boolean).join(' '),status:'completed'}).select('id,request_no,requested_at').single();
    if(error)throw error;
    {const {error:e2}=await sfDb().from('request_people').insert(rows.map(({c,r})=>({request_id:rq.id,emp_code:c,health_status:r.health,result:r.result,expiry_override:r.expiry||null,card_issued:r.card})));if(e2)throw e2}
    let issued=0;
    if(issues){
      const passed=rows.filter(x=>x.r.result==='passed');
      const certs=general?passed.map(({c,r})=>({emp_code:c,cert_type_id:BL.cert,area_id:null,issued_date:BL.date,expiry_date:r.expiry||null,card_issued:r.card}))
        :passed.flatMap(({c,r})=>areas.map(a=>({emp_code:c,cert_type_id:BL.cert,area_id:a,issued_date:BL.date,expiry_date:r.expiry||null,card_issued:r.card})));
      if(certs.length){const {error:e3}=await sfDb().from('certificates').insert(certs);if(e3)throw e3}
      issued=certs.length;
    }
    const failedPhotos=[];
    for(const {c,r} of rows){if(!r.photo)continue;
      try{const ext=(r.photo.name.split('.').pop()||'jpg').replace(/[^A-Za-z0-9]/g,'')||'jpg';const path=`${c}/${uuid()}-idcard.${ext}`;
        const up=await sb.storage.from('safety-docs').upload(path,r.photo);if(up.error)throw up.error;
        const ins=await sfDb().from('attachments').insert({emp_code:c,request_id:rq.id,kind:'id_card_photo',storage_path:path,note:r.photo.name});if(ins.error)throw ins.error}
      catch(e){failedPhotos.push(empName(c))}}
    BL.done={id:rq.id,request_no:rq.request_no,requested_at:rq.requested_at,issued,failedPhotos};loadSafety(true);sfLoad('reqs',loadReqs,true);
  }catch(err){BL.err=(err&&err.message)||String(err)}
  finally{BL.busy=false;drawBacklog()}
}

/* =================== events =================== */
document.addEventListener('change',e=>{const t=e.target;const d=t.dataset||{};
  /* ขออบรม */
  if(d.rfEmp){t.checked?RF.sel.add(d.rfEmp):RF.sel.delete(d.rfEmp);drawRF();rfLoadStored();return}
  if(t.id==='rf-area'){RF.area=t.value;rfLoadArea();return}
  if(t.id==='rf-newArea'){RF.newArea=t.value;drawRF();return}
  if(t.name==='rf-cert'){RF.cert=t.value;drawRF();return}
  if(t.name==='rf-type'){RF.type=t.value;drawRF();return}
  if(t.name==='rf-session'){RF.session=t.value;return}
  if(d.rfFile&&t.files&&t.files[0]){RF.files.set(d.rfFile,t.files[0]);drawRF();return}
  if(d.rfFileall&&t.files&&t.files[0]){const doc=RF.docs.find(x=>x.id===d.rfFileall);const m=doc&&rfMode(doc);
    if(doc)RF.sel.forEach(c=>{const st=m==='person_stored'&&doc.doc_type_id?RF.stored.get(`${c}|${doc.doc_type_id}`):null;if(attState(st)!=='ok')RF.files.set(rfKey(doc.id,c),t.files[0])});drawRF();return}
  /* บันทึกย้อนหลัง */
  if(d.blEmp){t.checked?BL.sel.add(d.blEmp):BL.sel.delete(d.blEmp);drawBacklog();return}
  if(t.id==='bl-free'){BL.free=t.checked;drawBacklog();return}
  if(t.id==='bl-cert'){BL.cert=t.value;BL.areas=new Set();const ty=blType();BL.validity=ty&&ty.validity_months||12;BL.rows.forEach(r=>{r.expiry=sfAddMonths(BL.date,BL.validity)});drawBacklog();return}
  if(d.blArea){t.checked?BL.areas.add(d.blArea):BL.areas.delete(d.blArea);drawBacklog();return}
  if(t.id==='bl-date'||t.id==='bl-validity'){if(t.id==='bl-date')BL.date=t.value;else BL.validity=Number(t.value)||12;BL.rows.forEach(r=>{r.expiry=sfAddMonths(BL.date,BL.validity)});drawBacklog();return}
  if(d.blRow){const r=blRow(d.blRow);r[d.k]=t.type==='checkbox'?t.checked:t.value;return}
  if(d.blPhoto&&t.files&&t.files[0]){blRow(d.blPhoto).photo=t.files[0];drawBacklog();return}
});
document.addEventListener('input',e=>{const t=e.target;
  const txt={'rf-newArea':'newArea','rf-cName':'cName','rf-cTel':'cTel','rf-cMail':'cMail','rf-note':'note','rf-date':'date','rf-health':'health','rf-work':'work'}[t.id];
  if(txt){RF[txt]=t.value;if(t.id==='rf-newArea'){const b=document.querySelector('[data-sf="rf-submit"]');if(b)b.disabled=!(RF.sel.size&&RF.newArea.trim())}return}
  if(t.id==='rf-q'){RF.q=t.value;rfRedrawPeople();return}
  if(t.id==='bl-q'){BL.q=t.value;blRedrawPeople();return}
  if(t.id==='bl-areaText'){BL.areaText=t.value;const b=document.querySelector('[data-sf="bl-submit"]');if(b)b.disabled=!(BL.sel.size&&BL.date&&BL.areaText.trim());return}
  if(t.id==='bl-note'){BL.note=t.value}
});
document.addEventListener('click',e=>{
  const un=e.target.closest('[data-rf-unsel]');if(un){RF.sel.delete(un.dataset.rfUnsel);drawRF();return}
  const uf=e.target.closest('[data-rf-unfile]');if(uf){RF.files.delete(uf.dataset.rfUnfile);drawRF();return}
  const up=e.target.closest('[data-bl-unphoto]');if(up){blRow(up.dataset.blUnphoto).photo=null;drawBacklog();return}
  const bu=e.target.closest('[data-bl-unsel]');if(bu){BL.sel.delete(bu.dataset.blUnsel);drawBacklog();return}
  const a=e.target.closest('[data-sf]');if(!a)return;
  switch(a.dataset.sf){
    case 'request':openRequestForm();break;
    case 'rf-clear':RF.sel.clear();drawRF();break;
    case 'rf-need':rfNeed().forEach(c=>RF.sel.add(c));drawRF();rfLoadStored();break;
    case 'rf-submit':rfSubmit();break;
    case 'bl-submit':blSubmit();break;
    case 'bl-reset':case 'bl-next':blReset();drawBacklog();break;
    case 'bl-allpass':BL.sel.forEach(c=>{blRow(c).result='passed'});drawBacklog();break;
  }
});
