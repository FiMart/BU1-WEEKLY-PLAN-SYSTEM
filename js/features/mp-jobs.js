'use strict';
/* BU1 Weekly Plan · Master Plan ↔ ใบรับคำร้องขอรับบริการสอบเทียบ
   1) Master Plan → request (user, 27 Nov 2026: "พอเวลามีคนไปกรอก Master Plan ทั้ง Flow Meter และ
   Instrument พอกรอก Request No. ให้ส่งข้อมูลไปหา ใบรับคำร้องอัตโนมัติ"; chose: no request with that PN yet → make one, state รับงานแล้ว
   (accepted) with PN = Request No. · a request already there → add the meters it does not have and fill only empty fields, never overwrite
   what Sale typed · Instrument rows make / fill Instrument requests, shown in the list like the others · anyone who may edit Master Plan).
   mpSave (js/views/master-plan.js) calls mpJobSoon(row, tab) after every saved change; the Request No. is gathered for 1.5 s, then
   mpJobSync(pn, tab) reads every row of the open month with that Request No. and writes the request once (Store.set / Store.update →
   the request's ISO history says who). Only a Request No. in the PN-YY-MMNNN form (PLAN_RE) is sent; rows without a Tag add no meter.
   Excel import (master-plan-io.js) does not send — only typing in the sheet does. Nothing else is deleted or changed.
   2) request → Master Plan (user, 27 Nov 2026: "เวลา Sale กรอกใบคำร้อง ให้แยก Flow Meter, Instrument ให้ส่งข้อมูลไปที่ Master Plan ของแต่ละอันเลย";
   chose: sent when the request is saved and has a PN — so at the Planner's accept, then at every later save): jbToMp(job) puts its
   Flow Meter meters in Master Plan · Flow Meter and its Instrument meters in Master Plan · Instrument, month of the wanted date (today
   when none). A meter already there (same Request No. + Tag) only gets its empty cells filled; new meters are new rows.
   JOB No. (row field jobNo, user chose "แก้ได้ทั้งสองที่ ส่งถึงกัน") is the one value that is copied over in both directions: a JOB No.
   typed in Master Plan replaces the meter's JOB No. in the request and the other way round (format JB_JOBNO_RE, not used by
   another meter). Writes from here never call mpSave / saveJob, so the two directions cannot start each other. */
/* 3) (user, 29 Nov 2026) PN No. first: a Request No. typed in Master Plan pulls the meters of that kind from the request with that PN
   (mpPullJob) · Cal อย่างเดียว / ไปหน้างาน (row field svc, one per Request No.) ↔ the request's svcType: cal = inhouse, site = onsite (mobile
   reads as site). The sheet sends it only after its head-row choice changed (MPJ.svcDirty); the request sends it at every save. */
const MPJ={wait:new Map(),busy:new Set(),warned:new Set(),svcDirty:new Set()};
const mpjSvcOf=t=>t==='inhouse'?'cal':t==='onsite'||t==='mobile'?'site':'';
const mpjSvcType=s=>s==='cal'?'inhouse':s==='site'?'onsite':'';
const mpjPn=v=>String(v||'').trim().toUpperCase();
function mpJobSoon(row,tab){
  if(!row||!can('edit'))return;const pn=mpjPn(row.reqNo);if(!pn)return;
  if(!PLAN_RE.test(pn)){if(!MPJ.warned.has(pn)){MPJ.warned.add(pn);toast(`Request No. "${row.reqNo}" ไม่ใช่รูปแบบ PN-YY-MMNNN · ไม่ได้ส่งไปใบรับคำร้อง`)}return}
  const k=tab+'|'+pn;clearTimeout(MPJ.wait.get(k));MPJ.wait.set(k,setTimeout(()=>{MPJ.wait.delete(k);mpJobSync(pn,tab)},1500));
}
/* a type written the sheet's way (VORTEX) in the request's list spelling (Vortex meter) when one matches */
function mpjType(v){const s=String(v||'').trim();if(!s)return '';const k=mdKey(s);
  const hit=CAL_TYPES.find(t=>mdKey(t)===k||mdKey(t).startsWith(k)||mdKey(t.replace(/ meter$/i,''))===k);return hit&&hit!=='None'?hit:s}
