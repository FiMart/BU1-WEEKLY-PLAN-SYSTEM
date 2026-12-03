'use strict';
/* BU1 Weekly Plan · Lab (ISO 9001 stage 3; user, 29 Nov 2026: "เริ่มทำ" on three ideas — บอร์ดติดตามเครื่องใน Lab ราย JOB No. · ติดตามกำหนดส่ง
   Report / Certificate · ทะเบียนเครื่องมือมาตรฐาน + วันหมดอายุสอบเทียบ). Chose: a meter's stage comes from its QC Check Sheet (FLS-F-161) and can
   also be moved by hand · the report is due 7 working days (Mon–Fri without holidays) after Cal is done · the standards register is this
   app's own (app_settings), seeded once from the old app's equipment table if wanted · plans pick the standards they use, expired ones warn
   (never block).
   Meters = items of accepted requests (S.jobs) with a Tag that are lab work: an In-house request, or a meter with a Lab / JOB No. / QC sheet /
   lab row. Stages LAB_STAGES map to QC sections (all of a stage's sections confirmed = done at the last one's time); a hand mark wins.
   collection "lab" ↔ app_settings "bu1wp_lab:<itemId>" = {jobId, itemId, steps:{<stage>:{at, by}}, updatedAt/By}
   collection "std" ↔ app_settings "bu1wp_std:<id>" = {code, name, kind, model, sn, range, provider, certNo, calDate, due, active, remark, src, history}
   plans: task.stdIds ↔ data.bu1wp.stdIds (the standards used). Settings S.cfg.lab = {repDays 7, stdWarn 30}. */
S.lab=[];S.labReady=false;S.std=[];S.stdReady=false;
S.lb={tab:'board',q:'',line:'',show:'open',std:'',repf:'open',k:''};
const LAB_STAGES=[
  {id:'recv',th:'รับเครื่อง',col:'รอรับเครื่อง',qc:['s1']},
  {id:'cfgb',th:'Config ก่อน',col:'Config ก่อน',qc:['s2']},
  {id:'cal',th:'Cal',col:'Cal',qc:['s3','s4','s5']},
  {id:'cfga',th:'Config หลัง',col:'Config หลัง · Cleaning',qc:['s6','s7','s8']},
  {id:'rep',th:'ออก Report',col:'ออก Report',qc:['s9']},
  {id:'ret',th:'ส่งคืน',col:'รอส่งคืน',qc:['s10']}];
const LAB_DONE_COL='ส่งคืนแล้ว';
const STD_KINDS=['Flow','Pressure','Temperature','Electrical','Mass / Weight','Dimension','อื่นๆ'];
const labCfg=()=>Object.assign({repDays:7,stdWarn:30},(S.cfg&&S.cfg.lab)||{});
const labCan=()=>can('status');const stdCan=()=>can('master');

/* ---------- days ---------- */
const labWork=d=>{const w=d.getDay();return w>0&&w<6&&!holidayOf(ymd(d))};
/* the day n working days after the day of iso (the report's due date, YYYY-MM-DD) */
function labAddWork(iso,n){let d=new Date(iso);if(isNaN(d))return '';d=new Date(d.getFullYear(),d.getMonth(),d.getDate());let k=0;while(k<n){d=addDays(d,1);if(labWork(d))k++}return ymd(d)}
const labDays=(a,b)=>{const x=new Date(a),y=b?new Date(b):new Date();return isNaN(x)?0:Math.max(0,(y-x)/864e5)};
const labD=iso=>{const d=new Date(iso);return isNaN(d)?'':`${fmtShort(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`};

/* ---------- meters and their stages ---------- */
function labMeters(){
  const qc=new Map();(S.checks||[]).forEach(c=>{if(c.form==='qc'&&c.itemId&&c.state!=='rejected'){const o=qc.get(c.itemId);if(!o||String(c.createdAt||'')>String(o.createdAt||''))qc.set(c.itemId,c)}});
  const rows=new Map((S.lab||[]).map(r=>[r.id,r]));const out=[];
  (S.jobs||[]).forEach(j=>{if(j.state!=='accepted')return;(j.items||[]).forEach((it,i)=>{if(!String(it.tag||'').trim())return;
    const c=qc.get(it.id),r=rows.get(it.id);if(!(jbSvcHas(j,'inhouse')||it.lab||it.jobNo||c||r))return;out.push(labState({j,it,i,c,r}))})});
  return out;
}
function labState(m){
  const st={};
  LAB_STAGES.forEach(s=>{const man=m.r&&m.r.steps&&m.r.steps[s.id];let o={at:'',by:'',src:''};
    if(man&&man.at)o={at:man.at,by:man.by||'',src:'man'};
    else if(m.c){const ss=s.qc.map(k=>(m.c.steps||{})[k]);if(ss.every(x=>x&&x.at)){const l=ss.reduce((a,x)=>x.at>a.at?x:a);o={at:l.at,by:l.by||'',src:'qc'}}}
    st[s.id]=o});
  let last=-1;LAB_STAGES.forEach((s,i)=>{if(st[s.id].at)last=i});
  const since=last>=0?st[LAB_STAGES[last].id].at:(m.j.acceptedAt||m.j.bookedAt||'');
  const due=st.cal.at?labAddWork(st.cal.at,labCfg().repDays):'';
  return Object.assign(m,{st,cur:last+1,since,stay:labDays(since),due,flow:labRepFlow(due,st.rep.at),turn:st.recv.at&&st.ret.at?labDays(st.recv.at,st.ret.at):null});
}
/* the report: Timely when issued by its due day, Delay after it (or still not issued past it), else On Process */
function labRepFlow(due,repAt){if(!due)return null;const td=ymd(new Date());
  if(repAt){const d=ymd(new Date(repAt));return d<=due?['timely',`ออก Report ${fmtDay(d)} · ทันกำหนด`]:['delay',`ออก Report ${fmtDay(d)} · ช้ากว่ากำหนด ${fmtDay(due)}`]}
  return td>due?['delay',`เลยกำหนดส่ง ${fmtDay(due)} แล้ว`]:['process',`กำหนดส่ง ${fmtDay(due)}`]}
const labName=m=>m.it.jobNo||m.it.tag;
const labMatch=m=>{const q=norm(S.lb.q);const ln=S.lb.line;
  return (!ln||jbItemKind(m.it,m.j)===ln)&&(!q||norm([m.it.jobNo,m.it.tag,m.it.type,m.j.customer,m.j.planNo,m.j.jobNo,m.it.plant].join(' ')).includes(q))};

/* ---------- writes ---------- */
async function labMark(itemId,stage,on){
  if(!labCan()){toast('บัญชีนี้เลื่อนขั้นเครื่องไม่ได้');return}
  const m=labMeters().find(x=>x.it.id===itemId);if(!m)return;
  if(on&&stage==='recv'){await labMarkMany([m],'recv');return}/* v4.84.0: receiving needs its photos */
  const r=(S.lab||[]).find(x=>x.id===itemId)||{jobId:m.j.id,itemId,steps:{}};const steps=Object.assign({},r.steps||{});
  const now=new Date().toISOString();if(on)steps[stage]={at:now,by:S.me||null};else delete steps[stage];
  const data=Object.assign({},r,{jobId:m.j.id,itemId,steps},meta());delete data.id;
  if(on&&stage==='cal'&&!(data.calWho&&staffById(data.calWho))){const w=labMe();if(w){data.calWho=w;data.calWhoAt=now;data.calWhoBy=S.me||null}}
  try{await Store.set('lab',itemId,data);if(typeof LBC!=='undefined')LBC.v=null;
    const s=LAB_STAGES.find(x=>x.id===stage);toast(on?`${labName(m)} · ${s.th} แล้ว`:`${labName(m)} · ยกเลิก ${s.th}`)}
  catch(e){toast(errText(e));noteWriteError(e)}
}

/* ---------- page ---------- */
/* ---------- many meters at once (v4.75.0, user 2 Dec 2026: "ถ้า 1 ใบคำร้องมี flow meter หรือ instrument มากกว่า 10 ตัว จะทำยังไงให้ ทีม lab
   ที่คอยติดตามผล calibration ใช้งานระบบได้สะดวก" → "ทำ 1 + 2 + 3 + 4 + 5 ไปเลย": board by request · the request's meter × stage table ·
   several meters / the whole request at once + QC for every meter · scan mode · the request shows the lab progress + a ready-to-return notice).
   Marking a stage also marks the earlier stages not done yet (same time) — "the meter has reached this stage". The lab row may hold
   result 'pass' | 'fail' (+ resultAt / resultBy): the lab's own Pass / Fail of the meter (same app_settings row bu1wp_lab:<itemId>). */
async function labPut(m,fn){
  const r=(S.lab||[]).find(x=>x.id===m.it.id)||{jobId:m.j.id,itemId:m.it.id,steps:{}};
  const data=Object.assign({},r,{jobId:m.j.id,itemId:m.it.id,steps:Object.assign({},r.steps||{})},meta());delete data.id;fn(data);
  await Store.set('lab',m.it.id,data);
  /* shown at once (the live read confirms it) */
  if(Array.isArray(S.lab)){const x=S.lab.find(y=>y.id===m.it.id);if(x)Object.assign(x,data);else S.lab.push(Object.assign({id:m.it.id},data))}
  LBC.v=null;
}
/* the stages a meter still needs up to and including stage id (none = it is there already) */
function labUpTo(m,stage){const i=LAB_STAGES.findIndex(s=>s.id===stage);return i<0?[]:LAB_STAGES.slice(0,i+1).filter(s=>!m.st[s.id].at).map(s=>s.id)}
async function labMarkMany(ms,stage,quiet,who,ph){
  if(!labCan()){toast('บัญชีนี้เลื่อนขั้นเครื่องไม่ได้');return 0}
  /* v4.84.0: a meter that gets "รับเครื่อง" now must have receiving photos — one set for every meter received together (ph = photo ids
     already taken, e.g. the scan round's; else asked here). Cancelled = nothing is marked. */
  if(ph===undefined){const np=labNeedPh(ms,stage);if(np.length){ph=await labPhAsk(np);if(!ph){if(!quiet)toast('ยังไม่ได้บันทึกรับเครื่อง · ต้องมีรูปรับเครื่องอย่างน้อย 1 รูป');return 0}}}
  const s=LAB_STAGES.find(x=>x.id===stage);let n=0,fail=0;const now=new Date().toISOString();const w=who||labMe();
  for(const m of ms){const need=labUpTo(m,stage);if(!need.length)continue;
    if(need.includes('recv')&&!labPhOf(m.it.id).length&&!(ph&&ph.length)){fail++;continue}
    try{await labPut(m,d=>{need.forEach(k=>{d.steps[k]={at:now,by:S.me||null}});
      if(need.includes('recv')&&ph&&ph.length){d.recvPh=[...new Set(asArr(d.recvPh).concat(ph))];d.recvPhAt=now;d.recvPhBy=S.me||null}
      /* Cal done now: the person responsible, when none was given before */
      if(need.includes('cal')&&!(d.calWho&&staffById(d.calWho))&&w){d.calWho=w;d.calWhoAt=now;d.calWhoBy=S.me||null}});n++}catch(e){fail++;noteWriteError(e)}}
  if(!quiet)toast(fail?`${s.th}: บันทึกได้ ${n} เครื่อง · ไม่สำเร็จ ${fail}`:n?`${s.th} แล้ว ${n} เครื่อง`:`ทุกเครื่องที่เลือกผ่านขั้น ${s.th} แล้ว`);
  render();return n;
}
async function labSetResult(itemId,v){
  if(!labCan())return;const m=labMetersC().find(x=>x.it.id===itemId);if(!m)return;
  try{await labPut(m,d=>{d.result=v==='pass'||v==='fail'?v:'';d.resultAt=new Date().toISOString();d.resultBy=S.me||null});toast(`${labName(m)} · ผล ${v?v.toUpperCase():'—'}`);render()}
  catch(e){toast(errText(e));noteWriteError(e)}
}
const labRes=m=>(m.r&&m.r.result)||'';
/* ---------- รูปรับเครื่อง (v4.84.0, user 3 Dec 2026: "หน้า lab เวลารับเครื่องให้เพิ่มระบบการถ่ายหรืออัปโหลดรูปว่ารับเครื่องมาเรียบร้อยแล้ว";
   chose required · one set of photos shared by the meters received together · shown on the Lab card, the request's tracking table, the
   request form and the ISO history). Photos = the plan photos' store (photos/<id> ↔ app_settings bu1wp_photo:<id>, shrunk JPEG ≤ 230 kB,
   + src 'lab', jobId); the lab row (own entity bu1wp_lab:<itemId>) lists them in recvPh [ids] + recvPhAt / recvPhBy. Only a hand
   "รับเครื่อง" in the Lab page asks; a stage that comes from the QC Check Sheet does not. ---------- */
