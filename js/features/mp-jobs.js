'use strict';
/* BU1 Weekly Plan · Master Plan ↔ ใบรับคำร้องขอรับบริการสอบเทียบ
   1) Master Plan → request (user, 27 Nov 2026: "พอเวลามีคนไปกรอก Master Plan ทั้ง Flow Meter และ
   Instrument พอกรอก Request No. ให้ส่งข้อมูลไปหา ใบรับคำร้องอัตโนมัติ"; chose: no request with that PN yet → make one, state รับงานแล้ว
   (accepted) with PN = Request No. · a request already there → add the meters it does not have and fill only empty fields, never overwrite
   what Sale typed · Instrument rows make / fill Instrument requests, shown in the list like the others · anyone who may edit Master Plan).
   mpSave (js/views/master-plan.js) calls mpJobSoon(row, tab) after every saved change; the Request No. is gathered for 1.5 s, then
   mpJobSync(pn) (v4.83.0: both kinds) reads every row of the open month with that Request No. and writes the request once (Store.set / Store.update →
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
/* several ticks (v4.67.1): any On-site / Mobile = ไปหน้างานด้วย, In-house only = Cal อย่างเดียว */
/* v4.82.1: In-house + On-site / Mobile = 'both' (Cal + ไปหน้างาน), On-site / Mobile only = 'site', In-house only = 'cal' */
const mpjSvcOf=t=>{const l=jbSvcList(t);const site=l.includes('onsite')||l.includes('mobile');return site&&l.includes('inhouse')?'both':site?'site':l.includes('inhouse')?'cal':''};
/* the sheet's choice back into the request's ticks: Cal อย่างเดียว = In-house only · ไปหน้างานด้วย = keeps its ticks, adds On-site when none goes to site */
const mpjSvcMerge=(t,s)=>{const l=jbSvcList(t);if(s==='cal')return 'inhouse';
  const site=l.filter(x=>x==='onsite'||x==='mobile');const go=site.length?site:['onsite'];/* keeps the request's On-site / Mobile ticks */
  if(s==='site')return jbSvcList(go.join(',')).join(',');if(s==='both')return jbSvcList(['inhouse'].concat(go).join(',')).join(',');return l.join(',')};
