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
  const r=(S.lab||[]).find(x=>x.id===itemId)||{jobId:m.j.id,itemId,steps:{}};const steps=Object.assign({},r.steps||{});
  if(on)steps[stage]={at:new Date().toISOString(),by:S.me||null};else delete steps[stage];
  const data=Object.assign({},r,{jobId:m.j.id,itemId,steps},meta());delete data.id;
  try{await Store.set('lab',itemId,data);
    const s=LAB_STAGES.find(x=>x.id===stage);toast(on?`${labName(m)} · ${s.th} แล้ว`:`${labName(m)} · ยกเลิก ${s.th}`)}
  catch(e){toast(errText(e));noteWriteError(e)}
}

/* ---------- page ---------- */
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
  const board=`<div class="lb-board">${cols.map((c,i)=>{const l=inCol(i);return `<section class="lb-col${i===6?' done':''}${l.length?'':' is-empty'}" style="--sc:${i===6?'var(--good)':`color-mix(in srgb,var(--accent) ${40+i*10}%,#7c4dce)`}"><header><i>${i<6?i+1:'✓'}</i><b>${esc(c)}</b><span>${l.length}</span></header><div class="lb-cards">${l.map(labCard).join('')||'<p class="lb-empty">—</p>'}</div></section>`}).join('')}</div>`;
  return `<section class="jbl-bar lbr-bar">${tabs}
      <div class="jbl-stats" role="tablist" aria-label="กรองเครื่อง">${st.map(x=>lbSt('data-lb-k',k,x)).join('')}</div>
      ${labTools(`<label class="lb-all"><input type="checkbox" id="lb-showall"${S.lb.show==='all'?' checked':''}> แสดงส่งคืนแล้วทั้งหมด</label>`)}</section>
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
    return `<li class="${cls}" title="${esc(s.th+(o.at?` · ${labD(o.at)}${o.by?' · '+String(o.by).split('@')[0]:''}${o.src==='qc'?' (QC Check Sheet)':''}`:i===m.cur?' · ขั้นปัจจุบัน':''))}"><i></i></li>`}).join('')}</ol>`;
  return `<article class="lb-card${ins?' ins':''}${m.stay>=7&&m.cur<6&&m.cur>0?' crit':''}"><div class="lb-ch"><b class="mono">${esc(labName(m))}</b>${stay}</div>
    <div class="lb-cm">${esc([m.it.jobNo?m.it.tag:'',ins?'Instrument':m.it.type,m.it.size?String(m.it.size).replace(/"+$/,'')+'"':'',m.it.lab?jbLabCode(m.it.lab):''].filter(Boolean).join(' · '))}</div>
    <div class="lb-cc"><button type="button" class="lnk" data-job-open="${esc(m.j.id)}">${esc(jbNo(m.j))}</button> · ${esc(m.j.customer||'')}</div>
    ${road}${rep}<div class="lb-ca">${qc}${btn}</div></article>`;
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
function labBadge(){const b=$('#labBadge');if(!b)return;let n=0;
  if(labCan()||isPlanner()){if(S.jobsReady&&S.checksReady)n+=labMeters().filter(m=>m.flow&&m.flow[0]==='delay'&&!m.st.rep.at).length;n+=(S.std||[]).filter(s=>stdState(s)==='bad').length}
  b.hidden=!n;b.textContent=n>99?'99+':n}
/* ---------- notices (notify.js calls labNotices from ntfLiveOf) ---------- */
function labNotices(tasks,add){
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