const LB_PH_MAX=8;
const labRow=itemId=>(S.lab||[]).find(x=>x.id===itemId)||null;
const labPhOf=itemId=>asArr((labRow(itemId)||{}).recvPh);
const labNeedPh=(ms,stage)=>ms.filter(m=>labUpTo(m,stage).includes('recv')&&!labPhOf(m.it.id).length);
const LPH={items:[],res:null,ms:[],note:'',busy:false};
function labPhAsk(ms,note){
  return new Promise(res=>{if(LPH.res)LPH.res(null);LPH.res=res;LPH.items=[];LPH.ms=ms;LPH.note=note||'';LPH.busy=false;
    let d=$('#lbPhDlg');
    if(!d){d=document.createElement('dialog');d.id='lbPhDlg';d.className='lph-dlg';d.setAttribute('aria-labelledby','lphT');document.body.appendChild(d);
      /* no 'close' listener: it fires later, after a next labPhAsk may already be waiting — cancel / Esc / save resolve themselves */
      d.addEventListener('cancel',e=>{if(LPH.busy){e.preventDefault();return}const r=LPH.res;LPH.res=null;if(r)r(null)});/* Esc */
      d.addEventListener('click',e=>{const t=e.target;if(LPH.busy)return;
        if(t===d||t.closest('[data-lph-cancel]')){const r=LPH.res;LPH.res=null;LPH.items=[];d.close();if(r)r(null);return}
        const x=t.closest('[data-lph-x]');if(x){LPH.items.splice(Number(x.dataset.lphX),1);labPhDraw();return}
        if(t.closest('[data-lph-ok]'))labPhSave()});
      d.addEventListener('change',e=>{if(e.target.matches('[data-lph-in]')){labPhFiles(e.target.files);e.target.value=''}});
      d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('drag')});d.addEventListener('dragleave',()=>d.classList.remove('drag'));
      d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('drag');if(e.dataTransfer)labPhFiles(e.dataTransfer.files)});
      d.addEventListener('paste',e=>{const f=[...((e.clipboardData&&e.clipboardData.files)||[])];if(f.length){e.preventDefault();labPhFiles(f)}})}
    labPhDraw();if(!d.open)d.showModal();
  });
}
async function labPhFiles(files){
  const imgs=[...(files||[])].filter(f=>f&&(/^image\//.test(f.type||'')||/\.(jpe?g|png|gif|webp|bmp|heic)$/i.test(f.name||'')));
  if(!imgs.length){toast('เลือกไฟล์รูปภาพ (JPG หรือ PNG)');return}
  const room=LB_PH_MAX-LPH.items.length;if(room<=0){toast(`แนบได้สูงสุด ${LB_PH_MAX} รูป`);return}
  LPH.busy=true;labPhDraw();let bad=0;
  for(const f of imgs.slice(0,room)){try{const r=await compressImage(f);LPH.items.push({id:newId('lph'),data:r.data,w:r.w,h:r.h,name:String(f.name||'photo').slice(0,80)})}catch(e){bad++}}
  LPH.busy=false;labPhDraw();
  if(bad)toast(`เปิดรูปไม่ได้ ${bad} ไฟล์ ใช้ไฟล์ JPG หรือ PNG (รูป HEIC จาก iPhone ให้แชร์เป็น JPG ก่อน)`);else if(imgs.length>room)toast(`แนบได้สูงสุด ${LB_PH_MAX} รูป`);
}
function labPhDraw(){
  const d=$('#lbPhDlg');if(!d)return;const ms=LPH.ms;const n=ms.length;const k=LPH.items.length;const add=LPH.note==='add';
  const names=ms.slice(0,8).map(m=>`<li><b class="mono">${esc(labName(m))}</b>${m.it.jobNo?` <small>${esc(m.it.tag||'')}</small>`:''}</li>`).join('')+(n>8?`<li class="more">และอีก ${n-8} เครื่อง</li>`:'');
  d.innerHTML=`<div class="lph-wrap"><header><div><h2 id="lphT">📷 ${add?'เพิ่มรูปรับเครื่อง':'ถ่ายรูปรับเครื่อง'}</h2>
      <p>${add?'เพิ่มรูปให้เครื่องนี้':`ต้องมีรูปอย่างน้อย 1 รูปก่อนบันทึก "รับเครื่อง"${n>1?` · รูปชุดนี้ใช้ร่วมกันทั้ง ${n} เครื่องที่รับพร้อมกัน`:''}`}${LPH.note&&!add?' · '+esc(LPH.note):''}</p></div>
      <button type="button" class="icon-btn" data-lph-cancel aria-label="ปิด"${LPH.busy?' disabled':''}>✕</button></header>
    <ul class="lph-ms">${names}</ul>
    <div class="lph-btns"><label class="btn primary lph-pick">${CAM_ICON} ถ่ายรูป<input type="file" accept="image/*" capture="environment" class="sr-only" data-lph-in${LPH.busy||k>=LB_PH_MAX?' disabled':''}></label>
      <label class="btn lph-pick">🖼 เลือกรูป / อัปโหลด<input type="file" accept="image/*" multiple class="sr-only" data-lph-in${LPH.busy||k>=LB_PH_MAX?' disabled':''}></label>
      <span class="hint">หรือลากรูปมาวาง / วางจากคลิปบอร์ด · สูงสุด ${LB_PH_MAX} รูป</span></div>
    <div class="lph-grid">${k?LPH.items.map((p,i)=>`<figure><img src="${p.data}" alt="รูปรับเครื่องที่ ${i+1}"><button type="button" class="ph-x" data-lph-x="${i}" aria-label="เอารูปที่ ${i+1} ออก"${LPH.busy?' disabled':''}>×</button></figure>`).join('')
      :`<p class="lph-empty">${LPH.busy?'กำลังย่อรูป…':'ยังไม่มีรูป · ถ่ายให้เห็นตัวเครื่อง TAG / ป้ายชื่อ และสภาพเครื่องตอนรับ'}</p>`}</div>
    <footer class="confirm-act"><button type="button" class="btn" data-lph-cancel${LPH.busy?' disabled':''}>ยกเลิก</button>
      <button type="button" class="btn primary" data-lph-ok${!k||LPH.busy?' disabled':''}>${LPH.busy&&k?'กำลังบันทึก…':add?`บันทึกรูป (${k})`:`ยืนยันรับเครื่อง ${n} เครื่อง${k?` · ${k} รูป`:''}`}</button></footer></div>`;
}
async function labPhSave(){
  if(!LPH.items.length||LPH.busy)return;LPH.busy=true;labPhDraw();const now=new Date().toISOString();const jobId=(LPH.ms[0]&&LPH.ms[0].j.id)||'';const ids=[];
  try{for(const p of LPH.items){await Store.set('photos',p.id,{data:p.data,w:p.w,h:p.h,name:p.name,createdAt:now,by:S.me||null,src:'lab',jobId});photoCache.set(p.id,p.data);ids.push(p.id)}}
  catch(e){LPH.busy=false;labPhDraw();toast('บันทึกรูปไม่สำเร็จ: '+errText(e));noteWriteError(e);if(ids.length)labPhDrop(ids,new Set());return}
  const r=LPH.res;LPH.res=null;LPH.busy=false;const d=$('#lbPhDlg');if(d)d.close();if(r)r(ids);
}
/* photo docs no lab row refers to any more (skip = lab row ids being deleted) are removed */
async function labPhDrop(ids,skip){
  const used=new Set();(S.lab||[]).forEach(r=>{if(!(skip&&skip.has(r.id)))asArr(r.recvPh).forEach(x=>used.add(x))});
  for(const id of ids){if(used.has(id))continue;try{await Store.del('photos',id);photoCache.delete(id)}catch(e){}}
}
/* more photos for one meter already received (also meters received before v4.84.0) */
async function labPhAdd(itemId){
  if(!labCan())return;const m=labMetersC().find(x=>x.it.id===itemId);if(!m)return;
  if(labPhOf(itemId).length>=LB_PH_MAX){toast(`เครื่องนี้มีรูปครบ ${LB_PH_MAX} รูปแล้ว · ลบรูปเดิมก่อน`);return}
  const ids=await labPhAsk([m],'add');if(!ids)return;const now=new Date().toISOString();
  try{await labPut(m,d=>{d.recvPh=[...new Set(asArr(d.recvPh).concat(ids))];d.recvPhAt=now;d.recvPhBy=S.me||null});toast(`${labName(m)} · เพิ่มรูปรับเครื่อง ${ids.length} รูป`);labPhRedraw()}
  catch(e){toast(errText(e));noteWriteError(e)}
}
async function labPhDel(itemId,id){
  if(!labCan())return;const m=labMetersC().find(x=>x.it.id===itemId);if(!m)return;const left=labPhOf(itemId).filter(x=>x!==id);
  if(!left.length){toast('ต้องเหลือรูปรับเครื่องอย่างน้อย 1 รูป · เพิ่มรูปใหม่ก่อนแล้วค่อยลบรูปนี้');return}
  if(!await askConfirm('ลบรูปนี้ออกจากเครื่องนี้?',`${labName(m)} · เหลือ ${left.length} รูป`,'ลบรูป'))return;
  try{await labPut(m,d=>{d.recvPh=asArr(d.recvPh).filter(x=>x!==id)});await labPhDrop([id]);toast('ลบรูปแล้ว');LPV.i=Math.min(LPV.i,left.length-1);labPhRedraw()}
  catch(e){toast(errText(e));noteWriteError(e)}
}
function labPhRedraw(){if($('#lbPhView')&&$('#lbPhView').open)labPhViewDraw();if(typeof LBM!=='undefined'&&LBM.job)labReqDraw();if(S.view==='lab')render();
  if(typeof jbItemsRedraw==='function'&&$('#jbDlg')&&$('#jbDlg').open){try{jbItemsRedraw()}catch(e){}}}
/* thumbnails: <img data-lbph="id"> filled from the cache, else read once (several images of one photo share the read) */
const LPH_GET=new Map();let lphT=0;
function labPhFillSoon(){clearTimeout(lphT);lphT=setTimeout(labPhFill,40)}
function labPhFill(){
  document.querySelectorAll('img[data-lbph]:not([src])').forEach(img=>{const id=img.dataset.lbph;const c=photoCache.get(id);if(c){img.src=c;return}
    if(!LPH_GET.has(id))LPH_GET.set(id,Store.get('photos',id).then(d=>{const v=d&&d.data||'';if(v)photoCache.set(id,v);return v}).catch(()=>''));
    LPH_GET.get(id).then(v=>{document.querySelectorAll(`img[data-lbph="${CSS.escape(id)}"]:not([src])`).forEach(x=>{if(v)x.src=v;else{x.alt='ไม่พบรูป';x.classList.add('miss');x.removeAttribute('data-lbph')}});if(!v)LPH_GET.delete(id)})});
}
const labPhImg=(id,alt)=>{const c=photoCache.get(id);return `<img data-lbph="${esc(id)}"${c?` src="${c}"`:''} alt="${esc(alt||'รูปรับเครื่อง')}" loading="lazy">`};
/* the strip on a Lab card / in the request form: up to `max` thumbnails + "+n", each opens the viewer */
function labPhStrip(itemId,max,addBtn){
  const ids=labPhOf(itemId);labPhFillSoon();
  const th=ids.slice(0,max).map((id,i)=>`<button type="button" class="lph-t" data-lph-view="${esc(itemId)}|${i}" aria-label="ดูรูปรับเครื่องที่ ${i+1}">${labPhImg(id)}${i===max-1&&ids.length>max?`<b>+${ids.length-max}</b>`:''}</button>`).join('');
  const add=addBtn&&labCan()&&ids.length<LB_PH_MAX?`<button type="button" class="lph-add" data-lph-add="${esc(itemId)}" title="ถ่าย / อัปโหลดรูปรับเครื่องเพิ่ม" aria-label="เพิ่มรูปรับเครื่อง">${ids.length?'+':'📷 เพิ่มรูป'}</button>`:'';
  return ids.length?`<div class="lph-strip" title="รูปรับเครื่อง ${ids.length} รูป">${th}${add}</div>`:`<div class="lph-strip none"><span>ยังไม่มีรูปรับเครื่อง</span>${add}</div>`;
}
/* the request form's meter row (jobs.js): photos once the meter is received */
function labPhJobHtml(itemId){
  const r=labRow(itemId);const ids=asArr(r&&r.recvPh);const rv=r&&r.steps&&r.steps.recv;if(!ids.length&&!(rv&&rv.at))return '';
  return `<div class="lph-job w2"><span>รูปรับเครื่อง (Lab)${rv&&rv.at?` · รับเมื่อ ${esc(labD(rv.at))}${rv.by?' โดย '+esc(String(rv.by).split('@')[0]):''}`:''}</span>${labPhStrip(itemId,LB_PH_MAX,false)}</div>`;
}
const labPhCount=itemId=>labPhOf(itemId).length;
/* the request's tracking table: 📷 n under the รับเครื่อง tick (opens the photos), "📷 +" when received without photos */
function labPhMini(m,ed){const n=labPhCount(m.it.id);if(!m.st.recv.at)return '';
  return n?`<button type="button" class="lph-mini" data-lph-view="${esc(m.it.id)}|0" title="รูปรับเครื่อง ${n} รูป">📷 ${n}</button>`
    :ed?`<button type="button" class="lph-mini none" data-lph-add="${esc(m.it.id)}" title="ยังไม่มีรูปรับเครื่อง · ถ่าย / อัปโหลด">📷 +</button>`:'<span class="lph-mini none" title="ยังไม่มีรูปรับเครื่อง">📷 0</span>'}
/* the viewer (#lbPhView): big photo, ‹ ›, download, add / delete (Lab rights), the meter's ISO history */
const LPV={item:'',i:0};
function labPhView(itemId,i){
  LPV.item=itemId;LPV.i=Number(i)||0;let d=$('#lbPhView');
  if(!d){d=document.createElement('dialog');d.id='lbPhView';d.className='lpv-dlg';d.setAttribute('aria-labelledby','lpvT');document.body.appendChild(d);
    d.addEventListener('click',e=>{const t=e.target;if(t===d||t.closest('[data-lpv-close]')){d.close();return}
      const mv=t.closest('[data-lpv-mv]');if(mv){const n=labPhOf(LPV.item).length;LPV.i=(LPV.i+Number(mv.dataset.lpvMv)+n)%n;labPhViewDraw();return}
      const th=t.closest('[data-lpv-i]');if(th){LPV.i=Number(th.dataset.lpvI);labPhViewDraw();return}
      if(t.closest('[data-lpv-del]')){const id=labPhOf(LPV.item)[LPV.i];if(id)labPhDel(LPV.item,id)}});
    d.addEventListener('keydown',e=>{if(e.target.closest('input,select,textarea'))return;const n=labPhOf(LPV.item).length;if(!n)return;
      if(e.key==='ArrowRight'){LPV.i=(LPV.i+1)%n;labPhViewDraw()}else if(e.key==='ArrowLeft'){LPV.i=(LPV.i-1+n)%n;labPhViewDraw()}})}
  labPhViewDraw();if(!d.open)d.showModal();
}
function labPhViewDraw(){
  const d=$('#lbPhView');if(!d)return;const ids=labPhOf(LPV.item);const r=labRow(LPV.item)||{};const m=labMetersC().find(x=>x.it.id===LPV.item);
  if(LPV.i>=ids.length)LPV.i=Math.max(0,ids.length-1);const id=ids[LPV.i];const rv=(r.steps||{}).recv;const ed=labCan();const name=m?labName(m):LPV.item;
  labPhFillSoon();
  d.innerHTML=`<div class="lpv-wrap"><header><div><h2 id="lpvT">รูปรับเครื่อง · <span class="mono">${esc(name)}</span></h2>
      <p>${esc([m&&m.it.jobNo?m.it.tag:'',m?jbNo(m.j)+' · '+(m.j.customer||''):'',rv&&rv.at?`รับเครื่อง ${labD(rv.at)}${rv.by?' โดย '+String(rv.by).split('@')[0]:''}`:'ยังไม่บันทึกรับเครื่อง'].filter(Boolean).join(' · '))}</p></div>
      <button type="button" class="icon-btn" data-lpv-close aria-label="ปิด">✕</button></header>
    ${id?`<div class="lpv-big">${ids.length>1?'<button type="button" class="lpv-nav" data-lpv-mv="-1" aria-label="รูปก่อนหน้า">‹</button>':''}<figure>${labPhImg(id,`รูปรับเครื่องที่ ${LPV.i+1}`)}<figcaption>${LPV.i+1} / ${ids.length}</figcaption></figure>${ids.length>1?'<button type="button" class="lpv-nav" data-lpv-mv="1" aria-label="รูปถัดไป">›</button>':''}</div>
      ${ids.length>1?`<div class="lpv-ths">${ids.map((x,i)=>`<button type="button" class="${i===LPV.i?'on':''}" data-lpv-i="${i}" aria-label="รูปที่ ${i+1}">${labPhImg(x)}</button>`).join('')}</div>`:''}`
      :'<p class="lph-empty">ยังไม่มีรูปรับเครื่อง</p>'}
    <footer class="confirm-act">${id?`<a class="btn" id="lpvDl" download="รับเครื่อง_${esc(String(name).replace(/[^\w.-]+/g,'-'))}_${LPV.i+1}.jpg">ดาวน์โหลด</a>`:''}
      ${ed&&ids.length<LB_PH_MAX?`<button type="button" class="btn" data-lph-add="${esc(LPV.item)}">📷 เพิ่มรูป</button>`:''}${ed&&ids.length>1?'<button type="button" class="btn danger" data-lpv-del>ลบรูปนี้</button>':''}<span class="grow"></span><button type="button" class="btn primary" data-lpv-close>ปิด</button></footer>
    ${typeof isoHistoryHtml==='function'?isoHistoryHtml(r):''}</div>`;
  const dl=$('#lpvDl');if(dl&&id){const set=v=>{if(v)dl.href=v};const c=photoCache.get(id);if(c)set(c);else Store.get('photos',id).then(x=>set(x&&x.data)).catch(()=>{})}
}
document.addEventListener('click',e=>{const t=e.target;
  const v=t.closest('[data-lph-view]');if(v){e.preventDefault();const [id,i]=v.dataset.lphView.split('|');labPhView(id,i);return}
  const a=t.closest('[data-lph-add]');if(a){e.preventDefault();labPhAdd(a.dataset.lphAdd)}});
/* ---------- ผู้รับผิดชอบ Cal (v4.78.0, user 3 Dec 2026: "การ tracking ของอุปกรณ์หน้า Lab ให้เพิ่มชื่อของการ action calibration ไปด้วยว่าใคร
   รับผิดชอบเพื่อเก็บข้อมูลใน dashboard"): the lab row (own entity bu1wp_lab) holds calWho = staff id (+ calWhoAt / calWhoBy). Picked per meter
   in the request's table (or for many at once), and filled when Cal is marked and none is set yet: the person picked in the table's tools,
   else the signed-in person's staff record. Older meters: the account that marked Cal, when it is bound to a staff record (S.cfg.staffAcct). ---------- */
const labMe=()=>{try{return (typeof mrMe==='function'&&mrMe())||(typeof ntfMeStaff==='function'&&ntfMeStaff())||''}catch(e){return ''}};
function labWho(m){const r=m.r||{};if(r.calWho&&staffById(r.calWho))return r.calWho;
  const by=String((m.st&&m.st.cal&&m.st.cal.by)||'').trim().toLowerCase();if(!by||typeof mrAcct!=='function')return '';
  const A=mrAcct();return Object.keys(A).find(id=>String(A[id]||'').trim().toLowerCase()===by&&staffById(id))||''}
const labWhoName=m=>{const id=labWho(m);return id?staffName(id):''};
/* <option>s of the staff, ทีม Lab first; cur stays listed even when inactive */
function labWhoOpts(cur,none){
  const l=S.staff.filter(s=>s.active!==false||s.id===cur);const T=[['lab','ทีม Lab'],['all','All Team'],['onsite','ทีม Lab On-Site'],['','ยังไม่ตั้งทีม']];
  const g=T.map(([k,n])=>{const x=l.filter(s=>(teamOf(s)||'')===k);return x.length?`<optgroup label="${esc(n)}">${x.map(s=>`<option value="${esc(s.id)}"${s.id===cur?' selected':''}>${esc(s.name)}</option>`).join('')}</optgroup>`:''}).join('');
  return `<option value="">${esc(none||'— ยังไม่ระบุ —')}</option>${g}`}
async function labSetWho(ms,who){
  if(!labCan()){toast('บัญชีนี้แก้ผู้รับผิดชอบไม่ได้');return 0}
  const now=new Date().toISOString();let n=0,fail=0;
  for(const m of ms){if(((m.r||{}).calWho||'')===who)continue;
    try{await labPut(m,d=>{if(who){d.calWho=who;d.calWhoAt=now;d.calWhoBy=S.me||null}else{delete d.calWho;delete d.calWhoAt;delete d.calWhoBy}});n++}catch(e){fail++;noteWriteError(e)}}
  toast(fail?`ผู้รับผิดชอบ Cal: บันทึกได้ ${n} เครื่อง · ไม่สำเร็จ ${fail}`:n?`ผู้รับผิดชอบ Cal: ${who?staffName(who):'ไม่ระบุ'} · ${n} เครื่อง`:'ไม่มีอะไรเปลี่ยน');
  render();return n}
/* the Dashboard: meters whose Cal was done in from…to, per person responsible (S.line fm / ins narrows by meter kind) */
function labCalStats(from,to){
  const kind=S.line==='fm'||S.line==='ins'?S.line:'';const all=labMetersC().filter(m=>!kind||jbItemKind(m.it,m.j)===kind);
  const by=new Map();const row=id=>{if(!by.has(id))by.set(id,{id,name:id?staffName(id):'ยังไม่ระบุผู้รับผิดชอบ',n:0,fm:0,ins:0,pass:0,fail:0,days:[],rep:0,repOn:0,wait:0});return by.get(id)};
  const done=all.filter(m=>{if(!m.st.cal.at)return false;const d=ymd(new Date(m.st.cal.at));return d>=from&&d<=to});
  done.forEach(m=>{const x=row(labWho(m));x.n++;jbItemKind(m.it,m.j)==='ins'?x.ins++:x.fm++;const r=labRes(m);if(r==='pass')x.pass++;else if(r==='fail')x.fail++;
    if(m.st.recv.at)x.days.push(labDays(m.st.recv.at,m.st.cal.at));if(m.flow&&m.flow[0]!=='process'){x.rep++;if(m.flow[0]==='timely')x.repOn++}});
  /* still to calibrate now (in the lab, Cal not done) and already given to someone */
  all.filter(m=>!m.st.cal.at&&m.st.recv.at&&m.cur<6&&(m.r||{}).calWho&&staffById(m.r.calWho)).forEach(m=>{row(m.r.calWho).wait++});
  const rows=[...by.values()].map(x=>Object.assign(x,{avg:x.days.length?x.days.reduce((a,b)=>a+b,0)/x.days.length:null,on:x.rep?Math.round(x.repOn/x.rep*100):null}))
    .sort((a,b)=>(!a.id-!b.id)||(b.n-a.n)||(b.wait-a.wait)||a.name.localeCompare(b.name,'th'));
  return {rows,n:done.length,who:rows.filter(x=>x.id&&x.n).length,none:(by.get('')||{n:0}).n,wait:rows.reduce((a,x)=>a+x.wait,0)};
}
function labCalSheet(L){return {sheet:'Lab Cal ตามผู้รับผิดชอบ',title:'งาน Cal ใน Lab ตามผู้รับผิดชอบ',head:['ผู้รับผิดชอบ Cal','Cal แล้ว (เครื่อง)','Flow Meter','Instrument','PASS','FAIL','รอผล','รับเครื่อง → Cal เฉลี่ย (วัน)','Report ทันกำหนด (%)','มอบหมายแล้ว รอ Cal'],num:[1,2,3,4,5,6,7,8,9],
  rows:L.rows.map(x=>[x.name,x.n,x.fm,x.ins,x.pass,x.fail,x.n-x.pass-x.fail,x.avg==null?'–':Math.round(x.avg*10)/10,x.on==null?'–':x.on,x.wait])}}
/* labMeters() for many callers in one render (the request list, the request road, notices): kept while the data is the same */
const LBC={v:null,at:0};
function labMetersC(){
  if(LBC.v&&LBC.jobs===S.jobs&&LBC.lab===S.lab&&LBC.checks===S.checks&&Date.now()-LBC.at<1500)return LBC.v;
  LBC.v=labMeters();LBC.jobs=S.jobs;LBC.lab=S.lab;LBC.checks=S.checks;LBC.at=Date.now();return LBC.v}
/* one request's lab progress: counts per stage, ready = every meter has its report out and one is still to go back */
function labJobProg(jobId){const ms=labMetersC().filter(m=>m.j.id===jobId);const n=ms.length;
  const c={};LAB_STAGES.forEach(s=>{c[s.id]=ms.filter(m=>m.st[s.id].at).length});
  return {ms,n,c,pass:ms.filter(m=>labRes(m)==='pass').length,fail:ms.filter(m=>labRes(m)==='fail').length,
    late:ms.filter(m=>m.flow&&m.flow[0]==='delay'&&!m.st.rep.at).length,stuck:ms.filter(m=>m.cur>=1&&m.cur<=5&&m.stay>=3).length,
    ready:n>0&&c.rep===n&&c.ret<n,done:n>0&&c.ret===n};
}

/* ---------- page (v4.74.0 redesign, page 4 of 4, user 1 Dec 2026: "ปรับ design หน้า check sheet และ lab ใหม่หมดจด"; the language of the new
   ใบรับคำร้อง): one bar per section = the section tabs (segmented, with badges) · counters that filter (board S.lb.k · report S.lb.repf ·
   standards S.lb.std) · tools (search, FM / INS, extra) · a short note line; the board's cards show the six stages as a road ---------- */
const LB_TABS=[['board','บอร์ดเครื่องใน Lab'],['rep','กำหนดส่ง Report'],['std','เครื่องมือมาตรฐาน']];
const LB_ICO={board:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4" width="5" height="16" rx="1.5"/><rect x="9.5" y="4" width="5" height="11" rx="1.5"/><rect x="15.5" y="4" width="5" height="7" rx="1.5"/></svg>',
  rep:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z"/><path d="M14 3.5V8h4M10 13h5M10 16.5h3"/></svg>',
  std:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7"/><path d="M12 13l3.5-3.5M12 3.5v2.5M5.5 6.5l1.5 1.5M18.5 6.5 17 8"/></svg>'};
function renderLab(){
  if(notReady()||(S.mode==='live'&&(!S.jobsReady||!S.checksReady)))return loading();
  const tabs=`<div class="mpr-tabs lbr-tabs" role="tablist" aria-label="หน้า Lab">${LB_TABS.map(([k,l])=>`<button type="button" role="tab" class="mpr-tab${S.lb.tab===k?' on':''}" data-lb-tab="${k}" aria-selected="${S.lb.tab===k}">${LB_ICO[k]}<span>${l}</span>${k==='std'?stdBadge():k==='rep'?labRepBadge():''}</button>`).join('')}</div>`;
  return `<div class="lb lbr">${S.lb.tab==='std'?stdPage(tabs):S.lb.tab==='rep'?labRepPage(tabs):labBoard(tabs)}</div>`;
}
const labRepBadge=()=>{const n=labMeters().filter(m=>m.flow&&m.flow[0]==='delay'&&!m.st.rep.at).length;return n?` <b class="lb-n bad">${n}</b>`:''};
const lbQ=ph=>`<label class="jbl-q"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg><input type="search" id="lb-q" placeholder="${esc(ph)}" value="${esc(S.lb.q)}" autocomplete="off" aria-label="ค้นหา"></label>`;
const labTools=extra=>`<div class="jbl-tools">${lbQ('ค้นหา JOB No. · Tag · ลูกค้า · PN')}
  <div class="jbl-view" role="group" aria-label="ชนิดเครื่อง">${[['','ทั้งหมด'],['fm','Flow Meter'],['ins','Instrument']].map(([k,l])=>`<button type="button" data-lb-line="${k}" aria-pressed="${S.lb.line===k}">${l}</button>`).join('')}</div>${extra||''}</div>`;
/* a counter: [key, label, value, note, tone] → the filter attribute attr */
const lbSt=(attr,cur,[k,l,v,note,tone])=>`<button type="button" role="tab" class="jbl-st lbr-st s-${k||'all'}${tone?' '+tone:''}" ${attr}="${k}" aria-selected="${cur===k}"><b>${v}</b><span>${l}</span>${note?`<small>${note}</small>`:''}</button>`;
const lbLine=m=>!S.lb.line||jbItemKind(m.it,m.j)===S.lb.line;
const LB_K={wait:m=>m.cur===0,in:m=>m.cur>=1&&m.cur<=5,stuck:m=>m.cur>=1&&m.cur<=5&&m.stay>=3,late:m=>!!(m.flow&&m.flow[0]==='delay'&&!m.st.rep.at),done:m=>m.cur===6};

function labBoard(tabs){
  const all=labMeters();const base=all.filter(lbLine);const k=S.lb.k||'';const list=all.filter(labMatch).filter(m=>!k||LB_K[k](m));const from=Date.now()-90*864e5;
  const n=x=>base.filter(LB_K[x]).length;
  const turns=all.filter(m=>m.turn!=null&&new Date(m.st.ret.at).getTime()>=from).map(m=>m.turn);const avg=turns.length?turns.reduce((a,b)=>a+b,0)/turns.length:null;
  const st=[['','ทั้งหมด',base.length],['wait','รอรับเครื่อง',n('wait')],['in','อยู่ใน Lab',n('in')],['stuck','ค้างขั้นเดิม ≥ 3 วัน',n('stuck'),'',n('stuck')?'alert':''],['late','Report เลยกำหนด',n('late'),'',n('late')?'alert':''],['done','ส่งคืนแล้ว',n('done')]];
  const cols=LAB_STAGES.map(s=>s.col).concat([LAB_DONE_COL]);const done30=Date.now()-30*864e5;
  const inCol=i=>list.filter(m=>m.cur===i&&(i<6||S.lb.show==='all'||k==='done'||new Date(m.st.ret.at).getTime()>=done30)).sort((a,b)=>b.stay-a.stay);
  const by=labBy();
  const board=by==='req'?labReqGrid(list):`<div class="lb-board">${cols.map((c,i)=>{const l=inCol(i);return `<section class="lb-col${i===6?' done':''}${l.length?'':' is-empty'}" style="--sc:${i===6?'var(--good)':`color-mix(in srgb,var(--accent) ${40+i*10}%,#7c4dce)`}"><header><i>${i<6?i+1:'✓'}</i><b>${esc(c)}</b><span>${l.length}</span></header><div class="lb-cards">${l.map(labCard).join('')||'<p class="lb-empty">—</p>'}</div></section>`}).join('')}</div>`;
  return `<section class="jbl-bar lbr-bar">${tabs}
      <div class="jbl-stats" role="tablist" aria-label="กรองเครื่อง">${st.map(x=>lbSt('data-lb-k',k,x)).join('')}</div>
      ${labTools(`<div class="jbl-view" role="group" aria-label="จัดกลุ่ม"><button type="button" data-lb-by="req" aria-pressed="${by==='req'}">รายใบคำร้อง</button><button type="button" data-lb-by="meter" aria-pressed="${by==='meter'}">รายเครื่อง</button></div>
        ${labCan()?'<button type="button" class="btn" data-lb-scan title="เลือกขั้น แล้วสแกน / พิมพ์ JOB No. ของเครื่องทีละตัว ระบบเลื่อนขั้นให้"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16"/></svg> โหมดสแกน</button>':''}
        <label class="lb-all"><input type="checkbox" id="lb-showall"${S.lb.show==='all'?' checked':''}> แสดงส่งคืนแล้วทั้งหมด</label>`)}</section>
    <div class="jbl-meta"><b>${list.length} เครื่อง</b><span>รับเครื่อง → ส่งคืน เฉลี่ย <b>${avg==null?'—':avg.toFixed(1)+' วัน'}</b>${turns.length?` (${turns.length} เครื่องใน 90 วัน)`:''}</span><span>ขั้นมาจาก QC Check Sheet (FLS-F-161) หรือกด ✓ เลื่อนขั้นเอง · ตัวเลขบนการ์ด = วันที่อยู่ในขั้นนี้ · ส่งคืนแล้วแสดง 30 วันล่าสุด</span></div>
    <div id="lbList">${board}</div>`;
}
function labCard(m){
  const ins=jbItemKind(m.it,m.j)==='ins';const nx=LAB_STAGES[m.cur];const pv=m.cur>0?LAB_STAGES[m.cur-1]:null;
  const stay=m.cur<6?`<span class="lb-stay${m.stay>=7?' crit':m.stay>=3?' warn':''}" title="อยู่ในขั้นนี้ตั้งแต่ ${esc(labD(m.since))}">${m.stay<1?'วันนี้':Math.floor(m.stay)+' วัน'}</span>`:(m.turn!=null?`<span class="lb-stay ok" title="รับเครื่อง → ส่งคืน">${m.turn.toFixed(1)} วัน</span>`:'');
  const rep=m.flow&&m.cur<6?`<span class="lb-rep">${flowChip(m.flow)} <small>${esc(m.st.rep.at?'Report แล้ว':'ส่ง '+fmtShort(parseD(m.due)))}</small></span>`:'';
  const qc=m.c?`<button type="button" class="lb-qc" data-cs-open="${esc(m.c.id)}" title="เปิด QC Check Sheet">${esc(m.c.no)}</button>`:(can('edit')?`<button type="button" class="lb-qc add" data-cs-new="qc" data-cs-job="${esc(m.j.id)}" data-cs-item="${esc(m.it.id)}" title="สร้าง QC Check Sheet ของเครื่องนี้">+ QC</button>`:'');
  const btn=labCan()?`${nx?`<button type="button" class="btn sm primary" data-lb-mark="${esc(m.it.id)}|${nx.id}">✓ ${esc(nx.th)}</button>`:''}${pv&&m.st[pv.id].src==='man'?`<button type="button" class="btn sm" data-lb-unmark="${esc(m.it.id)}|${pv.id}" title="ยกเลิกขั้น ${esc(pv.th)} ที่กดไว้">↶</button>`:''}`:'';
  /* the six stages as a road: done (with when / who) · now · todo */
  const road=`<ol class="lbr-road" aria-label="ขั้นในห้อง Lab">${LAB_STAGES.map((s,i)=>{const o=m.st[s.id];const cls=o.at?'done':i===m.cur?'now':'';
    return `<li class="${cls}" title="${esc(s.th+(o.at?` · ${labD(o.at)}${o.by?' · '+String(o.by).split('@')[0]:''}${o.src==='qc'?' (QC Check Sheet)':''}`:i===m.cur?' · ขั้นปัจจุบัน':'')+(s.id==='cal'&&labWho(m)?` · ผู้รับผิดชอบ ${labWhoName(m)}`:''))}"><i></i></li>`}).join('')}</ol>`;
  const rs=labRes(m);const who=labWhoName(m);
  const whoL=who||m.cur===2?`<div class="lbr-who${who?'':' none'}" title="ผู้รับผิดชอบ Cal · แก้ได้ที่ตารางติดตามของใบคำร้อง"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg>Cal: ${esc(who||'ยังไม่ระบุผู้รับผิดชอบ')}</div>`:'';
  return `<article class="lb-card${ins?' ins':''}${m.stay>=7&&m.cur<6&&m.cur>0?' crit':''}"><div class="lb-ch"><b class="mono">${esc(labName(m))}</b>${rs?`<span class="lbr-r1 ${rs}">${rs.toUpperCase()}</span>`:''}${stay}</div>
    <div class="lb-cm">${esc([m.it.jobNo?m.it.tag:'',ins?'Instrument':m.it.type,m.it.size?String(m.it.size).replace(/"+$/,'')+'"':'',m.it.lab?jbLabCode(m.it.lab):''].filter(Boolean).join(' · '))}</div>
    <div class="lb-cc"><button type="button" class="lnk" data-job-open="${esc(m.j.id)}">${esc(jbNo(m.j))}</button> · ${esc(m.j.customer||'')}</div>
    ${whoL}${m.st.recv.at?labPhStrip(m.it.id,3,true):''}${road}${rep}<div class="lb-ca">${qc}${btn}${m.it.jobNo?`<button type="button" class="lb-qc add lbr-lbl" data-jnl-job="${esc(m.j.id)}" data-jnl-item="${esc(m.it.id)}" title="พิมพ์ป้าย QR JOB No. ของเครื่องนี้" aria-label="พิมพ์ป้าย QR ${esc(m.it.jobNo)}">🏷</button>`:''}</div></article>`;
}

/* ---------- (1) the board by request: one card a request with its meters counted per stage ---------- */
function labBy(){if(S.lb.by==='req'||S.lb.by==='meter')return S.lb.by;let v='';try{v=localStorage.getItem('bu1wp.lbBy')||''}catch(e){}return v==='meter'?'meter':'req'}
function labReqGrid(list){
  const by=new Map();list.forEach(m=>{if(!by.has(m.j.id))by.set(m.j.id,[]);by.get(m.j.id).push(m)});const done30=Date.now()-30*864e5;
  const cards=[...by.entries()].map(([id,ms])=>({j:ms[0].j,ms,p:labJobProg(id)}))
    .filter(x=>!x.p.done||S.lb.show==='all'||S.lb.k==='done'||x.p.ms.some(m=>m.st.ret.at&&new Date(m.st.ret.at).getTime()>=done30))
    .sort((a,b)=>(b.p.late-a.p.late)||(b.p.stuck-a.p.stuck)||(Number(a.p.done)-Number(b.p.done))||String(a.j.wantFrom||'').localeCompare(String(b.j.wantFrom||'')));
  return cards.length?`<div class="jbl-grid lbr-reqs">${cards.map(x=>labReqCard(x.j,x.p,x.ms)).join('')}</div>`
    :'<div class="jbl-empty"><b>ไม่มีใบคำร้องในตัวกรองนี้</b><span>ลองเปลี่ยนตัวเลขด้านบน หรือคำค้น</span></div>';
}
function labReqCard(j,p,shown){
  const seg=[0,1,2,3,4,5,6].map(i=>{const k=p.ms.filter(m=>m.cur===i).length;return k?`<i class="c${i}" style="flex:${k}" title="${esc(`${i<6?LAB_STAGES[i].col:LAB_DONE_COL} ${k} เครื่อง`)}"></i>`:''}).join('');
  const pill=p.done?'<span class="lbr-pill ok">ส่งคืนครบ</span>':p.ready?'<span class="lbr-pill ok">พร้อมส่งคืน</span>':'';
  const recv=labCan()&&p.c.recv<p.n;
  return `<article class="jbl-card lbr-req${p.late?' late':''}" data-lb-req="${esc(j.id)}" tabindex="0" role="button" aria-label="${esc(`${jbNo(j)} ${j.customer||''} ${p.n} เครื่อง`)}">
    <header><b class="jbl-pn mono">${esc(jbNo(j))}</b><span class="mpr-n">${p.n} เครื่อง${shown.length<p.n?` · ตรงตัวกรอง ${shown.length}`:''}</span><span class="grow"></span>${pill}${p.late?`<span class="lbr-pill bad">Report เลยกำหนด ${p.late}</span>`:''}${p.stuck?`<span class="lbr-pill warn">ค้าง ≥ 3 วัน ${p.stuck}</span>`:''}</header>
    <div class="jbl-cust"><b>${esc(j.customer||'—')}</b><span>${esc([j.location,j.sale?'Sale '+j.sale:'',j.wantFrom?'ลูกค้าต้องการ '+fmtShort(parseD(j.wantFrom)):''].filter(Boolean).join(' · '))||'&nbsp;'}</span></div>
    <div class="lbr-stack" aria-hidden="true">${seg}</div>
    <dl class="lbr-cnt">${LAB_STAGES.map(s=>`<div class="${p.c[s.id]===p.n?'all':p.c[s.id]?'some':''}"><dt>${esc(s.th)}</dt><dd><b>${p.c[s.id]}</b>/${p.n}</dd></div>`).join('')}</dl>
    ${p.pass||p.fail?`<p class="lbr-res">ผล Cal: <b class="ok">PASS ${p.pass}</b>${p.fail?` · <b class="bad">FAIL ${p.fail}</b>`:''}${p.n-p.pass-p.fail?` · รอผล ${p.n-p.pass-p.fail}`:''}</p>`:''}
    ${(()=>{const w=new Map();p.ms.forEach(m=>{const k=labWhoName(m);if(k)w.set(k,(w.get(k)||0)+1)});const none=p.ms.filter(m=>!labWho(m)).length;
      return w.size?`<p class="lbr-res lbr-whos">ผู้รับผิดชอบ Cal: ${[...w].map(([k,n])=>`<b>${esc(k)}</b>${p.n>1?` ${n}`:''}`).join(' · ')}${none?` · ยังไม่ระบุ ${none}`:''}</p>`:''})()}
    <footer><button type="button" class="btn sm primary" data-lb-req="${esc(j.id)}">เปิดตารางติดตาม</button>${recv?`<button type="button" class="btn sm" data-lb-reqall="${esc(j.id)}|recv">✓ รับเครื่องทั้งใบ (${p.n-p.c.recv})</button>`:''}</footer>
  </article>`;
}

/* ---------- (2) + (3) the request's meters × the six stages (dialog #lbReqDlg): tick a cell, tick many rows + one stage, Pass / Fail, QC for all ---------- */
const LBM={job:'',sel:new Set(),stage:'recv',who:''};
function labReqOpen(jobId){
  LBM.job=jobId;LBM.sel=new Set();LBM.who=labMe();let d=$('#lbReqDlg');
  if(!d){d=document.createElement('dialog');d.id='lbReqDlg';d.className='lbm-dlg';d.setAttribute('aria-labelledby','lbmT');document.body.appendChild(d);
    d.addEventListener('close',()=>{LBM.job=''});d.addEventListener('click',labReqClick);d.addEventListener('change',labReqChange)}
  labReqDraw();if(!d.open)d.showModal();
}
function labReqDraw(){
  const d=$('#lbReqDlg');if(!d||!LBM.job)return;const j=jbById(LBM.job);if(!j){d.close();return}
  const p=labJobProg(j.id);const ed=labCan();const sc=d.querySelector('.lbm-scroll');const top=sc?sc.scrollTop:0,left=sc?sc.scrollLeft:0;
  const ord=new Map((j.items||[]).map((it,i)=>[it.id,i]));const ms=p.ms.slice().sort((a,b)=>(ord.get(a.it.id)||0)-(ord.get(b.it.id)||0));
  LBM.sel.forEach(id=>{if(!ms.some(m=>m.it.id===id))LBM.sel.delete(id)});const nsel=LBM.sel.size;const noQc=ms.filter(m=>!m.c);
  const day=at=>esc(fmtShort(new Date(at)));
  const cell=(m,s)=>{const o=m.st[s.id];
    if(o.at){const tip=`${s.th} · ${labD(o.at)}${o.by?' · '+String(o.by).split('@')[0]:''}`;
      return o.src==='man'&&ed?`<button type="button" class="lbm-c done" data-lbm-cell="${esc(m.it.id)}|${s.id}" title="${esc(tip+' · กดเพื่อยกเลิก')}">✓<small>${day(o.at)}</small></button>`
        :`<span class="lbm-c done${o.src==='qc'?' qc':''}" title="${esc(tip+(o.src==='qc'?' · จาก QC Check Sheet (แก้ที่ใบ QC)':''))}">✓<small>${day(o.at)}</small></span>`}
    return ed?`<button type="button" class="lbm-c" data-lbm-cell="${esc(m.it.id)}|${s.id}" title="${esc(s.th)} · กดเมื่อทำขั้นนี้เสร็จ (ขั้นก่อนหน้าที่ยังไม่ติ๊กจะติ๊กให้ด้วย)" aria-label="${esc((m.it.tag||'')+' '+s.th)}"></button>`:'<span class="lbm-c"></span>'};
  const whoC=m=>{const id=labWho(m);return ed?`<select data-lbm-who="${esc(m.it.id)}" class="lbm-who${id?'':' none'}" aria-label="ผู้รับผิดชอบ Cal ${esc(m.it.tag||'')}">${labWhoOpts(id)}</select>`:`<span class="lbm-whot${id?'':' none'}">${esc(id?staffName(id):'—')}</span>`};
  const res=m=>{const r=labRes(m);return ed?`<select data-lbm-res="${esc(m.it.id)}" class="${r}" aria-label="ผล Cal ${esc(m.it.tag||'')}"><option value="">—</option><option value="pass"${r==='pass'?' selected':''}>PASS</option><option value="fail"${r==='fail'?' selected':''}>FAIL</option></select>`:`<b class="${r}">${r?r.toUpperCase():'—'}</b>`};
  d.innerHTML=`<div class="lbm-wrap">
    <header class="lbm-h"><div><h2 id="lbmT"><span class="mono">${esc(jbNo(j))}</span> · ${esc(j.customer||'')}</h2><p>${p.n} เครื่อง · ${LAB_STAGES.map(s=>`${esc(s.th)} <b>${p.c[s.id]}</b>/${p.n}`).join(' · ')}${p.pass||p.fail?` · PASS ${p.pass} · FAIL ${p.fail}`:''}${p.ready?' · <b class="ok">พร้อมส่งคืน</b>':p.done?' · <b class="ok">ส่งคืนครบ</b>':''}</p></div><button type="button" class="icon-btn" data-lbm-close aria-label="ปิด">✕</button></header>
    ${ed?`<div class="lbm-tools"><label class="lbm-all"><input type="checkbox" data-lbm-all${nsel&&nsel===ms.length?' checked':''}> เลือกทั้งหมด</label><span class="lbm-n">${nsel?`เลือก ${nsel} เครื่อง`:'ไม่ได้เลือก = ทั้งใบ'}</span>
      <select id="lbm-stage" aria-label="ขั้นที่จะทำ">${LAB_STAGES.map(s=>`<option value="${s.id}"${s.id===LBM.stage?' selected':''}>${esc(s.th)}</option>`).join('')}</select>
      <button type="button" class="btn sm primary" data-lbm-do>✓ ทำขั้นนี้ให้${nsel?` ${nsel} เครื่อง`:'ทั้งใบ'}</button>
      ${noQc.length&&canWork()?`<button type="button" class="btn sm" data-lbm-qc>สร้าง QC Check Sheet ที่ยังไม่มี (${noQc.length})</button>`:''}
      <span class="grow"></span><button type="button" class="btn sm" data-lbm-lbl>🏷 พิมพ์ป้าย QR${nsel?` (${nsel})`:' ทั้งใบ'}</button><button type="button" class="btn sm" data-lb-scan="${esc(j.id)}">โหมดสแกน</button></div>
      <div class="lbm-tools lbm-whob"><label for="lbm-who">ผู้รับผิดชอบ Cal</label><select id="lbm-who" aria-describedby="lbmWhoH">${labWhoOpts(LBM.who,'— ตามคนที่กด —')}</select>
        <button type="button" class="btn sm" data-lbm-whodo${LBM.who?'':' disabled'}>กำหนดให้${nsel?` ${nsel} เครื่อง`:'ทั้งใบ'}</button><span class="hint" id="lbmWhoH">ใช้ตอนกด Cal ด้วย (เครื่องที่ยังไม่มีผู้รับผิดชอบ)</span></div>`
      :`<div class="lbm-tools"><span class="grow"></span><button type="button" class="btn sm" data-lbm-lbl>🏷 พิมพ์ป้าย QR ทั้งใบ</button></div>`}
    <div class="lbm-scroll"><table class="lbm-t"><thead><tr>${ed?'<th class="sel"></th>':''}<th class="no">#</th><th class="mt">JOB No. / TAG</th>${LAB_STAGES.map((s,i)=>`<th class="st" title="${esc(s.col)}"><i>${i+1}</i>${esc(s.th)}</th>`).join('')}<th class="who">ผู้รับผิดชอบ Cal</th><th>ผล Cal</th><th>กำหนดส่ง Report</th><th>QC</th></tr></thead>
    <tbody>${ms.map((m,i)=>`<tr class="${LBM.sel.has(m.it.id)?'sel':''}">${ed?`<td class="sel"><input type="checkbox" data-lbm-sel="${esc(m.it.id)}"${LBM.sel.has(m.it.id)?' checked':''} aria-label="เลือก ${esc(m.it.tag||'')}"></td>`:''}
      <td class="no">${i+1}</td><td class="mt"><b class="mono${m.it.jobNo?'':' none'}">${esc(m.it.jobNo||'ยังไม่เปิด JOB')}</b><small>${esc([m.it.tag,m.it.lab?jbLabCode(m.it.lab):''].filter(Boolean).join(' · '))}</small></td>
      ${LAB_STAGES.map(s=>`<td class="st">${cell(m,s)}${s.id==='recv'?labPhMini(m,ed):''}</td>`).join('')}
      <td class="who">${whoC(m)}</td><td class="res">${res(m)}</td><td class="due">${m.due?`<span>${esc(fmtShort(parseD(m.due)))}</span>${m.flow?flowChip(m.flow):''}`:'—'}</td>
      <td class="qc">${m.c?`<button type="button" class="lb-qc" data-cs-open="${esc(m.c.id)}">${esc(m.c.no)}</button>`:'—'}</td></tr>`).join('')}</tbody></table></div>
    <p class="lbm-note">กดช่องของขั้นเมื่อทำเสร็จ (ขั้นก่อนหน้าที่ยังไม่ติ๊กจะติ๊กให้ด้วย) · กด ✓ ที่ติ๊กเองอีกครั้งเพื่อยกเลิก · ✓ สีเทา = มาจาก QC Check Sheet (แก้ที่ใบ QC) · กำหนดส่ง Report = ${labCfg().repDays} วันทำงานหลัง Cal</p></div>`;
  const s2=d.querySelector('.lbm-scroll');if(s2){s2.scrollTop=top;s2.scrollLeft=left}
}
async function labUnmark(m,stage){
  if(!labCan())return;try{await labPut(m,d=>{delete d.steps[stage]});toast(`${labName(m)} · ยกเลิก ${LAB_STAGES.find(s=>s.id===stage).th}`);render()}catch(e){toast(errText(e));noteWriteError(e)}
}
async function labReqClick(e){
  const t=e.target;const d=$('#lbReqDlg');
  if(t===d||t.closest('[data-lbm-close]')){d.close();return}
  const c=t.closest('[data-lbm-cell]');if(c){const [id,s]=c.dataset.lbmCell.split('|');const m=labMetersC().find(x=>x.it.id===id);if(!m)return;c.disabled=true;
    if(m.st[s].at&&m.st[s].src==='man')await labUnmark(m,s);else await labMarkMany([m],s,true,LBM.who);labReqDraw();return}
  const go=t.closest('[data-lbm-do]');if(go){const st=($('#lbm-stage')||{}).value||'recv';LBM.stage=st;const p=labJobProg(LBM.job);
    const ms=LBM.sel.size?p.ms.filter(m=>LBM.sel.has(m.it.id)):p.ms;
    if(!LBM.sel.size&&ms.length>1&&!labNeedPh(ms,st).length&&!await askConfirm(`${LAB_STAGES.find(s=>s.id===st).th} ทั้งใบ ${ms.length} เครื่อง?`,`${jbNo(jbById(LBM.job))} · ทุกเครื่องที่ยังไม่ถึงขั้นนี้จะถูกติ๊กถึงขั้นนี้ (ขั้นก่อนหน้าที่ยังไม่ติ๊กด้วย)`,'ทำทั้งใบ'))return;
    go.disabled=true;await labMarkMany(ms,st,false,LBM.who);LBM.sel=new Set();labReqDraw();return}
  const wd=t.closest('[data-lbm-whodo]');if(wd){const w=LBM.who;if(!w)return;const p=labJobProg(LBM.job);const ms=LBM.sel.size?p.ms.filter(m=>LBM.sel.has(m.it.id)):p.ms;
    if(!LBM.sel.size&&ms.length>1&&!await askConfirm(`ผู้รับผิดชอบ Cal ทั้งใบ ${ms.length} เครื่อง?`,`ตั้ง ${staffName(w)} เป็นผู้รับผิดชอบ Cal ของทุกเครื่องในใบนี้ (แทนที่ชื่อเดิม)`,'กำหนดทั้งใบ'))return;
    wd.disabled=true;await labSetWho(ms,w);labReqDraw();return}
  const qc=t.closest('[data-lbm-qc]');if(qc){await labQcAll(LBM.job,qc);labReqDraw();return}
  /* ป้าย QR JOB No. (v4.75.1): the ticked meters, else the whole request */
  if(t.closest('[data-lbm-lbl]')&&typeof jnLabels==='function'){const j=jbById(LBM.job);const p=labJobProg(LBM.job);const ms=LBM.sel.size?p.ms.filter(m=>LBM.sel.has(m.it.id)):p.ms;
    jnLabels(ms.map(m=>jnlRow(j,m.it)),`${jbNo(j)} · ${j.customer||''}`);return}
}
function labReqChange(e){const t=e.target;
  if(t.matches('[data-lbm-all]')){LBM.sel=t.checked?new Set(labJobProg(LBM.job).ms.map(m=>m.it.id)):new Set();labReqDraw();return}
  if(t.matches('[data-lbm-sel]')){t.checked?LBM.sel.add(t.dataset.lbmSel):LBM.sel.delete(t.dataset.lbmSel);labReqDraw();return}
  if(t.id==='lbm-stage'){LBM.stage=t.value;return}
  if(t.id==='lbm-who'){LBM.who=t.value;const b=$('#lbReqDlg [data-lbm-whodo]');if(b)b.disabled=!t.value;return}
  if(t.matches('[data-lbm-who]')){const m=labMetersC().find(x=>x.it.id===t.dataset.lbmWho);if(m)labSetWho([m],t.value).then(labReqDraw);return}
  if(t.matches('[data-lbm-res]'))labSetResult(t.dataset.lbmRes,t.value).then(labReqDraw);
}
/* QC LAB Check Sheet (FLS-F-161) for every meter of the request that has none; numbered in one run (nextCsNo reads loaded sheets only) */
async function labQcAll(jobId,btn){
  if(!canWork())return;const need=labJobProg(jobId).ms.filter(m=>!m.c);if(!need.length){toast('ทุกเครื่องมี QC Check Sheet แล้ว');return}
  if(!await askConfirm(`สร้าง QC Check Sheet ${need.length} ใบ?`,need.slice(0,12).map(m=>`${m.it.jobNo||'ยังไม่เปิด JOB'} · ${m.it.tag}`).join('\n')+(need.length>12?`\nและอีก ${need.length-12} เครื่อง`:''),`สร้าง ${need.length} ใบ`))return;
  if(btn)btn.disabled=true;const d=new Date();const pre=`${CS_FORMS.qc.pre}-${String(d.getFullYear()).slice(-2)}-${pad(d.getMonth()+1)}`;
  let n=Number(nextCsNo('qc').slice(pre.length))||1;let ok=0,fail=0;
  for(const m of need){try{const id=await csCreate('qc',{jobId,itemId:m.it.id,quiet:true,no:pre+String(n).padStart(3,'0')});if(id){ok++;n++}}catch(e){fail++;noteWriteError(e)}}
  LBC.v=null;toast(fail?`สร้าง QC ได้ ${ok} ใบ · ไม่สำเร็จ ${fail}`:`สร้าง QC Check Sheet แล้ว ${ok} ใบ`);render();
}

/* ---------- (4) scan mode (dialog #lbScanDlg): pick a stage, then scan / type each meter's JOB No. (or its QC sheet's QR, or a TAG) + Enter;
   a keyboard-style barcode reader works in the box, the camera keeps scanning (qrScan(onText)) ---------- */
const LBS={stage:'recv',log:[],job:''};
function labScanOpen(jobId){
  if(!labCan()){toast('บัญชีนี้เลื่อนขั้นเครื่องไม่ได้');return}
  LBS.job=jobId||'';LBS.log=[];LBS.ph=null;LBS.phP=null;let d=$('#lbScanDlg');
  if(!d){d=document.createElement('dialog');d.id='lbScanDlg';d.className='lbs-dlg';d.setAttribute('aria-labelledby','lbsT');document.body.appendChild(d);
    d.addEventListener('click',e=>{if(e.target===d||e.target.closest('[data-lbs-close]')){d.close();return}
      if(e.target.closest('[data-lbs-cam]'))qrScan(t=>labScanText(t));
      if(e.target.closest('[data-lbs-newph]')){LBS.ph=null;labScanLog();return}
      if(e.target.closest('[data-lbs-go]')){const i=$('#lbs-in');if(i){const v=i.value;i.value='';labScanText(v);i.focus()}}});
    d.addEventListener('change',e=>{if(e.target.id==='lbs-stage'){LBS.stage=e.target.value;labScanLog();const i=$('#lbs-in');if(i)i.focus()}});
    d.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='lbs-in'){e.preventDefault();const v=e.target.value;e.target.value='';labScanText(v)}});
    d.addEventListener('close',()=>{if(LBM.job)labReqDraw()})}
  const j=LBS.job?jbById(LBS.job):null;
  d.innerHTML=`<div class="lbs-wrap"><header><div><h2 id="lbsT">โหมดสแกน${j?` · <span class="mono">${esc(jbNo(j))}</span>`:''}</h2><p>เลือกขั้น แล้วสแกน / พิมพ์ JOB No. ของเครื่องทีละตัว (หรือ QR ของใบ QC · TAG) กด Enter ระบบเลื่อนเครื่องถึงขั้นนั้นให้${j?' · เฉพาะเครื่องของใบนี้':''}</p></div><button type="button" class="icon-btn" data-lbs-close aria-label="ปิด">✕</button></header>
    <div class="lbs-row"><label class="lbs-st"><span>ขั้น</span><select id="lbs-stage">${LAB_STAGES.map(s=>`<option value="${s.id}"${s.id===LBS.stage?' selected':''}>${esc(s.th)}</option>`).join('')}</select></label>
      <label class="lbs-in"><span>JOB No. / TAG</span><input id="lbs-in" autocomplete="off" placeholder="JB26-LAB3-0001" aria-label="สแกนหรือพิมพ์ JOB No."></label>
      <button type="button" class="btn primary" data-lbs-go>บันทึก</button><button type="button" class="btn" data-lbs-cam>📷 ใช้กล้อง</button></div>
    <p class="lbs-ph" id="lbsPh"></p>
    <ol class="lbs-log" id="lbsLog" aria-live="polite"></ol></div>`;
  labScanLog();if(!d.open)d.showModal();setTimeout(()=>{const i=$('#lbs-in');if(i)i.focus()},60);
}
function labScanLog(){const l=$('#lbsLog');if(!l)return;const n=LBS.log.filter(x=>x.ok).length;
  const ph=$('#lbsPh');if(ph){const k=LBS.ph&&LBS.ph.length;ph.innerHTML=k?`📷 รูปรับเครื่องรอบนี้ ${k} รูป (ใช้กับทุกเครื่องที่สแกนรับต่อจากนี้) <button type="button" class="lnk" data-lbs-newph>ถ่ายชุดใหม่</button>`:'📷 ขั้นรับเครื่อง: เครื่องแรกที่สแกนจะให้ถ่าย / อัปโหลดรูป แล้วใช้รูปชุดนั้นกับทุกเครื่องในรอบนี้';ph.hidden=LBS.stage!=='recv'&&!k}
  l.innerHTML=LBS.log.length?LBS.log.map(x=>`<li class="${x.ok?'ok':x.skip?'skip':'bad'}"><span>${esc(x.msg)}</span><small>${pad(x.at.getHours())}:${pad(x.at.getMinutes())}:${pad(x.at.getSeconds())}</small></li>`).join('')+`<li class="sum">บันทึกแล้ว ${n} เครื่อง</li>`:'<li class="empty">ยังไม่ได้สแกน</li>'}