const mpjSvcType=s=>s==='cal'?'inhouse':s==='site'?'onsite':s==='both'?'inhouse,onsite':'';
const mpjPn=v=>String(v||'').trim().toUpperCase();
function mpJobSoon(row,tab){
  if(!row||!can('edit'))return;const pn=mpjPn(row.reqNo);if(!pn)return;
  if(!PLAN_RE.test(pn)){if(!MPJ.warned.has(pn)){MPJ.warned.add(pn);toast(`Request No. "${row.reqNo}" ไม่ใช่รูปแบบ PN-YY-NNNN · ไม่ได้ส่งไปใบรับคำร้อง`)}return}
  /* v4.83.0: one Master Plan — gathered per PN (both kinds at once, so a new request is made once with all its meters) */
  const k='sync|'+pn;clearTimeout(MPJ.wait.get(k));MPJ.wait.set(k,setTimeout(()=>{MPJ.wait.delete(k);mpJobSync(pn)},1500));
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
async function mpJobSync(pn){
  const k='sync|'+pn;if(MPJ.busy.has(k))return mpJobSoon({reqNo:pn},'');
  if(S.mode==='live'&&!S.jobsReady){setTimeout(()=>mpJobSync(pn),3000);return}/* the requests must be loaded, or a second one would be made */
  const rows=(S.mpRows||[]).filter(r=>mpjPn(r.reqNo)===pn);if(!rows.length)return;
  /* v4.83.0: both kinds of the one sheet — each row as a meter of its own kind */
  const pairs=rows.filter(r=>String(r.tag||'').trim()).map(r=>[r,mpjItem(r,mpKind(r))]);const items=pairs.map(p=>p[1]);
  const insRows=rows.filter(r=>mpKind(r)==='ins');
  const top={customer:mpjFirst(rows,'cust'),sale:mpjFirst(rows,'sale')};
  if(insRows.length){top.location=mpjFirst(insRows,'plant');top.contact=mpjFirst(insRows,'contact')}
  const svc=mpjFirst(rows,'svc');const svcDirty=['fm','ins'].some(x=>MPJ.svcDirty.has(x+'|'+pn));MPJ.svcDirty.delete('fm|'+pn);MPJ.svcDirty.delete('ins|'+pn);
  const tab=insRows.length===rows.length?'ins':'fm';
  const job=S.jobs.find(j=>j.state!=='cancelled'&&mpjPn(j.planNo)===pn);const now=new Date().toISOString();const src='Master Plan';
  /* a JOB No. that is malformed or used by another meter stays in the sheet only */
  const bad=[];items.forEach(it=>{if(it.jobNo&&!mpjJobNoFree(it.jobNo,(job&&(job.items||[]).find(x=>mdKey(x.tag)===mdKey(it.tag))||{}).id)){bad.push(it.jobNo);it.jobNo=''}});
  if(bad.length)toast(`JOB No. ${bad.join(', ')} ไม่ได้ส่งไปใบรับคำร้อง · ต้องเป็นรูปแบบ JB26-LAB3-0001 และไม่ซ้ำกับเครื่องอื่น`);
  MPJ.busy.add(k);
  try{
    if(!job){
      const id=newId('jb');const jobNo=nextJobNo();
      const data={jobNo,state:'accepted',planNo:pn,workYear:'20'+jbPnYear(pn),line:jbLineOfItems(items,tab),svcType:mpjSvcType(svc),customer:top.customer,location:top.location||'',contact:top.contact||'',contactTel:'',sale:top.sale,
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
    const list=(job.items||[]).map(x=>Object.assign({},x));const tk=(kd,tag)=>kd+'|'+mdKey(tag);/* a meter = kind + Tag (v4.83.0: both kinds in one sheet) */
    const byTag=new Map(list.map(x=>[tk(jbItemKind(x,job),x.tag),x]));
    pairs.forEach(([r,it])=>{
      /* a row linked to a meter (itemId, v4.74.2) is that meter: a Tag changed in the sheet renames it instead of adding a second one */
      const linked=r.itemId?list.find(x=>x.id===r.itemId):null;const have=linked||byTag.get(tk(it.kind,it.tag));
      if(linked&&mdKey(linked.tag)!==mdKey(it.tag)){byTag.delete(tk(it.kind,linked.tag));linked.tag=it.tag;byTag.set(tk(it.kind,it.tag),linked);filled++}
      if(!have){list.push(Object.assign({id:newId('u')},it));byTag.set(tk(it.kind,it.tag),list[list.length-1]);added++;return}
      Object.entries(it).forEach(([f,v])=>{if(f==='witness'||f==='product'||f==='kind'||!v)return;
        if(f==='jobNo'?mpjJobNo(have.jobNo)!==v:!String(have[f]||'').trim()){have[f]=v;filled++}})});
    if(added||filled){patch.items=list;patch.qty=`${list.length} เครื่อง`;const ln=jbLineOfItems(list,job.line);if(ln!==job.line)patch.line=ln}/* Instrument meters added to a Flow Meter request make it fm,ins */
    Object.entries(top).forEach(([f,v])=>{if(v&&!String(job[f]||'').trim()){patch[f]=v;filled++}});
    /* the head row's Cal / หน้างาน changed: the request's ความต้องการรับบริการ follows (Mobile stays Mobile for ไปหน้างาน) */
    if(svcDirty&&svc&&mpjSvcOf(job.svcType)!==svc){patch.svcType=mpjSvcMerge(job.svcType,svc);filled++}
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
  const base={reqNo:mpjPn(j.planNo),jobNo:mpjJobNo(it.jobNo),svc:mpjSvcOf(j.svcType),cust:s(j.customer),tag:s(it.tag),type:tab==='ins'?s(it.type):mpjMpType(it.type),sale:s(j.sale),itemId:it.id||''};/* itemId = the request's meter (v4.74.2) */
  if(tab==='ins')return Object.assign(base,{lab:s(it.lab),plant:s(it.plant),range:s(it.range),remove:mpjDM(it.remove),cal:mpjDM(it.cal),install:mpjDM(it.install),bu:s(it.bu),rs:s(it.rs),contact:contactName(contactOf(j))});
  return Object.assign(base,{size:s(it.size).replace(/"$/,'')});
}
/* the meters of kind tab of request j into one month of that Master Plan (rows = the month's rows). New meters = new rows, or the
   empty row the person is typing in (anchorId, a row without a Tag); a meter already there (same PN + Tag) gets its empty cells,
   its JOB No. and Cal / หน้างาน; every other row of the group gets the request's Cal / หน้างาน too. → {added, filled} */
/* v4.74.2 (user, 2 Dec 2026: "กรอก flow meter ไป 1 ตัว แต่ทำไมใน master plan โผล่มา 3 ตัว" — the TAG was corrected after sending, and every
   save matched by PN + Tag, so each spelling became a new row; chose: link a row to its meter · a changed Tag renames the row · a wanted date
   moved to another month moves rows that have no day codes yet (rows with codes stay) · removed meters only warn · a check button for the
   rows already doubled). A row's itemId = the request item's id. Match order: itemId → an unlinked row with the Tag → an unlinked row with
   the meter's previous Tag (opt.prev {itemId: oldTag}, from saveJob). opt.all = the PN's rows of every month (to find / move a meter's row). */
const mpHasDays=r=>Object.values(r.days||{}).some(v=>String(v==null?'':v).trim());
async function mpjFill(j,tab,month,rows,anchorId,opt){
  opt=opt||{};const prev=opt.prev||{};
  /* v4.83.0: one Master Plan — rows of both kinds in `rows` (old Instrument rows marked _ent 'mpins'); this call handles the rows of kind tab,
     new rows go to mpfm with kind 'ins' for Instrument, an existing row is written back to its own store */
  const pn=mpjPn(j.planNo);const key='all|'+month;const now=new Date().toISOString();
  const mine=(j.items||[]).filter(it=>String(it.tag||'').trim()&&jbItemKind(it,j)===tab);const ids=new Set(mine.map(it=>it.id));
  const grp=rows.filter(r=>mpjPn(r.reqNo)===pn&&mpKind(r)===tab);
  const byItem=new Map(grp.filter(r=>r.itemId&&ids.has(r.itemId)).map(r=>[r.itemId,r]));
  const free=grp.filter(r=>!r.itemId||!ids.has(r.itemId));/* rows not linked to a meter of this request yet */
  const byTag=new Map(free.filter(r=>String(r.tag||'').trim()).map(r=>[mdKey(r.tag),r]));
  const other=(opt.all||[]).filter(r=>r.month&&r.month!==month&&mpjPn(r.reqNo)===pn&&mpKind(r)===tab);
  let order=rows.reduce((a,r)=>Math.max(a,Number(r.order)||0),0);
  let no=grp.reduce((a,r)=>Math.max(a,/^\d+$/.test(String(r.fm||''))?Number(r.fm):0),0);/* Flow meter No. runs on inside the request */
  /* the row typed into (no Tag yet): an mpfm row takes either kind, an older mpins row only Instrument meters */
  let anchor=anchorId?rows.find(r=>r.id===anchorId&&!String(r.tag||'').trim()&&(mpRowEnt(r)==='mpfm'||tab==='ins')):null;
  const svc=mpjSvcOf(j.svcType);const done=new Set();const used=new Set();let added=0,filled=0,moved=0;const kept=[];
  const put=async(id,row,ent)=>{await Store.set(ent||'mpfm',id,mpStored(row));done.add(id);
    if(S.mpKey===key&&S.mpRows){const x=S.mpRows.find(r=>r.id===id);if(x)Object.assign(x,row);else S.mpRows.push(Object.assign({id},row))}
    if(rows!==S.mpRows&&row.month===month){const y=rows.find(r=>r.id===id);if(y)Object.assign(y,row);else rows.push(Object.assign({id},row))}};/* the next kind of the same request sees the rows just written (order) */
  for(const it of mine){const want=mpjRowOf(it,j,tab);const old=prev[it.id];
    let have=byItem.get(it.id)||null;
    if(!have){const t=byTag.get(mdKey(want.tag))||(old?byTag.get(mdKey(old)):null);if(t&&!used.has(t.id))have=t}
    if(have)used.add(have.id);
    /* not in this month: the meter's row in another month moves here while its day cells are still empty */
    if(!have&&other.length){const tk=x=>mdKey(x.tag);
      const o=other.find(r=>r.itemId===it.id)||other.find(r=>(!r.itemId||!ids.has(r.itemId))&&(tk(r)===mdKey(want.tag)||(old&&tk(r)===mdKey(old))));
      if(o){if(mpHasDays(o)){kept.push(`${want.tag} (${o.month})`);continue}
        const {id,...d}=Object.assign({},o,Object.fromEntries(Object.entries(want).filter(([,v])=>v)),{month,order:++order,updatedAt:now,updatedBy:S.me||null});
        await put(id,d,mpRowEnt(o));if(S.mpRows&&S.mpKey==='all|'+o.month)S.mpRows=S.mpRows.filter(r=>r.id!==id);moved++;continue}}
    if(!have){
      if(anchor){const a=anchor;anchor=null;const fill=Object.fromEntries(Object.entries(want).filter(([f,v])=>v&&!String(a[f]||'').trim()));
        if(tab==='fm'&&!String(a.fm||'').trim())fill.fm=String(++no);if(mpRowEnt(a)==='mpfm')fill.kind=tab==='ins'?'ins':'';
        const {id,...d}=Object.assign({},a,fill,{updatedAt:now,updatedBy:S.me||null});await put(id,d,mpRowEnt(a));byTag.set(mdKey(want.tag),Object.assign({id},d));added++;continue}
      const id=newId('mp');const fields=tab==='ins'?MPI_FIELDS:MP_FIELDS;
      const row=Object.assign({month,order:++order,kind:tab==='ins'?'ins':''},Object.fromEntries(fields.map(f=>[f,''])),want,tab==='fm'?{fm:String(++no)}:{},{days:{},createdAt:now,createdBy:S.me||null});
      await put(id,row);byTag.set(mdKey(want.tag),Object.assign({id},row));added++;continue}
    /* JOB No. / Cal-หน้างาน / the link follow the request; a Tag corrected in the request renames the row (v4.74.2); other cells only when empty */
    const patch={};Object.entries(want).forEach(([f,v])=>{if(!v)return;
      if(f==='jobNo'||f==='svc'||f==='itemId'?String(have[f]||'').toUpperCase()!==String(v).toUpperCase():f==='tag'?mdKey(have.tag)!==mdKey(v):!String(have[f]||'').trim())patch[f]=v});
    if(!Object.keys(patch).length)continue;
    const {id,...d}=Object.assign({},have,patch,{updatedAt:now,updatedBy:S.me||null});await put(id,d,mpRowEnt(have));filled++}
  if(svc)for(const r of grp){if(done.has(r.id)||r.svc===svc)continue;const {id,...d}=Object.assign({},r,{svc,updatedAt:now,updatedBy:S.me||null});await put(id,d,mpRowEnt(r));filled++}
  return {added,filled,moved,kept};
}
/* ---------- JOB No. linked across the system (user, 1 Dec 2026: "job no. ของทั้ง flow meter และ instrument จาก ใบคำร้องไปไว้ที่ master plan
   พอกรอกให้ link ข้อมูลถึงกันทั้งระบบ"; chose request + Master Plan of every month · plans (Weekly plan calibration / instrument) · Check
   Sheet · search / QR / Lab · the value changed last wins). One meter = PN + Tag (mdKey) + kind. jobNoLink writes the value to every
   place that holds that meter and differs: the request's item, every Master Plan row of that tab with that Request No. (Store.where
   reqNo, any month) and every plan of that Plan No. (calItems / insItems). Callers check the format (JB_JOBNO_RE) and that no other
   meter holds it (mpjJobNoFree) first; skip = {job, mp:rowId, task:taskId} = the place the person just wrote. Check Sheets / Lab /
   search read the request's item, so they follow without a write. → the places written */
async function jobNoLink(o){
  const pn=mpjPn(o.pn),key=mdKey(o.tag||''),kind=o.kind==='ins'?'ins':'fm',v=mpjJobNo(o.jobNo),skip=o.skip||{};
  if(!pn||!key||!can('edit'))return [];const now=new Date().toISOString();const done=new Set();
  try{
    const job=S.jobs.find(j=>j.state!=='cancelled'&&mpjPn(j.planNo)===pn);
    const item=job&&(job.items||[]).find(it=>mdKey(it.tag)===key&&jbItemKind(it,job)===kind);
    /* o.open (v4.71.0) = the เปิด JOB record when this write opens the meter's JOB (it had no number) */
    if(item&&!skip.job&&mpjJobNo(item.jobNo)!==v){const add=Object.assign({jobNo:v},o.open&&!mpjJobNo(item.jobNo)&&v?{jobOpen:o.open}:{});
      await Store.update('jobs',job.id,{items:job.items.map(it=>it===item?Object.assign({},it,add):it),updatedAt:now,updatedBy:S.me||null});done.add('ใบรับคำร้อง')}
    /* v4.83.0: both stores, rows of this kind (an older Instrument row is updated in mpins) */
    const seen=new Map();
    (await mpReadWhere('reqNo',pn)).forEach(r=>seen.set(r.id,r));
    if(S.mpRows)S.mpRows.filter(r=>mpjPn(r.reqNo)===pn).forEach(r=>seen.set(r.id,r));
    for(const r of seen.values()){if(r.id===skip.mp||mpKind(r)!==kind||mdKey(r.tag)!==key||mpjJobNo(r.jobNo)===v)continue;
      await Store.update(mpRowEnt(r),r.id,{jobNo:v,updatedAt:now,updatedBy:S.me||null});
      if(S.mpRows){const x=S.mpRows.find(y=>y.id===r.id);if(x)x.jobNo=v}if(typeof wsMpPatch==='function')wsMpPatch(r.id,{jobNo:v});done.add('Master Plan')}
    if(done.has('Master Plan'))mpInvalidate();
    const tasks=new Map();(await Store.where('tasks','planNo','==',pn)).forEach(t=>tasks.set(t.id,t));
    (S.tasks||[]).filter(t=>mpjPn(t.planNo)===pn).forEach(t=>tasks.set(t.id,t));
    for(const t of tasks.values()){if(t.id===skip.task)continue;const k=kind==='ins'?'insItems':'calItems';
      const l=kind==='ins'?insOf(t):calOf(t);if(!l.some(x=>mdKey(x.tag)===key&&mpjJobNo(x.jobNo)!==v))continue;
      await Store.update('tasks',t.id,Object.assign({[k]:l.map(x=>mdKey(x.tag)===key?Object.assign({},x,{jobNo:v}):x)},meta()));done.add('แผนงาน')}
  }catch(err){toast(`ส่ง JOB No. ไปที่อื่นไม่สำเร็จ: ${errText(err)}`);noteWriteError(err)}
  return [...done];
}
/* the meter's JOB No. as the request holds it (falls back to the value kept in the place itself) */
function jobNoOf(pn,tag,kind,fallback){const P=mpjPn(pn),key=mdKey(tag||'');
  const job=P&&key?S.jobs.find(j=>j.state!=='cancelled'&&mpjPn(j.planNo)===P):null;const it=job&&(job.items||[]).find(x=>mdKey(x.tag)===key&&(!kind||jbItemKind(x,job)===kind));
  return mpjJobNo((it&&it.jobNo)||fallback||'')}
/* a JOB No. scanned / searched: the request that holds it and the meter */
function jobNoFind(no){const v=mpjJobNo(no);if(!v)return null;for(const j of S.jobs){const it=(j.items||[]).find(x=>mpjJobNo(x.jobNo)===v);if(it)return {job:j,item:it}}return null}

/* ---------- ใบรับคำร้องเข้ามาใหม่ (user, 1 Dec 2026: "หน้า master plan เวลาใบคำร้องถูกส่งมาให้โชว์ด้วยว่า มีใบคำร้องอะไรเข้ามาใหม่";
   chose: until someone presses รับทราบ (shared by the team) · a box on the page + "ใหม่" on the group row + a count on the menu + a bell
   notice · new requests and requests whose meters were added). jbToMp writes job.mpIn {at, kind 'new' | 'add', fm, ins, month} when it
   added rows (kind new = the PN had no row there before; an unacknowledged mpIn keeps adding up); รับทราบ writes job.mpAck {at, by}.
   Open = mpIn newer than mpAck. Both fields are skipped by the ISO history (iso.js ISO_SKIP). */
const mpInOpen=j=>!!(j&&j.mpIn&&j.mpIn.at&&j.state!=='cancelled'&&(!j.mpAck||String(j.mpAck.at||'')<String(j.mpIn.at)));
const mpInList=()=>(S.jobs||[]).filter(mpInOpen).sort((a,b)=>String(b.mpIn.at).localeCompare(String(a.mpIn.at)));
const mpInKind=j=>j.mpIn.kind==='new'?'ใบใหม่':`เพิ่ม ${(Number(j.mpIn.fm)||0)+(Number(j.mpIn.ins)||0)} เครื่อง`;
async function mpInAck(ids){
  if(!can('edit'))return;const now=new Date().toISOString();let n=0;
  for(const id of ids){const j=jbById(id);if(!mpInOpen(j))continue;
    try{await Store.update('jobs',id,{mpAck:{at:now,by:S.me||null}});n++}catch(err){toast(errText(err));noteWriteError(err);break}}
  if(n){toast(`รับทราบใบรับคำร้อง ${n} ใบแล้ว`);render()}
}
/* "ไปที่แถว": the month of the request, then the group row is scrolled to and flashed once it is drawn (v4.83.0: one page, every kind shown) */
let mpInGoT=null;
function mpInGo(tab,month,pn){
  if(month)S.mp.month=month;S.mp.q='';S.mp.svc='';S.mp.kind='';S.anim='view';
  if(S.view!=='mplan')goView('mplan');else render();
  clearInterval(mpInGoT);let n=0;
  mpInGoT=setInterval(()=>{const el=document.querySelector(`#mpBody [data-mp-grp-row="${CSS.escape(pn)}"]`);/* a sheet row or a card (v4.72.0) */
    if(el){clearInterval(mpInGoT);el.scrollIntoView({block:'center',behavior:reduceMotion()?'auto':'smooth'});el.classList.add('mp-flash');setTimeout(()=>el.classList.remove('mp-flash'),2400)}
    else if(++n>40)clearInterval(mpInGoT)},250);
}
function mpInboxHtml(){
  const list=mpInList();if(!list.length)return '';const ed=can('edit');
  const when=at=>{const d=new Date(at);return isNaN(d)?'':`${fmtShort(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`};
  const row=j=>{const m=j.mpIn;const fm=Number(m.fm)||0,ins=Number(m.ins)||0;const [y,mo]=String(m.month||'').split('-').map(Number);
    return `<li><span class="mpi-k ${m.kind==='new'?'new':'add'}">${esc(mpInKind(j))}</span>
      <button type="button" class="lnk mono mpi-pn" data-job-open="${esc(j.id)}" title="เปิดใบรับคำร้อง">${esc(j.planNo||'')}</button>
      <span class="mpi-t"><b>${esc(j.customer||'—')}</b><small>${[j.sale?'Sale '+j.sale:'',fm?`Flow Meter ${fm}`:'',ins?`Instrument ${ins}`:'',mo?`${TH_MON_FULL[mo-1]} ${y+543}`:'',when(m.at)].filter(Boolean).map(esc).join(' · ')}</small></span>
      <span class="mpi-a"><button type="button" class="btn sm" data-mpin-go="all|${esc(m.month||'')}|${esc(String(j.planNo||'').toUpperCase())}">ไปที่แถว</button>${ed?`<button type="button" class="btn sm primary" data-mpin-ack="${esc(j.id)}">รับทราบ</button>`:''}</span></li>`};
  return `<section class="mp-inbox" aria-label="ใบรับคำร้องเข้ามาใหม่"><header><b>📥 ใบรับคำร้องเข้ามาใหม่ <span class="mpi-n">${list.length}</span></b><small>Sale ส่งแล้วระบบลงแถวใน Master Plan ให้ · ตรวจแล้วกด "รับทราบ" (ทั้งทีมเห็นตรงกัน)</small>${ed&&list.length>1?'<button type="button" class="btn sm ghost" data-mpin-ack="all">รับทราบทั้งหมด</button>':''}</header>
    <ul>${list.slice(0,12).map(row).join('')}</ul>${list.length>12?`<p class="hint">และอีก ${list.length-12} ใบ</p>`:''}</section>`;
}
/* the "ใหม่" chip on a group row */
const mpInTag=pn=>{const j=mpInList().find(x=>String(x.planNo||'').toUpperCase()===pn);
  return j&&((Number(j.mpIn.fm)||0)+(Number(j.mpIn.ins)||0))?`<span class="mpi-tag" title="${esc(mpInKind(j))} · ยังไม่มีใครกดรับทราบ">ใหม่</span>`:''};
function mpInBadge(){const n=can('edit')?mpInList().length:0;['#mpBadge','#mpBadgeM'].forEach(s=>{const b=$(s);if(b){b.hidden=!n;b.textContent=n}})}
/* bell (notify.js live items, category job): for the Planner */
function mpInNotices(add){if(!isPlanner())return;
  mpInList().forEach(j=>{const m=j.mpIn;add('job','mpin:'+j.id+':'+m.at,m.kind==='new'?'ใบรับคำร้องเข้า Master Plan ใหม่':'ใบรับคำร้องเพิ่มเครื่องเข้า Master Plan',
    `${j.planNo} · ${j.customer||'—'}${m.fm?` · Flow Meter ${m.fm}`:''}${m.ins?` · Instrument ${m.ins}`:''} · เปิด Master Plan แล้วกดรับทราบ`,{t:'view',v:'mplan'},{pn:j.planNo||'',cu:j.customer||''})})}
document.addEventListener('click',e=>{
  const g=e.target.closest('[data-mpin-go]');if(g){const [tab,month,pn]=g.dataset.mpinGo.split('|');mpInGo(tab,month,pn);return}
  const a=e.target.closest('[data-mpin-ack]');if(a){a.disabled=true;mpInAck(a.dataset.mpinAck==='all'?mpInList().map(j=>j.id):[a.dataset.mpinAck]);return}
});

/* request → Master Plan (v4.83.0: one sheet; the month's rows of both stores are read once, then each kind is filled) */
async function jbToMp(j,opt){
  if(!j||j.state==='cancelled'||!can('edit'))return;const pn=mpjPn(j.planNo);if(!PLAN_RE.test(pn))return;
  const items=(j.items||[]).filter(it=>String(it.tag||'').trim());if(!items.length)return;
  const month=String(j.wantFrom||ymd(new Date())).slice(0,7);const said=[];let fail=0;const got={fm:0,ins:0};let had=false;const kept=[];
  const key='all|'+month;const k='to|'+key+'|'+pn;if(MPJ.busy.has(k))return;MPJ.busy.add(k);
  try{
    let rows,all;
    try{rows=S.mpKey===key&&S.mpRows?S.mpRows.slice():await mpReadWhere('month',month);
      if(rows.some(r=>mpjPn(r.reqNo)===pn))had=true;
      /* the PN's rows of every month (v4.74.2): a meter already placed in another month is moved / kept there, never doubled */
      const m=new Map((await mpReadWhere('reqNo',pn)).map(r=>[r.id,r]));rows.filter(r=>mpjPn(r.reqNo)===pn).forEach(r=>m.set(r.id,r));all=[...m.values()]}
    catch(err){fail++;noteWriteError(err)}
    if(rows)for(const tab of ['fm','ins']){
      if(!items.some(it=>jbItemKind(it,j)===tab))continue;
      try{
        const r=await mpjFill(j,tab,month,rows,null,{all,prev:(opt&&opt.prev)||{}});got[tab]+=r.added;kept.push(...r.kept);
        if(r.added||r.filled||r.moved)said.push(`${tab==='ins'?'Instrument':'Flow Meter'}${r.added?` เพิ่ม ${r.added} เครื่อง`:''}${r.moved?` ย้ายมาเดือนนี้ ${r.moved} แถว`:''}${r.filled?` ${r.added||r.moved?'· ':''}ปรับ ${r.filled} แถว`:''}`);
      }catch(err){fail++;noteWriteError(err)}
    }
  }finally{MPJ.busy.delete(k)}
  if(said.length||fail){mpInvalidate();if(typeof fillMp==='function'&&S.view==='mplan')fillMp()}
  /* rows were added: the request shows as "เข้ามาใหม่" on the Master Plan page until someone presses รับทราบ */
  if(j.id&&(got.fm||got.ins)){const cur=jbById(j.id)||j;const open=mpInOpen(cur);const p=open?cur.mpIn:{};
    const mpIn={at:new Date().toISOString(),kind:open?p.kind:(had||cur.mpIn?'add':'new'),fm:(Number(p.fm)||0)+got.fm,ins:(Number(p.ins)||0)+got.ins,month};
    try{await Store.update('jobs',j.id,{mpIn})}catch(err){noteWriteError(err)}}
  const [y,m]=month.split('-').map(Number);
  if(fail)toast(`ส่งไป Master Plan ไม่สำเร็จบางส่วน · ลองบันทึกใบรับคำร้องอีกครั้ง`);
  else if(said.length)toast(`ส่ง ${pn} ไป Master Plan เดือน ${TH_MON_FULL[m-1]} แล้ว · ${said.join(' · ')}`);
  if(kept.length)setTimeout(()=>toast(`${pn}: ${kept.join(', ')} ลงรหัสในช่องวันไว้แล้วในเดือนเดิม · ไม่ได้ย้าย — ปรับที่หน้า Master Plan เองถ้าต้องเลื่อน`),1600);
}
/* the Planner changed a PN issued when Sale sent the request (v4.65.0): the rows of that month (both stores since v4.83.0) that carry the old
   Request No. take the new one (BU1 rows only, by id; nothing deleted) */
async function mpjRenamePn(oldPn,newPn,month){
  const a=mpjPn(oldPn),b=mpjPn(newPn);if(!a||!b||a===b||!can('edit'))return;const now=new Date().toISOString();let n=0;const key='all|'+month;
  try{const rows=S.mpKey===key&&S.mpRows?S.mpRows.slice():await mpReadWhere('month',month);
    for(const r of rows.filter(x=>mpjPn(x.reqNo)===a)){await Store.update(mpRowEnt(r),r.id,{reqNo:b,updatedAt:now,updatedBy:S.me||null});
      if(S.mpKey===key&&S.mpRows){const x=S.mpRows.find(y=>y.id===r.id);if(x)x.reqNo=b}n++}}
  catch(err){noteWriteError(err)}
  if(n){mpInvalidate();if(typeof fillMp==='function'&&S.view==='mplan')fillMp();toast(`Master Plan: เปลี่ยน Request No. ${a} → ${b} แล้ว ${n} แถว`)}
}
/* PN No. typed in the open Master Plan (Request No. cell, or the head row of a group): the request with that PN fills this month of the
   sheet with its meters — v4.83.0: both kinds (tab null), the typed row takes the first meter of its own kind first */
async function mpPullJob(v,tab,rowId){
  const pn=mpjPn(v);if(!PLAN_RE.test(pn)||!can('edit')||!S.mpRows)return;
  const j=S.jobs.find(x=>x.state!=='cancelled'&&mpjPn(x.planNo)===pn);if(!j)return;/* no request yet: mpJobSync makes one from the sheet */
  const has=kd=>(j.items||[]).some(it=>String(it.tag||'').trim()&&jbItemKind(it,j)===kd);
  const own=rowId?mpKind(S.mpRows.find(x=>x.id===rowId)):'fm';
  const kinds=(tab?[tab]:[own,own==='fm'?'ins':'fm']).filter(has);
  if(!kinds.length){toast(`ใบรับคำร้อง ${pn} ${tab?`ไม่มีเครื่อง ${MP_KIND[tab]}`:'ยังไม่มีเครื่อง (TAG)'} · ไม่มีอะไรให้ดึง`);return}
  const k='pull|'+pn;if(MPJ.busy.has(k))return;MPJ.busy.add(k);
  try{const rows=S.mpRows.slice();const tot={added:0,filled:0};const said=[];
    for(const kd of kinds){const r=await mpjFill(j,kd,mpMonth(),rows,rowId);tot.added+=r.added;tot.filled+=r.filled;if(r.added||r.filled)said.push(`${MP_KIND[kd]}${r.added?` ${r.added} เครื่อง`:''}${r.filled?` ${r.added?'· ':''}เติม ${r.filled} แถว`:''}`)}
    mpInvalidate();fillMp();
    const left=rowId&&S.mpRows.some(x=>x.id===rowId&&!String(x.tag||'').trim());/* every meter was in the sheet already: the typed row is still empty */
    toast(left&&!tot.added?`${pn} · เครื่องของใบนี้อยู่ในตารางครบแล้ว · แถวที่พิมพ์ยังว่าง ลบได้ที่ ×`
      :said.length?`ดึงจากใบรับคำร้อง ${pn} แล้ว · ${said.join(' · ')}`:`${pn} · เครื่องใน Master Plan ตรงกับใบรับคำร้องแล้ว`)}
  catch(err){toast(`ดึงจากใบรับคำร้องไม่สำเร็จ: ${errText(err)}`);noteWriteError(err)}
  finally{MPJ.busy.delete(k)}
}
