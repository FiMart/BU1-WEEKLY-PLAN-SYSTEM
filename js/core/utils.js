'use strict';
/* BU1 Weekly Plan · DOM/date/text helpers and master data lookups */
/* ---------- utils ---------- */
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* ผู้ติดต่อ = one field, name and phone together (user, 4 Nov 2026: "ให้ใส่ทั้งชื่อ และ เบอร์ในช่องผู้ติดต่อช่องเดียว … แผนงานเก่าๆ ให้ปรับใส่ในช่องเดียวกันอัตโนมัติ
   และสามารถกดเบอร์และโทรได้เลย"). Older plans keep the phone in contactTel: backend.js merges it when reading and writing. */
const TEL_RE=/(?<!\d)(?:\+?66[\s-]?\d|0\d)(?:[\s-]?\d){7,9}(?:\s*(?:ต่อ|ext\.?|#)\s*\d{1,5})?(?!\d)/gi;
function contactMerge(name,tel){const n=String(name||'').trim(),p=String(tel||'').trim();if(!p)return n;if(!n)return p;const d=p.replace(/\D/g,'');return d&&n.replace(/\D/g,'').includes(d)?n:`${n} ${p}`}
const contactOf=t=>t?contactMerge(t.contact,t.contactTel):'';
/* ใบรับคำร้อง FLS-F-018 (user, 5 Nov 2026): one ผู้ติดต่อ field too; an older row's phone moves in as it is read, and is written that way the next time it is saved */
const contactOne=j=>Object.assign(j,{contact:contactOf(j),contactTel:''});
/* for the places with their own name / phone columns (Check Sheet, Instrument "ชื่อลูกค้า") */
const contactName=s=>String(s||'').replace(TEL_RE,' ').replace(/\s*[,/·]\s*(?=[,/·]|$)/g,' ').replace(/^[\s,/·-]+|[\s,/·-]+$/g,'').replace(/\s{2,}/g,' ');
const contactPhones=s=>(String(s||'').match(TEL_RE)||[]).join(', ');
/* the text, escaped, with every phone number as a link that dials */
function telLinks(s){const t=String(s||'');let out='',i=0;
  t.replace(TEL_RE,(m,pos)=>{out+=esc(t.slice(i,pos));const x=/(?:ต่อ|ext\.?|#)\s*(\d+)$/i.exec(m);const d=(x?m.slice(0,x.index):m).replace(/[^\d+]/g,'');
    out+=`<a class="tel-link" href="tel:${esc(d)}${x?','+esc(x[1]):''}" title="กดเพื่อโทร ${esc(m)}">☎ ${esc(m)}</a>`;i=pos+m.length;return m});
  return out+esc(t.slice(i))}
/* Location opens Google Maps (user, 4 Nov 2026: "เวลาพิมพ์ location ให้สามารถกดแล้วเข้าไป google map ได้"): searched with the customer too, a bare "โรง 3" finds nothing */
const mapUrl=(loc,cust)=>{const l=String(loc||'').trim();if(!l)return '';const c=String(cust||'').trim();return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c?`${l} ${c}`:l)}`};
const mapLink=t=>{const u=t?mapUrl(t.location,t.customer):'';return u?`<a class="map-link" href="${esc(u)}" target="_blank" rel="noopener" title="เปิดใน Google Maps">📍 ${esc(t.location)} ↗</a>`:''};
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseD=s=>{const [y,m,d]=String(s).split('-').map(Number);return new Date(y,(m||1)-1,d||1)};
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const mondayOf=d=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());return addDays(x,-((x.getDay()+6)%7))};
const firstOfMonth=d=>new Date(d.getFullYear(),d.getMonth(),1);
const be=d=>d.getFullYear()+543;
const fmtShort=d=>`${d.getDate()} ${TH_MON[d.getMonth()]}`;
const fmtDay=s=>{const d=parseD(s);return `${TH_DAY[d.getDay()]} ${fmtShort(d)}`};
const fmtDayY=s=>{const d=parseD(s);return `${TH_DAY[d.getDay()]} ${fmtShort(d)} ${String(be(d)).slice(-2)}`};
const toMin=t=>{const [h,m]=String(t||'0:0').split(':').map(Number);return (h||0)*60+(m||0)};
const newId=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const norm=s=>String(s||'').trim().toLowerCase();
const detailOf=t=>String(t.detail!=null?t.detail:(t.title||''));
const headline=t=>detailOf(t).split('\n').map(x=>x.trim()).find(Boolean)||'';
const safeColor=c=>/^#[0-9a-fA-F]{6}$/.test(String(c||''))?c:'#8a979c';
/* สีของแผน (user, 9 Oct 2026): job types have no colour any more. A plan uses its own colour (task.color ↔ data.bu1wp.color),
   else one taken from its Plan No. (the same Plan No. always gets the same colour), else grey; leave is always grey */
const PLAN_COLORS=['#2a78d6','#1baf7a','#7148c9','#eb6834','#d55181','#0e8fa3','#c27c0e','#3f9b3a','#d03b3b','#5b6b8c','#8a5cf6','#b4589f'];
const NEUTRAL_COLOR='#8a979c';
const planNoColor=pn=>{const k=String(pn||'').trim().toUpperCase();if(!k)return '';let h=0;for(const ch of k)h=(h*31+ch.charCodeAt(0))>>>0;return PLAN_COLORS[h%PLAN_COLORS.length]};
const ownColor=t=>t&&/^#[0-9a-fA-F]{6}$/.test(String(t.color||''))?t.color:'';
const planColor=t=>!t||isLeave(t)?NEUTRAL_COLOR:ownColor(t)||planNoColor(t.planNo)||NEUTRAL_COLOR;
const isWorking=t=>t.status!=='cancelled';
/* a plan that holds its people and vehicles that day: not cancelled and not เลื่อน (user, 14 Oct 2026: the team of a postponed
   plan goes back to ผู้ปฏิบัติงานที่ว่าง so the planner can send them to another job that day; no clash with it either) */
const holdsTeam=t=>isWorking(t)&&t.status!=='postponed';
/* who a plan really took: a done plan's คนเข้างานจริง (สรุปงาน, user 4 Nov 2026), else its Team Service */
const teamActual=t=>(t.status==='done'||t.status==='notdone')&&(t.doneTeam||[]).length?t.doneTeam:(t.staffIds||[]);
function weekName(mon){const sun=addDays(mon,6);return `${mon.getDate()}-${sun.getDate()} ${EN_MON[sun.getMonth()]} ${String(sun.getFullYear()).slice(-2)}`}

/* ---------- master data lookups ---------- */
/* saved types from before สายงาน existed (no line key at all) take the default type's line; '' = both lines */
function jobTypes(){const l=S.cfg.jobTypes;if(!(Array.isArray(l)&&l.length))return DEFAULT_TYPES;
  const out=l.map(t=>{if(!t||t.line!==undefined)return t;const d=DEFAULT_TYPES.find(x=>x.id===t.id);return d&&d.line?Object.assign({},t,{line:d.line}):t});
  /* system types added after a list was saved (ลาพักร้อน / ลาป่วย / ลากิจ, 14 Oct 2026) join it after the last leave type */
  DEFAULT_TYPES.filter(d=>SYSTEM_TYPES.has(d.id)&&!out.some(t=>t&&t.id===d.id)).forEach(d=>{
    let at=-1;out.forEach((t,i)=>{if(t&&isLeaveId(t.id))at=i});if(at<0)at=out.findIndex(t=>t&&t.id==='other')-1;out.splice(at<0?out.length:at+1,0,d)});
  return out}
/* สายงาน as a ticked list (v4.54.0): 'fm,ins,onsite' ↔ ['fm','ins','onsite'] in a fixed order; unknown words dropped */
const LINE_IDS=['fm','ins','onsite'];
const lineList=v=>{const s=new Set(String(v||'').split(/[\s,|]+/));return LINE_IDS.filter(x=>s.has(x))};
/* tick boxes for ข้อมูลหลัก › หัวข้องาน (attrs = data-* that say which row) */
const lineChecks=(cur,attrs,dis)=>{const on=lineList(cur);return `<span class="ln-chk">${LINE_IDS.map(id=>`<label title="${esc(LINE_ANY[id].name)}"><input type="checkbox" value="${id}"${attrs||''}${on.includes(id)?' checked':''}${dis||''}><span>${esc(LINE_ANY[id].short)}</span></label>`).join('')}</span>`};
const activeTypes=()=>jobTypes().filter(t=>t.active!==false);
const typeIdOf=t=>t.jobType||LEGACY[t.type]||'other';
function typeOf(t){const id=typeIdOf(t);return jobTypes().find(x=>x.id===id)||DEFAULT_TYPES.find(x=>x.id===id)||{id,name:t.jobTypeName||id,color:'#8a979c'}}
function typeLabel(t){const ty=typeOf(t);if(ty.id==='other')return String(t.jobTypeOther||'').trim()||LEGACY_NAME[t.type]||ty.name;return ty.name}
/* ประเภทระบบ = cannot be deleted or switched off: the built-in ones (SYSTEM_TYPES) + the ones ticked in ข้อมูลหลัก › หัวข้องาน (t.sys, user 14 Oct 2026) */
const isSysType=t=>!!t&&(SYSTEM_TYPES.has(t.id)||!!t.sys);
/* plans with no สถานะงาน (user, 14 Oct 2026: "ประเภทระบบ เวลาลงแผนงานไม่ต้องให้ปรับสถานะงาน"): the leave types and every job type
   ticked ประเภทระบบ; since 19 Oct 2026 (user: "หัวข้องานอื่นๆ รวมถึงพิมพ์เอง ไม่ได้อยู่ในข้อมูลหลัก นับเป็นประเภทระบบทั้งหมด") also
   อื่นๆ (= a name typed by hand) and any id that is not in ข้อมูลหลัก › หัวข้องาน; saved as planned, no status shown anywhere */
const noStatusId=id=>{if(isLeaveId(id)||id==='other')return true;const ty=jobTypes().find(x=>x&&x.id===id);return !ty||!!ty.sys};
const noStatus=t=>!!t&&noStatusId(typeIdOf(t));
const isLeave=t=>isLeaveId(typeIdOf(t));/* ลา · ลาพักร้อน · ลาป่วย · ลากิจ */
/* สายงาน of a plan: its own ticks, else its job type's; [] = not set (leave never has one) */
const linesOf=t=>{if(!t||isLeave(t))return [];const own=lineList(t.line);return own.length?own:lineList(typeOf(t).line)};
/* the ONE line a plan belongs to, for code that thinks in one line: '' when none, several, or On-Site (= shows on every tab) */
const lineOf=t=>{const l=linesOf(t);const w=l.filter(x=>LINE[x]);return l.includes('onsite')||w.length!==1?'':w[0]};
/* names / tags of every line a plan has ticked: "Flow Meter + On-Site" */
const lineNames=t=>linesOf(t).map(x=>LINE_ANY[x].name).join(' + ');
/* ทีม of a person ('' = not set) and the team filter (S.team): a plan shows when one of its people is in the open team;
   a work plan nobody is on yet shows in every team (it still needs people) */
const teamOf=s=>s&&TEAM[s.team]?s.team:'';
const teamName=id=>TEAM[id]?TEAM[id].name:NO_TEAM;
/* member of a work team: that team, or All Team (in both) */
const inTeamId=(s,id)=>{const t=teamOf(s);return !!t&&(t===id||(t==='all'&&!!TEAM[id]&&!TEAM[id].all))};
const inTeam=s=>!S.team||inTeamId(s,S.team);
const teamMatch=t=>{if(!S.team)return true;const ids=t.staffIds||[];if(!ids.length)return !isLeave(t);return ids.some(id=>inTeamId(S.staff.find(s=>s.id===id),S.team))};
/* the open tabs (S.line = '' ทั้งหมด, or one or more of fm / ins, comma-joined; v4.54.0 several may be picked) show their plans, plans
   without a line, plans ticked On-Site, and leave (people are shared); then the team filter */
const lineSel=()=>lineList(S.line).filter(x=>LINE[x]);
const lineOn=id=>{const s=lineSel();return !s.length||s.includes(id)};
const lineMatch=t=>{const sel=lineSel();if(sel.length){const l=linesOf(t);const w=l.filter(x=>LINE[x]);if(w.length&&!l.includes('onsite')&&!w.some(x=>sel.includes(x)))return false}return teamMatch(t)};
const lineName=()=>lineSel().map(x=>LINE[x].name).join(' + ');
/* the open สายงาน and ทีม for titles: "Flow Meter · Lab On-Site" */
const scopeName=()=>[lineName(),S.team?teamName(S.team):''].filter(Boolean).join(' · ');
/* people grouped by team (fixed order, then "ยังไม่ระบุทีม"); only the open team when the filter is on */
const teamGroups=list=>TEAMS.map(t=>t.id).concat(['']).filter(id=>!S.team||id===S.team).map(id=>({id,name:teamName(id),team:TEAM[id]||null,people:list.filter(s=>teamOf(s)===id)})).filter(g=>g.people.length);
function periodOf(t){
  if(PERIOD[t.period])return t.period;
  if(t.start&&t.end){const a=toMin(t.start)<720,b=toMin(t.end)>780;return a&&b?'full':a?'am':'pm'}
  return 'full';
}
const pName=t=>PERIOD[periodOf(t)].name;
const pA=t=>PERIOD[periodOf(t)].a,pB=t=>PERIOD[periodOf(t)].b;
const overlaps=(a,b)=>pA(a)<=pB(b)&&pA(b)<=pB(a);
const byTime=(a,b)=>(a.date||'').localeCompare(b.date||'')||pA(a)-pA(b)||pB(a)-pB(b)||String(a.planNo||'').localeCompare(String(b.planNo||''))||String(a.createdAt||'').localeCompare(String(b.createdAt||''));
const positions=()=>Array.isArray(S.cfg.positions)&&S.cfg.positions.length?S.cfg.positions:DEFAULT_POSITIONS;
const sales=()=>(S.cfg.sales||[]).filter(s=>s&&s.name);
const saleTel=name=>{const s=sales().find(x=>norm(x.name)===norm(name));return s?s.tel||'':''};
const sortPeople=(a,b)=>(a.order??999)-(b.order??999)||(a.name||'').localeCompare(b.name||'','th');
const vehicles=()=>S.resources.filter(r=>r.kind==='vehicle').sort(sortPeople);