/* one scanned / typed code → the meter → its stage; returns the line shown (also under the camera picture) */
async function labScanText(txt){
  const s=String(txt||'').trim();if(!s)return '';const all=labMetersC();let m=null,why='';
  let u=null;try{u=new URL(s)}catch(e){}const up=s.toUpperCase();
  const csId=u&&u.searchParams.get('cs');const csNo=up.match(/\b(QC|DF|RR|SR)-\d{2}-\d{3,}\b/);
  if(csId||csNo){const k=String(csId||csNo[0]).toUpperCase();const c=(S.checks||[]).find(x=>x.id===csId||String(x.no||'').toUpperCase()===k);
    if(c&&c.itemId)m=all.find(x=>x.it.id===c.itemId)||null;if(!m)why='Check Sheet นี้ไม่ได้เป็นของเครื่องที่อยู่ใน Lab'}
  else{const jn=up.match(/\bJB\d{2}-[A-Z0-9.]+-\d{4,}\b/);
    if(jn){m=all.find(x=>String(x.it.jobNo||'').toUpperCase()===jn[0])||null;if(!m)why=`ไม่พบ JOB No. ${jn[0]} ในเครื่องที่อยู่ใน Lab`}
    else{let c=all.filter(x=>mdKey(x.it.tag)===mdKey(s));if(LBS.job&&c.length>1)c=c.filter(x=>x.j.id===LBS.job);
      if(c.length===1)m=c[0];else why=c.length?`TAG ${s} มี ${c.length} เครื่อง · สแกน JOB No. แทน`:`ไม่พบ ${s}`}}
  if(m&&LBS.job&&m.j.id!==LBS.job){why=`${labName(m)} เป็นของใบ ${jbNo(m.j)} ไม่ใช่ใบนี้`;m=null}
  const st=LAB_STAGES.find(x=>x.id===LBS.stage);let msg,ok=false,skip=false;
  if(!m)msg='✗ '+why;
  else if(!labUpTo(m,LBS.stage).length){skip=true;msg=`• ${labName(m)} · ${m.it.tag} ผ่านขั้น ${st.th} แล้ว`}
  else{
    /* v4.84.0: receiving in scan mode = one set of photos for the round, asked at the first meter that needs it */
    let ph;if(labNeedPh([m],LBS.stage).length){if(!(LBS.ph&&LBS.ph.length)){if(!LBS.phP)LBS.phP=labPhAsk([m],'รูปชุดนี้ใช้กับทุกเครื่องที่สแกนรับในรอบนี้');LBS.ph=await LBS.phP;LBS.phP=null}ph=LBS.ph||null}
    if(ph===null){msg=`✗ ${labName(m)} · ยังไม่มีรูปรับเครื่อง (ไม่ได้บันทึก)`}
    else{ok=(await labMarkMany([m],LBS.stage,true,undefined,ph))>0;msg=ok?`✓ ${labName(m)} · ${m.it.tag} → ${st.th}${ph&&ph.length?` · 📷 ${ph.length}`:''}`:`✗ ${labName(m)} บันทึกไม่สำเร็จ`}}
  LBS.log.unshift({ok,skip,msg,at:new Date()});LBS.log=LBS.log.slice(0,60);labScanLog();if(LBM.job)labReqDraw();
  return msg;
}