/* …and back: the request's "Vortex meter" in the sheet's spelling (VORTEX) */
function mpjMpType(v){const s=String(v||'').trim();if(!s)return '';const k=mdKey(s.replace(/\s*meters?$/i,''));
  if(k==='positivedisplacement')return 'PD';
  const hit=MP_TYPES.find(t=>mdKey(t)===k)||MP_TYPES.find(t=>mdKey(t).length>=4&&k.startsWith(mdKey(t)));return hit||s}
const mpjJobNo=v=>String(v||'').trim().toUpperCase();
/* a JOB No. that may be written: the right format and not held by another meter of any request */
function mpjJobNoFree(no,itemId){if(!JB_JOBNO_RE.test(no))return false;
  return !S.jobs.some(j=>(j.items||[]).some(it=>it.id!==itemId&&mpjJobNo(it.jobNo)===no))}
/* one Master Plan row → one meter of the request */
function mpjItem(r,tab){
  const s=f=>String(r[f]||'').trim();
  if(tab==='ins')return {kind:'ins',tag:s('tag'),product:'Instrument',type:s('type'),range:s('range'),lab:s('lab'),plant:s('plant'),bu:s('bu'),rs:s('rs'),jobNo:mpjJobNo(r.jobNo),refer:'',witness:[]};/* lab → the meter's Lab (its JOB No. is issued in the request) */
  return {kind:'fm',tag:s('tag'),product:'Flowmeter',type:mpjType(r.type),size:s('size').replace(/"$/,''),jobNo:mpjJobNo(r.jobNo),witness:[]};
}
/* the first work day of the rows in the month (a day cell with something in it), else the 1st */
function mpjWant(rows){const m=rows[0]&&rows[0].month||mpMonth();const ds=rows.flatMap(r=>Object.keys(r.days||{}).filter(d=>String(r.days[d]||'').trim()).map(Number)).filter(n=>n>0);
  return `${m}-${String(ds.length?Math.min(...ds):1).padStart(2,'0')}`}
const mpjFirst=(rows,f)=>{const r=rows.find(x=>String(x[f]||'').trim());return r?String(r[f]).trim():''};
async function mpJobSync(pn,tab){
  const k=tab+'|'+pn;if(MPJ.busy.has(k))return mpJobSoon({reqNo:pn},tab);
  if(S.mode==='live'&&!S.jobsReady){setTimeout(()=>mpJobSync(pn,tab),3000);return}/* the requests must be loaded, or a second one would be made */
  const rows=(S.mpRows||[]).filter(r=>mpjPn(r.reqNo)===pn);if(!rows.length)return;
  const items=rows.filter(r=>String(r.tag||'').trim()).map(r=>mpjItem(r,tab));
  const top={customer:mpjFirst(rows,'cust'),sale:mpjFirst(rows,'sale')};
  if(tab==='ins'){top.location=mpjFirst(rows,'plant');top.contact=mpjFirst(rows,'contact')}
  const svc=mpjFirst(rows,'svc');const svcDirty=MPJ.svcDirty.has(k);MPJ.svcDirty.delete(k);
  const job=S.jobs.find(j=>j.state!=='cancelled'&&mpjPn(j.planNo)===pn);const now=new Date().toISOString();const src=tab==='ins'?'Master Plan · Instrument':'Master Plan · Flow Meter';
  /* a JOB No. that is malformed or used by another meter stays in the sheet only */
  const bad=[];items.forEach(it=>{if(it.jobNo&&!mpjJobNoFree(it.jobNo,(job&&(job.items||[]).find(x=>mdKey(x.tag)===mdKey(it.tag))||{}).id)){bad.push(it.jobNo);it.jobNo=''}});
  if(bad.length)toast(`JOB No. ${bad.join(', ')} ไม่ได้ส่งไปใบรับคำร้อง · ต้องเป็นรูปแบบ JB26-LAB3-0001 และไม่ซ้ำกับเครื่องอื่น`);
  MPJ.busy.add(k);
  try{
    if(!job){
      const id=newId('jb');const jobNo=nextJobNo();
      const data={jobNo,state:'accepted',planNo:pn,line:tab==='ins'?'ins':'fm',svcType:mpjSvcType(svc),customer:top.customer,location:top.location||'',contact:top.contact||'',contactTel:'',sale:top.sale,
        jobType:'',jobTypeOther:'',wantFrom:mpjWant(rows),wantTo:'',period:'full',teamNeed:0,qty:items.length?`${items.length} เครื่อง`:'',
        items:items.map(it=>Object.assign({id:newId('u')},it)),detail:`สร้างจาก ${src} เดือน ${rows[0].month||''}`,note:'',urgent:false,
        bookedAt:now,bookedBy:S.me||null,acceptedAt:now,acceptedBy:S.me||null,acceptNote:`สร้างอัตโนมัติจาก ${src}`,src:'mp',
        createdAt:now,createdBy:S.me||null,updatedAt:now,updatedBy:S.me||null};
      await Store.set('jobs',id,data);
      toast(`สร้างใบรับคำร้อง ${pn} จาก ${src} แล้ว${items.length?` (${items.length} เครื่อง)`:''}`);
      return;
    }
    /* there already: the meters it does not have (by Tag), only the empty fields — and the JOB No. typed in the sheet */
    const patch={};let added=0,filled=0;
    const list=(job.items||[]).map(x=>Object.assign({},x));const byTag=new Map(list.map(x=>[mdKey(x.tag),x]));
    items.forEach(it=>{const have=byTag.get(mdKey(it.tag));
      if(!have){list.push(Object.assign({id:newId('u')},it));byTag.set(mdKey(it.tag),list[list.length-1]);added++;return}
      Object.entries(it).forEach(([f,v])=>{if(f==='witness'||f==='product'||!v)return;
        if(f==='jobNo'?mpjJobNo(have.jobNo)!==v:!String(have[f]||'').trim()){have[f]=v;filled++}})});
    if(added||filled){patch.items=list;patch.qty=`${list.length} เครื่อง`;const ln=jbLineOfItems(list,job.line);if(ln!==job.line)patch.line=ln}/* Instrument meters added to a Flow Meter request make it fm,ins */
    Object.entries(top).forEach(([f,v])=>{if(v&&!String(job[f]||'').trim()){patch[f]=v;filled++}});
    /* the head row's Cal / หน้างาน changed: the request's ความต้องการรับบริการ follows (Mobile stays Mobile for ไปหน้างาน) */
    if(svcDirty&&svc&&mpjSvcOf(job.svcType)!==svc){patch.svcType=mpjSvcType(svc);filled++}
    if(!Object.keys(patch).length)return;
    await Store.update('jobs',job.id,Object.assign(patch,{updatedAt:now,updatedBy:S.me||null}));
    toast(`ส่งไปใบรับคำร้อง ${pn} แล้ว${added?` · เพิ่ม ${added} เครื่อง`:''}${filled&&!added?' · ปรับข้อมูลเครื่องแล้ว':''}`);
  }catch(err){toast(`ส่งไปใบรับคำร้องไม่สำเร็จ: ${errText(err)}`);noteWriteError(err)}
  finally{MPJ.busy.delete(k)}
}

/* ---------- ใบรับคำร้อง → Master Plan ---------- */
const mpjDM=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))?insDM(v):String(v||'').trim();/* 2026-12-01 → "1-Dec" like the sheet */
/* one meter of a request → the cells of its Master Plan row */
function mpjRowOf(it,j,tab){
  const s=v=>String(v||'').trim();
  const base={reqNo:mpjPn(j.planNo),jobNo:mpjJobNo(it.jobNo),svc:mpjSvcOf(j.svcType),cust:s(j.customer),tag:s(it.tag),type:tab==='ins'?s(it.type):mpjMpType(it.type),sale:s(j.sale)};
  if(tab==='ins')return Object.assign(base,{lab:s(it.lab),plant:s(it.plant),range:s(it.range),remove:mpjDM(it.remove),cal:mpjDM(it.cal),install:mpjDM(it.install),bu:s(it.bu),rs:s(it.rs),contact:contactName(contactOf(j))});
  return Object.assign(base,{size:s(it.size).replace(/"$/,'')});
}
/* the meters of kind tab of request j into one month of that Master Plan (rows = the month's rows). New meters = new rows, or the
   empty row the person is typing in (anchorId, a row without a Tag); a meter already there (same PN + Tag) gets its empty cells,
   its JOB No. and Cal / หน้างาน; every other row of the group gets the request's Cal / หน้างาน too. → {added, filled} */
async function mpjFill(j,tab,month,rows,anchorId){
  const pn=mpjPn(j.planNo);const ent=MP_ENT[tab];const key=tab+'|'+month;const now=new Date().toISOString();
  const mine=(j.items||[]).filter(it=>String(it.tag||'').trim()&&jbItemKind(it,j)===tab);
  const grp=rows.filter(r=>mpjPn(r.reqNo)===pn);const byTag=new Map(grp.filter(r=>String(r.tag||'').trim()).map(r=>[mdKey(r.tag),r]));
  let order=rows.reduce((a,r)=>Math.max(a,Number(r.order)||0),0);
  let no=grp.reduce((a,r)=>Math.max(a,/^\d+$/.test(String(r.fm||''))?Number(r.fm):0),0);/* Flow meter No. runs on inside the request */
  let anchor=anchorId?rows.find(r=>r.id===anchorId&&!String(r.tag||'').trim()):null;
  const svc=mpjSvcOf(j.svcType);const done=new Set();let added=0,filled=0;
  const put=async(id,row)=>{await Store.set(ent,id,row);done.add(id);
    if(S.mpKey===key&&S.mpRows){const x=S.mpRows.find(r=>r.id===id);if(x)Object.assign(x,row);else S.mpRows.push(Object.assign({id},row))}};
  for(const it of mine){const want=mpjRowOf(it,j,tab);const have=byTag.get(mdKey(want.tag));
    if(!have){
      if(anchor){const a=anchor;anchor=null;const fill=Object.fromEntries(Object.entries(want).filter(([f,v])=>v&&!String(a[f]||'').trim()));
        if(tab==='fm'&&!String(a.fm||'').trim())fill.fm=String(++no);
        const {id,...d}=Object.assign({},a,fill,{updatedAt:now,updatedBy:S.me||null});await put(id,d);byTag.set(mdKey(want.tag),Object.assign({id},d));added++;continue}
      const id=newId('mp');const fields=tab==='ins'?MPI_FIELDS:MP_FIELDS;
      const row=Object.assign({month,order:++order},Object.fromEntries(fields.map(f=>[f,''])),want,tab==='fm'?{fm:String(++no)}:{},{days:{},createdAt:now,createdBy:S.me||null});
      await put(id,row);byTag.set(mdKey(want.tag),Object.assign({id},row));added++;continue}
    const patch={};Object.entries(want).forEach(([f,v])=>{if(!v)return;if(f==='jobNo'||f==='svc'?String(have[f]||'').toUpperCase()!==v.toUpperCase():!String(have[f]||'').trim())patch[f]=v});
    if(!Object.keys(patch).length)continue;
    const {id,...d}=Object.assign({},have,patch,{updatedAt:now,updatedBy:S.me||null});await put(id,d);filled++}
  if(svc)for(const r of grp){if(done.has(r.id)||r.svc===svc)continue;const {id,...d}=Object.assign({},r,{svc,updatedAt:now,updatedBy:S.me||null});await put(id,d);filled++}
  return {added,filled};
}
async function jbToMp(j){
  if(!j||j.state==='cancelled'||!can('edit'))return;const pn=mpjPn(j.planNo);if(!PLAN_RE.test(pn))return;
  const items=(j.items||[]).filter(it=>String(it.tag||'').trim());if(!items.length)return;
  const month=String(j.wantFrom||ymd(new Date())).slice(0,7);const said=[];let fail=0;
  for(const tab of ['fm','ins']){
    if(!items.some(it=>jbItemKind(it,j)===tab))continue;
    const key=tab+'|'+month;const k='to|'+key+'|'+pn;if(MPJ.busy.has(k))continue;MPJ.busy.add(k);
    try{
      const rows=S.mpKey===key&&S.mpRows?S.mpRows.slice():await Store.where(MP_ENT[tab],'month','==',month);
      const r=await mpjFill(j,tab,month,rows,null);
      if(r.added||r.filled)said.push(`${tab==='ins'?'Instrument':'Flow Meter'}${r.added?` เพิ่ม ${r.added} เครื่อง`:''}${r.filled?` ${r.added?'· ':''}ปรับ ${r.filled} แถว`:''}`);
    }catch(err){fail++;noteWriteError(err)}
    finally{MPJ.busy.delete(k)}
  }
  if(said.length||fail){mpInvalidate();if(typeof fillMp==='function'&&(S.view==='mplan'||S.view==='mplanins'))fillMp()}
  const [y,m]=month.split('-').map(Number);
  if(fail)toast(`ส่งไป Master Plan ไม่สำเร็จบางส่วน · ลองบันทึกใบรับคำร้องอีกครั้ง`);
  else if(said.length)toast(`ส่ง ${pn} ไป Master Plan เดือน ${TH_MON_FULL[m-1]} แล้ว · ${said.join(' · ')}`);
}
/* PN No. typed in the open Master Plan (Request No. cell, or the head row of a group): the request with that PN fills this month of the
   sheet with its meters of this page's kind (Flow Meter page ← Flow Meter meters, Instrument page ← Instrument meters) */
async function mpPullJob(v,tab,rowId){
  const pn=mpjPn(v);if(!PLAN_RE.test(pn)||!can('edit')||!S.mpRows)return;
  const j=S.jobs.find(x=>x.state!=='cancelled'&&mpjPn(x.planNo)===pn);if(!j)return;/* no request yet: mpJobSync makes one from the sheet */
  const kind=tab==='ins'?'Instrument':'Flow Meter';
  if(!(j.items||[]).some(it=>String(it.tag||'').trim()&&jbItemKind(it,j)===tab)){toast(`ใบรับคำร้อง ${pn} ไม่มีเครื่อง ${kind} · ไม่มีอะไรให้ดึง`);return}
  const k='pull|'+tab+'|'+pn;if(MPJ.busy.has(k))return;MPJ.busy.add(k);
  try{const r=await mpjFill(j,tab,mpMonth(),S.mpRows.slice(),rowId);mpInvalidate();fillMp();
    const left=rowId&&S.mpRows.some(x=>x.id===rowId&&!String(x.tag||'').trim());/* every meter was in the sheet already: the typed row is still empty */
    toast(left&&!r.added?`${pn} · เครื่อง ${kind} ของใบนี้อยู่ในตารางครบแล้ว · แถวที่พิมพ์ยังว่าง ลบได้ที่ ×`
      :r.added||r.filled?`ดึงจากใบรับคำร้อง ${pn} แล้ว · ${kind}${r.added?` ${r.added} เครื่อง`:''}${r.filled?` ${r.added?'· ':''}เติม ${r.filled} แถว`:''}`:`${pn} · เครื่องใน Master Plan ตรงกับใบรับคำร้องแล้ว`)}
  catch(err){toast(`ดึงจากใบรับคำร้องไม่สำเร็จ: ${errText(err)}`);noteWriteError(err)}
  finally{MPJ.busy.delete(k)}
}