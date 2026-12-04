'use strict';
/* BU1 Weekly Plan · Safety Training notices (v4.87.0, user 4 Dec 2026: "เพิ่มการแจ้งเตือนของ safety training ด้วย").
   Done after a context reset without questions, defaults picked. Hooked into js/features/notify.js (category safety):
   - events (snapshot NTF.snap.r = request id → status|date|session|time): a request this person cares about moved a step
     (ส่งคำขอจองอบรม · นัดอบรม + date · รอรับบัตร · เสร็จสิ้น · ยกเลิก), or its training date / time changed; the Planner also hears
     of a new request sent by someone else. "Cares about" = Planner, the one who sent it, or a person in it (ฉันคือพนักงาน → HR code).
     A cancel made in this browser (rqCancel → SFN.self) is not announced back.
   - live: training today / tomorrow (scheduled) · the Planner's "บัตร Safety ต้องต่ออายุ" summary (sfRenew of the Safety page) ·
     my own card ending soon / ended (sfRenew, ฉันคือพนักงาน linked to HR). The plans' card check (live card:<plan>) stays in notify.js.
   Reads: the same cached loads as the Safety page (requests + HR list), in the background at most every 5 minutes, only on the central
   database, signed in, for levels that see Safety (safetyOk) and while the category is on. Nothing is written. */
const SFN={self:new Set(),at:0,busy:false};
const SFN_EVERY=300000;
const sfnOn=()=>typeof sfReady==='function'&&sfReady()&&typeof safetyOk==='function'&&safetyOk()&&ntfCatOn('safety');
function sfnLoad(){
  if(!sfnOn()||SFN.busy||Date.now()-SFN.at<SFN_EVERY)return;
  SFN.busy=true;SFN.at=Date.now();
  Promise.all([sfLoad('reqs',loadReqs),sfLoad('emps',loadEmps)]).catch(()=>{}).finally(()=>{SFN.busy=false;if(typeof ntfSoon==='function')ntfSoon()});
}
/* this person's HR code (ฉันคือพนักงาน → core.person_id_map) */
const sfnMyEmp=()=>{const id=ntfMeStaff();return id&&SAFE.empOf?SAFE.empOf.get(id)||'':''};
const sfnMine=r=>isPlanner()||(!!ntfMe()&&norm(r.requested_by)===ntfMe())||(!!sfnMyEmp()&&(r.emps||[]).includes(sfnMyEmp()));
const sfnCode=r=>reqCode(r.request_no,r.requested_at,r.id);
const sfnM=r=>({pn:sfnCode(r),cu:r.areaName||'',d:r.training_date?String(r.training_date).slice(0,10):''});
const sfnWhat=r=>[r.certName,RQ_TYPE[r.request_type],r.peopleCount?r.peopleCount+' คน':''].filter(Boolean).join(' · ');
const sfnWhen=r=>[RQ_SESSION[r.session],r.training_time&&'เวลา '+r.training_time,r.bus_time&&'รถออก '+r.bus_time,r.place].filter(Boolean).join(' · ');
/* what the notices compare */
const sfnKey=r=>[r.status||'',r.training_date||'',r.session||'',r.training_time||''].join('|');
function sfnSig(){if(!SF.reqs)return '';let s='|sf'+((SAFE.certs||[]).length)+'.'+(SF.emps?SF.emps.length:0);for(const r of SF.reqs)s+='|r'+r.id+sfnKey(r);return s}
const sfnSnap=()=>SF.reqs?Object.fromEntries(SF.reqs.map(r=>[r.id,sfnKey(r)])):null;
const SFN_ST={booking_sent:['st','ส่งคำขอจองอบรมแล้ว'],scheduled:['sch','นัดอบรมแล้ว'],awaiting_card:['st','อบรมแล้ว · รอรับบัตร'],
  completed:['st','คำขออบรมเสร็จสิ้น'],cancelled:['can','คำขออบรมถูกยกเลิก'],requested:['st','คำขออบรมกลับมาเตรียมเอกสาร'],draft:['st','คำขออบรมเป็น Draft'],
  returned:['ret','แอป Safety ส่งคำขออบรมกลับให้แก้ไข']/* v4.88.0 */};