/* ---------- report due ---------- */
const LB_REP={open:m=>!m.st.rep.at,soon:m=>!m.st.rep.at&&m.flow[0]==='process'&&m.due<=labAddWork(new Date().toISOString(),1),late:m=>!m.st.rep.at&&m.flow[0]==='delay',all:()=>true};
function labRepPage(tabs){
  const all=labMeters().filter(m=>m.due);const base=all.filter(lbLine);const f=LB_REP[S.lb.repf]?S.lb.repf:'open';
  const list=all.filter(labMatch).filter(LB_REP[f]).sort((a,b)=>String(a.due).localeCompare(String(b.due)));
  const from=Date.now()-90*864e5;const issued=all.filter(m=>m.st.rep.at&&new Date(m.st.rep.at).getTime()>=from);const ok=issued.filter(m=>m.flow[0]==='timely').length;
  const n=x=>base.filter(LB_REP[x]).length;const c=labCfg();
  const st=[['open','รอออก Report',n('open'),'Cal เสร็จแล้ว'],['soon','ครบกำหนดภายใน 1 วันทำงาน',n('soon'),'',n('soon')?'warnt':''],['late','เลยกำหนด',n('late'),'',n('late')?'alert':''],['all','รวมที่ออกแล้ว',base.length]];
  const rows=list.map(m=>`<tr><td data-l="JOB No."><b class="mono">${esc(labName(m))}</b><span class="sub">${esc(m.it.tag)}</span></td><td data-l="ลูกค้า">${esc(m.j.customer||'')}<span class="sub"><button type="button" class="lnk" data-job-open="${esc(m.j.id)}">${esc(jbNo(m.j))}</button></span></td>
    <td class="num" data-l="Cal เสร็จ">${esc(labD(m.st.cal.at))}</td><td class="num" data-l="กำหนดส่ง"><b>${esc(fmtDay(m.due))}</b></td><td class="num" data-l="ออก Report">${m.st.rep.at?esc(labD(m.st.rep.at)):'—'}</td><td data-l="สถานะ">${flowChip(m.flow)}<span class="sub">${esc(m.flow[1])}</span></td>
    <td class="act">${labCan()&&!m.st.rep.at&&m.cur>=4?`<button type="button" class="btn sm primary" data-lb-mark="${esc(m.it.id)}|rep">✓ ออก Report</button>`:m.c?`<button type="button" class="lb-qc" data-cs-open="${esc(m.c.id)}">${esc(m.c.no)}</button>`:''}</td></tr>`).join('');
  return `<section class="jbl-bar lbr-bar">${tabs}
      <div class="jbl-stats" role="tablist" aria-label="กรอง Report">${st.map(x=>lbSt('data-lb-repf',f,x)).join('')}</div>
      ${labTools(stdCan()?`<span class="grow"></span><label class="lb-set">กำหนดส่ง <input type="number" min="1" max="60" id="lb-repDays" value="${c.repDays}"> วันทำงานหลัง Cal</label>`:'')}</section>
    <div class="jbl-meta"><b>${list.length} เครื่อง</b><span>ทันกำหนด (Timely) <b>${issued.length?Math.round(ok/issued.length*100)+'%':'—'}</b> · ${ok} จาก ${issued.length} Report ใน 90 วัน</span><span>กำหนดส่ง = ${c.repDays} วันทำงาน (จ.–ศ. ไม่นับวันหยุด) หลังขั้น Cal · วันออก Report = หัวข้อ 9 ของ QC Check Sheet หรือกด ✓ ออก Report</span></div>
    <section class="mp-card lbr-tbl"><div class="scroll-x plain" id="lbList"><table class="mini ftab lb-tab"><thead><tr><th>JOB No.</th><th>ลูกค้า / เลขที่คำร้อง</th><th>Cal เสร็จ</th><th>กำหนดส่ง</th><th>ออก Report</th><th>สถานะ</th><th></th></tr></thead><tbody>${rows||'<tr><td colspan="7" class="hint">ไม่มีเครื่องในตัวกรองนี้</td></tr>'}</tbody></table></div></section>`;
}

