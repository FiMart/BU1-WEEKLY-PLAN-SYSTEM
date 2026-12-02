'use strict';
/* BU1 Weekly Plan · job types, periods, statuses, calendar names */
/* ---------- constants ---------- */
/* สายงาน (work lines) of the one Weekly Plan: the board has a tab per line; the team is shared, so clashes and
   who-is-free are checked across both. A plan keeps its line in task.line (central DB: data.bu1wp.line); without one
   it takes its job type's line (jobType.line), and a plan with neither shows on every tab marked "ไม่ระบุสาย" */
const LINES=[
  {id:'fm',name:'Flow Meter',short:'Flow Meter',tag:'FM',color:'#0b8fd6',desc:'สอบเทียบมาตรวัดอัตราการไหล',
    icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 9h4v6H2M22 9h-4v6h4"/><rect x="6" y="7.5" width="12" height="9" rx="2"/><path d="M9 12h6m-2-2 2 2-2 2"/><path d="M12 7.5V4.5M10 4.5h4"/></svg>'},
  {id:'ins',name:'Instrument',short:'Instrument',tag:'INS',color:'#b0479a',desc:'อุปกรณ์ Instrument · Pressure · Temperature · Humidity',
    icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 13l4-4M7.5 13h1M15.5 13h1M12 8.5v1"/><path d="M9 21h6"/></svg>'},
];
const LINE=Object.fromEntries(LINES.map(l=>[l.id,l]));
/* "On-Site" (was "ทั้งสองสาย"; user, 27 Nov 2026: "แก้ไข สายงาน ให้สามารถติ๊กได้หลายอัน และ แก้ไขทั้งสองสาย ให้เป็น On-Site", chose a rename,
   not a third tab): a plan / job type ticked On-Site shows on every สายงาน tab, like ทั้งสองสาย did. Lines are now a ticked list stored as
   one comma string in the same field ('fm', 'fm,ins', 'onsite', 'fm,onsite' …; '' = nothing ticked = the job type's lines) */
const LINE_ONSITE={id:'onsite',name:'On-Site',short:'On-Site',tag:'OS',color:'#64748b',
  icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>'};
const LINE_ANY=Object.assign({onsite:LINE_ONSITE},Object.fromEntries(LINES.map(l=>[l.id,l])));
/* the team's Sale names (user, 6 Oct 2026): always offered in the plan's Sale list, next to the ones in ข้อมูลหลัก */
const DEFAULT_SALES=['Rungnapa','Chananrat','Priraya','Pattarawadee','Witchulada','Thanyaphat','Kanyanut','Natpakorn'];
const DEFAULT_TYPES=[
  {id:'disconnect',name:'Disconnect',color:'#eb6834',line:'fm'},
  {id:'installation',name:'Installation',color:'#2a78d6',line:'fm'},
  {id:'dci',name:'D/C/I',color:'#4a3aa7',line:'fm'},
  {id:'calonsite',name:'Cal On Site',color:'#1baf7a'},
  {id:'caltemp',name:'Cal temp&humidity',color:'#eda100',line:'ins'},
  {id:'training',name:'อบรม',color:'#008300'},
  {id:'health',name:'ตรวจสุขภาพ',color:'#e87ba4'},
  {id:'standby',name:'Stand by on-call',color:'#5b6b8c'},
  {id:'support',name:'Support รับ-ส่ง',color:'#9a6b3f'},
  {id:'leave',name:'ลา',color:'#8a979c'},
  {id:'leave_vac',name:'ลาพักร้อน',color:'#8a979c'},
  {id:'leave_sick',name:'ลาป่วย',color:'#8a979c'},
  {id:'leave_biz',name:'ลากิจ',color:'#8a979c'},
  {id:'other',name:'อื่นๆ',color:'#0e8fa3'},
];
/* ลา · ลาพักร้อน · ลาป่วย · ลากิจ (user, 14 Oct 2026: "ให้เป็นประเภทระบบ … ตัดสถานะงานออก"): all are leave — saved in `leaves`,
   no สถานะงาน, no สายงาน / Team Service count; ลา stays for older plans and any other kind of leave */
const LEAVE_TYPES=new Set(['leave','leave_vac','leave_sick','leave_biz']);
const isLeaveId=id=>LEAVE_TYPES.has(id);
const SYSTEM_TYPES=new Set([...LEAVE_TYPES,'other']);
const LEGACY={cal:'calonsite',ins:'installation',trn:'training',lv:'leave'};
const LEGACY_NAME={svc:'ซ่อม / Service',pm:'บำรุงรักษา (PM)',tst:'ทดสอบ / ตรวจสอบ',off:'งานเอกสาร / รายงาน'};
const PERIODS=[{id:'am',name:'เช้า',a:0,b:0},{id:'pm',name:'บ่าย',a:1,b:1},{id:'full',name:'เช้า,บ่าย',a:0,b:1}];
const PERIOD=Object.fromEntries(PERIODS.map(p=>[p.id,p]));
/* ทีม (user, 8 Oct 2026): every person is in one team (staff.team ↔ people.data.bu1wp.team; '' = not set yet).
   Separate from สายงาน: a Flow Meter or Instrument plan may use people of either team. */
/* All Team (user, 9 Oct 2026) = works in both teams: counts as a member of Lab On-Site and of Lab (filters, Dashboard),
   shown as its own group; not a filter button itself (WORK_TEAMS are) */
const TEAMS=[{id:'onsite',name:'Lab On-Site',short:'On-Site',color:'#d9761c',desc:'ทีมออกหน้างาน'},{id:'lab',name:'Lab',short:'Lab',color:'#2a78d6',desc:'ทีมใน Lab'},
  {id:'all',name:'All Team',short:'All',color:'#7148c9',desc:'อยู่ได้ทั้งสองทีม',all:true}];
const TEAM=Object.fromEntries(TEAMS.map(t=>[t.id,t]));
const WORK_TEAMS=TEAMS.filter(t=>!t.all);
const NO_TEAM='ยังไม่ระบุทีม';
const DEFAULT_POSITIONS=['Admin','Engineer','Technician','Special Contract','Assistant Technician'];
/* earlier Thai role names, converted once to the English roles above (and when pasted in bulk) */
const LEGACY_ROLES={'วิศวกร':'Engineer','ช่างเทคนิค':'Technician','สญจ':'Special Contract','ผชช':'Assistant Technician'};
const roleName=r=>LEGACY_ROLES[String(r||'').trim()]||String(r||'').trim();
const FIXED_TRANSPORT=['GA','รถลูกค้า','รถส่วนตัว','ขับรถเอง','ไม่ใช้รถ'];/* รถส่วนตัว (user, 7 Oct 2026; ขับรถเอง = the same, from one day before): own car, never a vehicle clash */
/* GA Fleet (ga-fleet.vercel.app, read from its bundle 22 Oct 2026) lists a department's own cars (รถประจำแผนก, keys kept at GA) from public.cranes rows whose data.type is one of these, and marks one busy on a day when a booking of that day has its id in data.crane */
const GA_CAR_TYPES=['รถกระบะ','รถกระบะเช่าเพิ่ม'];
const OWN_CAR=['รถส่วนตัว','ขับรถเอง'];/* older "own car" values; since 8 Oct 2026 the choice is ขอรถใช้เอง = a GA car our staff drive (task.selfDrive) */
const TRANSPORT_SUB={GA:'รถจาก GA','รถลูกค้า':'ลูกค้ารับ-ส่ง','รถส่วนตัว':'ขับรถตัวเอง','ขับรถเอง':'ขับรถตัวเอง','ไม่ใช้รถ':'งานไม่ใช้รถ'};
const MAX_CARDS=20;
/* PN-YY-NNNN = the request's work year + a number running through that year (user, 1 Dec 2026); the older PN-YY-MMNNN stays valid */
const PLAN_RE=/^PN-\d{2}-((0[1-9]|1[0-2])\d{3}|\d{4})$/;
/* "กำลังดำเนินการ" (progress) was removed on 2026-10-05; plans saved with it are read as วางแผน (normTask in store.js) */
const STATUSES=[
  {id:'planned',th:'วางแผน',icon:'○',color:'var(--muted)'},
  {id:'done',th:'เสร็จแล้ว',icon:'●',color:'var(--good)'},
  {id:'notdone',th:'ไม่เสร็จ',icon:'⚠',color:'var(--crit)'},/* opens an NCR (js/features/ncr.js) */
  {id:'postponed',th:'เลื่อน',icon:'↻',color:'var(--warn)'},
  {id:'cancelled',th:'ยกเลิก',icon:'✕',color:'var(--line)'},
];
const STATUS=Object.fromEntries(STATUSES.map(s=>[s.id,s]));
/* ไม่เสร็จ / postponed / cancelled plans carry the reason or site problem in statusNote */
const NEEDS_REASON=new Set(['notdone','postponed','cancelled']);
const reasonLabel=s=>s==='cancelled'?'เหตุผลที่ยกเลิก / ปัญหาที่หน้างาน':s==='notdone'?'สาเหตุที่งานไม่เสร็จ / ปัญหาที่หน้างาน':'เหตุผลที่เลื่อน / ปัญหาที่หน้างาน';
const statusFlag=s=>s==='postponed'?'↻ เลื่อน':s==='notdone'?'⚠ ไม่เสร็จ':'✕ ยกเลิก';
const statusText=t=>noStatus(t)?'':/* leave has no สถานะงาน */(STATUS[t.status]||STATUS.planned).th+(t.status==='notdone'&&t.cont?` · งานต่อเนื่อง${t.contNext?` (ทำต่อ ${fmtDay(t.contNext)})`:''}`:'')+(NEEDS_REASON.has(t.status)&&t.statusNote?` — ${t.statusNote}`:'');
/* GA's car app (user, 8 Oct 2026): navbar button opens it in a new tab */
const GA_FLEET_URL='https://ga-fleet.vercel.app/';/* opens GA Fleet (user, 14 Oct 2026; was its booking form ?form=1 since 11 Oct) */
const VIEWS=['plan','my','jobs','checks','lab','booking','odoc','mrep','gareq','gasum','wsheet','mplan','mplanins','safety','people','projects','search','dash','ncr','settings','help'];
const TH_MON=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const TH_MON_FULL=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const EN_MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const EN_DAY=['SUN','MON','TUE','WED','THU','FRI','SAT'];
function isoWeek(d){const t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));const day=t.getUTCDay()||7;t.setUTCDate(t.getUTCDate()+4-day);const y0=new Date(Date.UTC(t.getUTCFullYear(),0,1));return Math.ceil(((t-y0)/864e5+1)/7)}
const TH_DAY=['อา.','จ.','อ.','พ.','พฤ.','ศ.','ส.'];
const TH_DAY_FULL=['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