function sfnEvents(prev,add){
  if(!SF.reqs||!sfnOn())return;
  for(const r of SF.reqs){const p=prev[r.id];const ref={t:'sfreq',id:r.id,date:sfnM(r).d};const m=sfnM(r);
    if(p===undefined){/* a new request: the Planner hears of it when someone else sent it lately */
      if(isPlanner()&&ntfByOther(r.requested_by)&&r.status!=='cancelled'&&Date.now()-new Date(r.requested_at)<2*864e5)
        add('safety','new:'+r.id,'คำขออบรม Safety ใหม่',`${sfnWhat(r)}${r.requested_by?' · ส่งโดย '+ntfWho(r.requested_by):''}`,ref,m);
      continue}
    if(p===sfnKey(r)||!sfnMine(r))continue;
    const [ps,pd,pss,pt]=String(p).split('|');
    if(ps!==r.status){
      if(SFN.self.has(r.id+'|'+r.status))continue;/* moved here (ยกเลิก / ส่งใหม่) */
      const [sub,title]=SFN_ST[r.status]||['st','คำขออบรมเปลี่ยนสถานะ · '+((RQ_STATUS[r.status]||[])[1]||r.status)];
      const body=r.status==='scheduled'?[r.training_date?'อบรม '+sfDate(r.training_date):'',sfnWhen(r),sfnWhat(r)].filter(Boolean).join(' · ')
        :r.status==='awaiting_card'?'รอเจ้าหน้าที่ความปลอดภัยออกบัตร · '+sfnWhat(r)
        :r.status==='returned'?[r.return_reason||r.message_to_planer?'สิ่งที่ต้องแก้: '+(r.return_reason||r.message_to_planer):'',isPlanner()?'แก้แล้วกด ส่งใหม่':'รอ Planner แก้ไข'].filter(Boolean).join(' · '):sfnWhat(r);
      add('safety',sub+':'+r.id,title,body,ref,m)}
    else if(r.status==='scheduled'&&(pd!==(r.training_date||'')||pss!==(r.session||'')||pt!==(r.training_time||'')))
      add('safety','sch:'+r.id,pd!==(r.training_date||'')?'เปลี่ยนวันอบรม Safety':'เปลี่ยนเวลาอบรม Safety',[r.training_date?'อบรม '+sfDate(r.training_date):'',sfnWhen(r)].filter(Boolean).join(' · '),ref,m)}
}
function sfnLive(add){
  if(!sfnOn())return;sfnLoad();
  const td=ymd(new Date()),tm=ymd(addDays(new Date(),1));
  /* training today / tomorrow */
  (SF.reqs||[]).forEach(r=>{const d=r.training_date?String(r.training_date).slice(0,10):'';if(r.status!=='scheduled'||(d!==td&&d!==tm)||!sfnMine(r))return;
    add('safety','tr:'+r.id+':'+d,d===td?'วันนี้มีอบรม Safety':'พรุ่งนี้มีอบรม Safety',[sfnWhen(r),sfnWhat(r)].filter(Boolean).join(' · ')||'ดูรายละเอียดในคำขออบรม',{t:'sfreq',id:r.id,date:d},sfnM(r))});
  /* sent back for edits (v4.88.0): the Planner, until it is sent again */
  if(isPlanner())(SF.reqs||[]).forEach(r=>{if(r.status!=='returned')return;
    add('safety','ret:'+r.id,'คำขออบรมรอแก้ไข · แอป Safety ส่งกลับ',(r.return_reason||r.message_to_planer?'สิ่งที่ต้องแก้: '+(r.return_reason||r.message_to_planer)+' · ':'')+'แก้แล้วกด ส่งใหม่ให้เจ้าหน้าที่',{t:'sfreq',id:r.id},sfnM(r))});
  if(!SAFE.ready||!SF.emps)return;
  const rn=sfRenew();
  /* cards to renew (the Dashboard พื้นที่ box): one summary for the Planner */
  if(isPlanner()&&rn.people){const warn=rn.people-rn.bad;
    add('safety',`renew:${rn.people}:${rn.bad}`,rn.bad?`บัตร Safety หมดอายุ ${rn.bad} คน${warn?` · ใกล้หมด ${warn} คน`:''}`:`บัตร Safety ใกล้หมดอายุ ${warn} คน`,
      rn.groups.slice(0,3).map(g=>`${sfTypeName(g.type)}${g.area?' · '+areaName(g.area):''} (${g.list.length})`).join(', ')+(rn.groups.length>3?` และอีก ${rn.groups.length-3} กลุ่ม`:'')+' · กดเพื่อขออบรมต่ออายุ',
      {t:'view',v:'safety',tab:'dash'})}
  /* my own cards */
  const me=sfnMyEmp();if(!me)return;
  rn.groups.forEach(g=>g.list.forEach(x=>{if(!x.e||x.e.emp_code!==me)return;
    add('safety',`mycard:${g.type}:${g.area}:${x.exp}`,x.k==='bad'?'บัตร Safety ของคุณหมดอายุแล้ว':'บัตร Safety ของคุณใกล้หมดอายุ',
      `${sfTypeName(g.type)}${g.area?' · '+areaName(g.area):''} · หมดอายุ ${sfDate(x.exp)} (${daysLeft(x.exp)})`,{t:'view',v:'safety',tab:'dash'})}));
}
/* a notice about a request: the Safety page, tab คำขอของฉัน, then the request (after the list is read) */
async function sfnOpen(id){
  S.sf.tab='req';goView('safety');
  if(!rqOf(id)){if(!SF.busy.reqs)await sfLoad('reqs',loadReqs,true);for(let i=0;i<80&&SF.busy.reqs;i++)await new Promise(r=>setTimeout(r,250))}
  if(rqOf(id))openRequest(id);else toast('ไม่พบคำขออบรมนี้แล้ว');
}