/* ---------- standards register ---------- */
const stdById=id=>(S.std||[]).find(s=>s.id===id)||null;
const stdName=id=>{const s=stdById(id);return s?[s.code,s.name].filter(Boolean).join(' · '):id};
/* state on a day (default today): ok · soon (within stdWarn days) · bad (due before / on that day) · none (no due date) · off (not in use) */
function stdState(s,day){if(!s)return 'none';if(s.active===false)return 'off';if(!s.due)return 'none';const k=day||ymd(new Date());
  if(s.due<k)return 'bad';return s.due<=ymd(addDays(parseD(k),labCfg().stdWarn))?'soon':'ok'}
const STD_ST={ok:['ปกติ','ok'],soon:['ใกล้ครบกำหนด','warn'],bad:['หมดอายุ','bad'],none:['ไม่ระบุวัน','muted'],off:['เลิกใช้','muted']};
const stdChip=(s,day)=>{const k=stdState(s,day);const [l,c]=STD_ST[k];return `<span class="std-st ${c}">${l}</span>`};
const stdBadge=()=>{const n=(S.std||[]).filter(s=>['bad','soon'].includes(stdState(s))).length;return n?` <b class="lb-n${(S.std||[]).some(s=>stdState(s)==='bad')?' bad':''}">${n}</b>`:''};
/* plans from today on that name each standard */
function stdUse(){const m=new Map();const td=ymd(new Date());(typeof ntfTasks==='function'?ntfTasks():S.tasks).forEach(t=>{if(t.date<td||!holdsTeam(t))return;(t.stdIds||[]).forEach(id=>{if(!m.has(id))m.set(id,[]);m.get(id).push(t)})});return m}
function stdPage(tabs){
  const c=labCfg();const all=(S.std||[]).slice().sort((a,b)=>String(a.due||'9999').localeCompare(String(b.due||'9999'))||String(a.code||a.name).localeCompare(String(b.code||b.name)));
  const q=norm(S.lb.q);const list=all.filter(s=>(!S.lb.std||stdState(s)===S.lb.std)&&(!q||norm([s.code,s.name,s.model,s.sn,s.kind,s.certNo,s.provider].join(' ')).includes(q)));
  const n=k=>all.filter(s=>stdState(s)===k).length;const use=stdUse();
  const tile=(k,l,cls)=>lbSt('data-lb-stdf',S.lb.std,[k,l,k?n(k):all.length,'',cls]);
  const rows=list.map(s=>{const u=use.get(s.id)||[];const st=stdState(s);const badUse=u.filter(t=>stdState(s,t.date)==='bad');
    return `<tr class="${st==='off'?'off':''}"><td><b class="mono">${esc(s.code||'—')}</b></td><td>${esc(s.name||'')}<span class="sub">${esc([s.model,s.sn?'S/N '+s.sn:''].filter(Boolean).join(' · '))}</span></td><td>${esc(s.kind||'')}<span class="sub">${esc(s.range||'')}</span></td>
      <td>${esc(s.provider||'')}<span class="sub">${esc(s.certNo?'Cert '+s.certNo:'')}</span></td><td class="num">${s.calDate?esc(fmtDay(s.calDate)):'—'}</td><td class="num"><b>${s.due?esc(fmtDay(s.due)):'—'}</b></td><td>${stdChip(s)}</td>
      <td class="num">${u.length?`${u.length} แผน${badUse.length?`<span class="sub bad">หมดอายุก่อนวันงาน ${badUse.length}</span>`:''}`:'—'}</td><td>${stdCan()?`<button type="button" class="btn sm" data-std-edit="${esc(s.id)}">แก้ไข</button>`:''}</td></tr>`}).join('');
  return `<section class="jbl-bar lbr-bar">${tabs}
      <div class="jbl-stats" role="tablist" aria-label="กรองเครื่องมือ">${tile('','ทั้งหมด')}${tile('bad','หมดอายุ',n('bad')?'alert':'')}${tile('soon',`ครบกำหนดใน ${c.stdWarn} วัน`,n('soon')?'warnt':'')}${tile('ok','ปกติ')}${tile('none','ไม่ระบุวันครบกำหนด')}</div>
      <div class="jbl-tools">${lbQ('ค้นหา รหัส · ชื่อ · S/N · Cert')}<button type="button" class="btn" data-std-xlsx>Excel</button>
        ${stdCan()?`${S.backend==='supabase'||!db?'<button type="button" class="btn" data-std-import title="คัดลอกชื่อ + S/N จากตาราง equipment ของแอปเก่า (ครั้งเดียว ไม่ซ้ำ)">ดึงจาก equipment เดิม</button>':''}<span class="grow"></span><button type="button" class="btn primary" data-std-new>+ เพิ่มเครื่องมือ</button>`:''}</div></section>
    <div class="jbl-meta"><b>${list.length} เครื่อง</b><span>เครื่องมือที่ใช้สอบเทียบ (ISO/IEC 17025) · ครบกำหนด = วันที่ต้องส่งสอบเทียบครั้งถัดไป · แผนงานเลือกเครื่องมือที่ใช้ได้ในฟอร์ม หมดอายุก่อนวันงานจะขึ้นเตือน</span>${stdCan()?`<label class="lb-set">เตือนล่วงหน้า <input type="number" min="1" max="365" id="lb-stdWarn" value="${c.stdWarn}"> วัน</label>`:`<span>เตือนล่วงหน้า ${c.stdWarn} วัน</span>`}</div>
    <section class="mp-card lbr-tbl"><div class="scroll-x plain" id="lbList"><table class="mini ftab lb-tab std-tab"><thead><tr><th>รหัส</th><th>ชื่อ / Model / S/N</th><th>ประเภท / ช่วงวัด</th><th>ผู้สอบเทียบ / Cert</th><th>สอบเทียบล่าสุด</th><th>ครบกำหนด</th><th>สถานะ</th><th>ใช้ในแผน</th><th></th></tr></thead>
    <tbody>${rows||`<tr><td colspan="9" class="hint">${all.length?'ไม่พบเครื่องมือที่ตรงกับตัวกรอง':'ยังไม่มีเครื่องมือมาตรฐาน · กด "+ เพิ่มเครื่องมือ" หรือดึงจากตาราง equipment เดิม'}</td></tr>`}</tbody></table></div></section>`;
}
/* add / edit one standard (dialog #stdDlg, made on first use) */
let stdEdit=null;
function stdOpen(id){
  if(!stdCan())return;const s=id?stdById(id):null;stdEdit={id:s?s.id:null};const v=Object.assign({active:true},s||{});
  let d=$('#stdDlg');if(!d){d=document.createElement('dialog');d.id='stdDlg';d.className='std-dlg';d.setAttribute('aria-labelledby','stdT');document.body.appendChild(d)}
  const f=(k,l,attrs)=>`<label class="field"><span>${l}</span><input id="std-${k}" value="${esc(v[k]||'')}"${attrs||''}></label>`;
  d.innerHTML=`<form method="dialog" class="std-f" id="stdForm"><header><h2 id="stdT">${s?'แก้ไขเครื่องมือมาตรฐาน':'เพิ่มเครื่องมือมาตรฐาน'}</h2><button type="button" class="icon-btn sm" data-std-close aria-label="ปิด">✕</button></header>
    <div class="std-g">${f('code','รหัสเครื่องมือ',' maxlength="40" class="mono"')}${f('name','ชื่อเครื่องมือ *',' maxlength="120" required')}
      <label class="field"><span>ประเภท</span><select id="std-kind"><option value="">—</option>${STD_KINDS.concat(v.kind&&!STD_KINDS.includes(v.kind)?[v.kind]:[]).map(k=>`<option${k===v.kind?' selected':''}>${esc(k)}</option>`).join('')}</select></label>
      ${f('model','Model',' maxlength="80"')}${f('sn','S/N',' maxlength="80" class="mono"')}${f('range','ช่วงวัด / ความถูกต้อง',' maxlength="120"')}
      ${f('provider','ผู้สอบเทียบ (Lab ภายนอก)',' maxlength="120"')}${f('certNo','เลขที่ Certificate',' maxlength="80"')}
      ${f('calDate','วันที่สอบเทียบล่าสุด',' type="date"')}${f('due','ครบกำหนดสอบเทียบครั้งถัดไป',' type="date"')}
      <label class="field wide"><span>หมายเหตุ</span><input id="std-remark" value="${esc(v.remark||'')}" maxlength="300"></label>
      <label class="std-act"><input type="checkbox" id="std-active"${v.active!==false?' checked':''}> ใช้งานอยู่ (เอาติ๊กออก = เลิกใช้ ไม่เตือน ไม่ให้เลือกในแผน)</label></div>
    <p class="form-err" id="stdErr" hidden></p>
    <footer>${s&&can('del')?'<button type="button" class="btn danger" data-std-del>ลบ</button>':''}<span class="grow"></span><button type="button" class="btn" data-std-close>ยกเลิก</button><button type="button" class="btn primary" data-std-save>บันทึก</button></footer></form>`;
  if(!d.open)d.showModal();setTimeout(()=>{const x=$('#std-'+(s?'due':'code'));if(x)x.focus()},30);
}
async function stdSave(){
  if(!stdEdit||!stdCan())return;const g=k=>String(($('#std-'+k)||{}).value||'').trim();const err=m=>{const e=$('#stdErr');e.textContent=m;e.hidden=!m};
  const v={code:g('code'),name:g('name'),kind:g('kind'),model:g('model'),sn:g('sn'),range:g('range'),provider:g('provider'),certNo:g('certNo'),calDate:g('calDate'),due:g('due'),remark:g('remark'),active:!!($('#std-active')||{}).checked};
  if(!v.name){err('ใส่ชื่อเครื่องมือ');$('#std-name').focus();return}
  if(v.calDate&&v.due&&v.due<v.calDate){err('วันครบกำหนดต้องไม่ก่อนวันที่สอบเทียบ');$('#std-due').focus();return}
  if(v.code&&(S.std||[]).some(s=>s.id!==stdEdit.id&&norm(s.code)===norm(v.code))){err(`รหัส ${v.code} ใช้กับเครื่องมืออื่นแล้ว`);$('#std-code').focus();return}
  const id=stdEdit.id||newId('std');const old=stdById(id);const now=new Date().toISOString();
  const data=Object.assign({},old||{},v,old?{}:{createdAt:now,createdBy:S.me||null},meta());delete data.id;
  try{await Store.set('std',id,data);$('#stdDlg').close();toast(`บันทึก ${v.code||v.name} แล้ว`)}
  catch(e){err(errText(e));noteWriteError(e)}
}
async function stdDel(btn){
  const s=stdEdit&&stdById(stdEdit.id);if(!s||!can('del'))return;
  if(!await askConfirm('ลบเครื่องมือมาตรฐาน?',`${s.code||''} ${s.name}\nแผนที่เลือกเครื่องมือนี้ไว้จะไม่แสดงชื่ออีก · ถ้ายังมีประวัติการใช้ ให้เอาติ๊ก "ใช้งานอยู่" ออกแทนการลบ`,'ลบ'))return;
  try{await Store.del('std',s.id);$('#stdDlg').close();toast('ลบแล้ว')}catch(e){toast(errText(e));noteWriteError(e)}
}
/* one-time seed from the old app's equipment table (name + S/N), each row once (src equip:<id>) */
async function stdImport(){
  if(!stdCan())return;let rows=[];try{rows=await Store.all('equipment')}catch(e){toast('อ่านตาราง equipment ไม่ได้: '+errText(e));return}
  const have=new Set((S.std||[]).map(s=>s.src).filter(Boolean));const add=rows.filter(r=>!have.has('equip:'+r.id)&&String(r.name||r.id||'').trim());
  if(!add.length){toast(rows.length?'เครื่องมือจากตาราง equipment อยู่ในทะเบียนครบแล้ว':'ตาราง equipment ไม่มีข้อมูล');return}
  if(!await askConfirm(`ดึง ${add.length} รายการจากตาราง equipment?`,add.slice(0,10).map(r=>[r.name||r.id,r.sn?'S/N '+r.sn:''].filter(Boolean).join(' · ')).join('\n')+(add.length>10?`\nและอีก ${add.length-10} รายการ`:'')+'\n\nได้แค่ชื่อและ S/N · วันครบกำหนดสอบเทียบต้องกรอกเอง','ดึงรายการ'))return;
  const now=new Date().toISOString();let n=0;
  for(const r of add){try{await Store.set('std',newId('std'),{code:'',name:String(r.name||r.id),sn:String(r.sn||''),kind:'',model:'',range:'',provider:'',certNo:'',calDate:'',due:'',remark:'',active:true,src:'equip:'+r.id,createdAt:now,createdBy:S.me||null,updatedAt:now,updatedBy:S.me||null});n++}catch(e){noteWriteError(e)}}
  toast(`ดึงแล้ว ${n} รายการ · กรอกวันครบกำหนดสอบเทียบของแต่ละเครื่องต่อ`);
}
async function stdXlsx(btn){
  btn.disabled=true;try{const X=await loadXLSX();const wb=X.utils.book_new();const use=stdUse();
    const head=['รหัส','ชื่อ','ประเภท','Model','S/N','ช่วงวัด','ผู้สอบเทียบ','Cert No.','สอบเทียบล่าสุด','ครบกำหนด','สถานะ','ใช้ในแผน (จากวันนี้)','หมายเหตุ'];
    const rows=(S.std||[]).map(s=>[s.code||'',s.name||'',s.kind||'',s.model||'',s.sn||'',s.range||'',s.provider||'',s.certNo||'',s.calDate||'',s.due||'',STD_ST[stdState(s)][0],(use.get(s.id)||[]).length,s.remark||'']);
    const ws=X.utils.aoa_to_sheet([['BU1 Lab · ทะเบียนเครื่องมือมาตรฐาน'],isoXlsxRow('docs'),head,...rows]);ws['!cols']=[12,30,14,16,16,22,22,16,13,13,14,12,30].map(w=>({wch:w}));
    X.utils.book_append_sheet(wb,ws,'เครื่องมือมาตรฐาน');await saveFile(`BU1-Standards_${ymd(new Date())}.xlsx`,X.write(wb,{type:'array',bookType:'xlsx'}))}
  catch(e){toast('สร้างไฟล์ Excel ไม่สำเร็จ')}finally{btn.disabled=false}
}

/* ---------- plan form: เครื่องมือมาตรฐานที่ใช้ (#f-stdBox) ---------- */
let stdPick=[];
function stdFormFill(t){stdPick=(t&&Array.isArray(t.stdIds)?t.stdIds:[]).slice();stdFormDraw()}
const stdFormIds=()=>stdPick.slice();
function stdFormDraw(){
  const box=$('#f-stdBox');if(!box)return;const day=($('#f-date')||{}).value||ymd(new Date());
  const avail=(S.std||[]).filter(s=>s.active!==false&&!stdPick.includes(s.id)).sort((a,b)=>String(a.code||a.name).localeCompare(String(b.code||b.name)));
  const bad=stdPick.map(stdById).filter(s=>s&&stdState(s,day)==='bad');
  box.innerHTML=`${stdPick.length?`<div class="std-picked">${stdPick.map(id=>{const s=stdById(id);return `<span class="std-pk ${s?STD_ST[stdState(s,day)][1]:'muted'}">${esc(stdName(id))}${s&&s.due?` <small>ครบ ${esc(fmtShort(parseD(s.due)))}</small>`:''}<button type="button" data-std-unpick="${esc(id)}" aria-label="เอาออก">×</button></span>`}).join('')}</div>`:''}
    ${bad.length?`<p class="std-warn">⚠ หมดอายุก่อนหรือในวันทำงาน: ${bad.map(s=>esc(s.code||s.name)).join(', ')} · บันทึกได้ แต่ควรเปลี่ยนเครื่องมือหรือส่งสอบเทียบก่อน</p>`:''}
    ${(S.std||[]).length?`<select id="f-stdAdd" aria-label="เพิ่มเครื่องมือมาตรฐาน"><option value="">+ เลือกเครื่องมือมาตรฐาน…</option>${avail.map(s=>`<option value="${esc(s.id)}">${esc(stdName(s.id))}${s.due?' · ครบ '+fmtShort(parseD(s.due)):''}${stdState(s,day)==='bad'?' · หมดอายุ':stdState(s,day)==='soon'?' · ใกล้ครบ':''}</option>`).join('')}</select>`:'<small class="hint">ยังไม่มีทะเบียนเครื่องมือมาตรฐาน · เพิ่มได้ที่หน้า Lab › เครื่องมือมาตรฐาน</small>'}`;
}
/* the plan view's line */
function stdViewHtml(t){const l=(t.stdIds||[]);if(!l.length)return '';
  return `<div class="std-view">${l.map(id=>{const s=stdById(id);return `<span class="std-pk ${s?STD_ST[stdState(s,t.date)][1]:'muted'}" title="${s&&s.due?'ครบกำหนดสอบเทียบ '+esc(fmtDay(s.due)):''}">${esc(stdName(id))}${s&&stdState(s,t.date)==='bad'?' · หมดอายุ':''}</span>`}).join('')}</div>`}
/* after saving a plan: say it when a picked standard is out of date on the work day (a warning only) */
function stdWarnAfterSave(v){const bad=(v.stdIds||[]).map(stdById).filter(s=>s&&stdState(s,v.date)==='bad');if(bad.length)setTimeout(()=>toast(`⚠ เครื่องมือมาตรฐานหมดอายุก่อนวันงาน: ${bad.map(s=>s.code||s.name).join(', ')}`),900)}

/* the menu badge: reports past due + standards out of date (people who work the lab / the Planner) */
function labBadge(){
  /* an open tracking table follows data read meanwhile (not while one of its selects is in use) */
  const ld=$('#lbReqDlg');if(ld&&ld.open&&LBM.job&&!(document.activeElement&&document.activeElement.closest&&document.activeElement.closest('#lbReqDlg select')))labReqDraw();
  const b=$('#labBadge');if(!b)return;let n=0;
  if(labCan()||isPlanner()){if(S.jobsReady&&S.checksReady)n+=labMeters().filter(m=>m.flow&&m.flow[0]==='delay'&&!m.st.rep.at).length;n+=(S.std||[]).filter(s=>stdState(s)==='bad').length}
  b.hidden=!n;b.textContent=n>99?'99+':n}
/* ---------- notices (notify.js calls labNotices from ntfLiveOf) ---------- */
function labNotices(tasks,add){
  /* every meter of a request has its report out and some still have to go back (v4.75.0): the Planner, the lab, and the request's Sale / sender */
  if(S.jobsReady&&S.checksReady){const me=typeof ntfMe==='function'?ntfMe():'';
    [...new Set(labMetersC().map(m=>m.j.id))].forEach(id=>{const p=labJobProg(id);if(!p.ready)return;const j=jbById(id);if(!j)return;
      if(!(isPlanner()||S.level==='engineer'||(me&&norm(j.bookedBy||'')===me)||(typeof ntfMySale==='function'&&ntfMySale(j.sale))))return;
      add('lab','ready:'+id,`พร้อมส่งคืนเครื่อง · ${jbNo(j)}`,`${j.customer||''} · ออก Report ครบ ${p.n} เครื่อง · ส่งคืนแล้ว ${p.c.ret}/${p.n}`,{t:'job',id},{pn:j.planNo||'',cu:j.customer||''})})}
  if(!isPlanner()&&!labCan())return;const ref={t:'view',v:'lab'};const nx=labAddWork(new Date().toISOString(),1);
  if(S.jobsReady&&S.checksReady)labMeters().forEach(m=>{if(!m.due||m.st.rep.at)return;const mm={pn:labName(m),cu:m.j.customer||'',d:m.due};
    if(m.flow[0]==='delay')add('lab','over:'+m.it.id,'Report เลยกำหนดส่ง',`${m.it.tag} · กำหนด ${fmtDay(m.due)} · กดออก Report เมื่อส่งแล้ว`,ref,mm);
    else if(m.due<=nx)add('lab','soon:'+m.it.id,'Report ใกล้ครบกำหนดส่ง',`${m.it.tag} · กำหนด ${fmtDay(m.due)}`,ref,mm)});
  if(!isPlanner()||!S.stdReady)return;
  (S.std||[]).forEach(s=>{const k=stdState(s);if(k!=='bad'&&k!=='soon')return;
    add('lab',(k==='bad'?'exp:':'due:')+s.id,k==='bad'?'เครื่องมือมาตรฐานหมดอายุสอบเทียบ':'เครื่องมือมาตรฐานใกล้ครบกำหนดสอบเทียบ',`${s.code?s.code+' · ':''}${s.name} · ครบกำหนด ${fmtDay(s.due)}`,{t:'view',v:'lab',tab:'std'},{pn:s.code||s.name,cu:s.provider||'',d:s.due})});
  tasks.forEach(t=>{if(!holdsTeam(t)||t.date<ymd(new Date()))return;const bad=(t.stdIds||[]).map(stdById).filter(s=>s&&stdState(s,t.date)==='bad');
    if(bad.length)add('lab','use:'+t.id,'แผนใช้เครื่องมือมาตรฐานที่หมดอายุ',bad.map(s=>s.code||s.name).join(', '),{t:'task',id:t.id,date:t.date},typeof ntfM==='function'?ntfM(t):null)});
}

/* ---------- events ---------- */
document.addEventListener('click',e=>{const t=e.target;
  const tb=t.closest('[data-lb-tab]');if(tb){S.lb.tab=tb.dataset.lbTab;S.lb.q='';render();return}
  const ln=t.closest('[data-lb-line]');if(ln){S.lb.line=ln.dataset.lbLine;render();return}
  const rf=t.closest('[data-lb-repf]');if(rf){S.lb.repf=rf.dataset.lbRepf;render();return}
  const lk=t.closest('[data-lb-k]');if(lk){S.lb.k=lk.dataset.lbK;render();return}/* v4.74.0 board counters */
  /* v4.75.0: by request / by meter · whole-request stage · the tracking table · scan mode */
  const lby=t.closest('[data-lb-by]');if(lby){S.lb.by=lby.dataset.lbBy;try{localStorage.setItem('bu1wp.lbBy',S.lb.by)}catch(err){}S.anim='view';render();return}
  const ra=t.closest('[data-lb-reqall]');if(ra){const [id,st]=ra.dataset.lbReqall.split('|');const p=labJobProg(id);ra.disabled=true;
    /* v4.84.0: the receiving-photo dialog lists the meters and is the confirmation */
    if(labNeedPh(p.ms,st).length){labMarkMany(p.ms,st).then(n=>{if(!n)ra.disabled=false});return}
    askConfirm(`${LAB_STAGES.find(s=>s.id===st).th} ทั้งใบ ${p.n-p.c[st]} เครื่อง?`,`${jbNo(jbById(id))} · ${(jbById(id)||{}).customer||''}`,'ยืนยัน').then(ok=>{if(ok)labMarkMany(p.ms,st);else ra.disabled=false});return}
  const sc=t.closest('[data-lb-scan]');if(sc){labScanOpen(sc.dataset.lbScan||'');return}
  const rq=t.closest('[data-lb-req]');if(rq&&!t.closest('#lbReqDlg')){labReqOpen(rq.dataset.lbReq);return}
  const sf=t.closest('[data-lb-stdf]');if(sf){S.lb.std=S.lb.std===sf.dataset.lbStdf?'':sf.dataset.lbStdf;render();return}
  const mk=t.closest('[data-lb-mark]');if(mk){const [id,s]=mk.dataset.lbMark.split('|');labMark(id,s,true);return}
  const um=t.closest('[data-lb-unmark]');if(um){const [id,s]=um.dataset.lbUnmark.split('|');labMark(id,s,false);return}
  if(t.closest('[data-std-new]')){stdOpen(null);return}
  const se=t.closest('[data-std-edit]');if(se){stdOpen(se.dataset.stdEdit);return}
  if(t.closest('[data-std-import]')){stdImport();return}
  const sx=t.closest('[data-std-xlsx]');if(sx){stdXlsx(sx);return}
  if(t.closest('#stdDlg')){if(t.closest('[data-std-close]')){$('#stdDlg').close();return}if(t.closest('[data-std-save]')){stdSave();return}const dl=t.closest('[data-std-del]');if(dl){stdDel(dl);return}}
  const up=t.closest('[data-std-unpick]');if(up){stdPick=stdPick.filter(x=>x!==up.dataset.stdUnpick);stdFormDraw();return}
});
document.addEventListener('change',async e=>{const t=e.target;
  if(t.id==='f-stdAdd'){if(t.value&&!stdPick.includes(t.value))stdPick.push(t.value);stdFormDraw();return}
  if(t.id==='f-date'&&$('#f-stdBox')){stdFormDraw();return}
  if(t.id==='lb-showall'){S.lb.show=t.checked?'all':'open';render();return}
  if((t.id==='lb-repDays'||t.id==='lb-stdWarn')&&stdCan()){const n=Math.max(1,Math.min(t.id==='lb-repDays'?60:365,Math.floor(Number(t.value)||0)));if(!n)return;
    const key=t.id==='lb-repDays'?'repDays':'stdWarn';if(labCfg()[key]===n)return;await saveCfg({lab:Object.assign({},labCfg(),{[key]:n})},key==='repDays'?`กำหนดส่ง Report = ${n} วันทำงาน`:`เตือนเครื่องมือล่วงหน้า ${n} วัน`)}
});
/* the search box redraws only the list under it (render() waits while a field of the page is being typed in) */
document.addEventListener('input',e=>{if(e.target.id!=='lb-q')return;S.lb.q=e.target.value;const tmp=document.createElement('div');tmp.innerHTML=renderLab();const n=tmp.querySelector('#lbList'),o=$('#lbList');if(n&&o)o.replaceWith(n)});
document.addEventListener('submit',e=>{if(e.target.id==='stdForm'){e.preventDefault();stdSave()}});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.classList&&e.target.classList.contains('lbr-req')){e.preventDefault();labReqOpen(e.target.dataset.lbReq)}});
