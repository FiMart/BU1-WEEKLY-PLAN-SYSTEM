'use strict';
/* BU1 Weekly Plan · Master Plan › สรุป Lab (v4.93.0, user 4 Dec 2026: "ใน master plan เพิ่มการสรุป Lab แต่ละที่ ว่าอุปกรณ์แต่ละตัว cal แต่ละ lab
   กี่ตัว แล้วบอกด้วยว่า lab ไหนว่างบ้าง โดยข้อมูลตรงนี้จะ link กับ weekly cal / ins"; chose: a per-day capacity per Lab (S.cfg.labCap
   {lab: meters a day}, set here by Admin / Planner) · a meter uses its Lab on the days with a work code in its Master Plan day cells and on
   the date of a plan holding it · Lab × Type table · Lab × day grid of the open month).
   Meters of the month = the same sources Weekly Cal / Ins reads: plans of the month (calItems / insItems, not เลื่อน / ยกเลิก) + Master Plan
   rows of the month (both kinds), merged by PN + Tag + kind (a plan row and its Master Plan row are one meter: days = both, Lab = the plan's,
   else the row's, else the request item's). A grid cell opens Weekly Cal / Ins on that week with the Lab and the day filtered. */
const MLB={sig:'',d:null,open:localStorage.getItem('bu1wp.mlbOpen')!=='0',later:false};
const mlbCap=()=>(S.cfg&&S.cfg.labCap)||{};
const mlbName=v=>!v?'ยังไม่เลือก Lab':labDisp(v);
function mlbData(){
  const M=mpMonth();const days=mpDays();const from=ymd(days[0]),to=ymd(days[days.length-1]);
  const plans=rangeTasks(from,to);const rows=S.mpRows;
  const sig=[M,rows&&rows.length,plans&&plans.length,JSON.stringify(mlbCap()),CAL_LABS.join(',')].join('|');
  if(MLB.d&&MLB.sig===sig&&MLB.rows===rows&&MLB.plans===plans)return MLB.d;
  const ms=new Map();
  const get=(key,o)=>{let m=ms.get(key);if(!m){m=Object.assign({days:new Set(),lab:''},o);ms.set(key,m)}return m};
  const kOf=(pn,tag,kind,id)=>String(tag||'').trim()?`${String(pn||'').trim().toUpperCase()}|${mdKey(tag)}|${kind}`:'id:'+id;
  (plans||[]).filter(t=>!isLeave(t)&&isWorking(t)&&t.date>=from&&t.date<=to).forEach(t=>{
    calOf(t).forEach(x=>{if(['cancelled','postponed'].includes(calStId(x.status)))return;
      const m=get(kOf(reqOf(t,x),x.tag,'fm',t.id+x.id),{kind:'fm',tag:x.tag,type:x.type,pn:reqOf(t,x)});m.days.add(t.date);if(x.lab&&!m.labP)m.lab=m.labP=x.lab});
    insOf(t).forEach(x=>{const m=get(kOf(insReq(t,x),x.tag,'ins',t.id+x.id),{kind:'ins',tag:x.tag,type:x.type,pn:insReq(t,x)});m.days.add(t.date);if(x.lab&&!m.labP)m.lab=m.labP=x.lab})});
  (rows||[]).forEach(r=>{const kind=mpKind(r);if(kind==='fm'&&calStId(r.status)==='cancelled')return;
    const m=get(kOf(r.reqNo,r.tag,kind,r.id),{kind,tag:r.tag,type:r.type,pn:r.reqNo});
    if(!m.type&&r.type)m.type=r.type;
    if(!m.lab&&r.lab)m.lab=r.lab;
    if(!m.lab&&typeof wsJob==='function'){const it=wsItem(wsJob(r.reqNo),r.tag,kind);if(it&&it.lab)m.lab=it.lab}
    Object.entries(r.days||{}).forEach(([n,v])=>{if(String(v==null?'':v).trim())m.days.add(`${r.month}-${pad(Number(n))}`)})});
  const list=[...ms.values()];
  const extra=[...new Set(list.map(m=>m.lab).filter(l=>l&&!CAL_LABS.includes(l)))].sort();
  const labs=CAL_LABS.concat(extra);if(list.some(m=>!m.lab))labs.push('');
  const cap=mlbCap();const keys=days.map(ymd);
  const grid=labs.map(l=>{const ms2=list.filter(m=>m.lab===l);
    const cells=keys.map((k,i)=>{const on=ms2.filter(m=>m.days.has(k));const c=l?Number(cap[l])||0:0;const off=isOffDay(days[i]);
      const st=!on.length?(off?'off':'free'):!c?'busy':on.length>c?'over':on.length===c?'full':'some';
      return {k,n:on.length,c,st,off,tags:on.map(m=>m.tag||'(ไม่มี Tag)'),ins:on.filter(m=>m.kind==='ins').length}});
    const work=cells.filter(x=>!x.off);
    return {lab:l,n:ms2.length,cap:l?Number(cap[l])||0:0,cells,free:work.filter(x=>x.st==='free'||x.st==='some').length,used:work.filter(x=>x.n).length}});
  /* Lab × Type: each meter once, rows = kind + Type (most first), columns = Labs */
  const tm=new Map();list.forEach(m=>{const t=String(m.type||'').trim();const k=m.kind+'|'+(t?t.toUpperCase().replace(/\s+/g,' '):'');
    const o=tm.get(k)||{kind:m.kind,name:t||'ไม่ระบุ Type',none:!t,by:{},n:0};o.by[m.lab]=(o.by[m.lab]||0)+1;o.n++;tm.set(k,o)});
  const types=[...tm.values()].sort((a,b)=>(a.kind===b.kind?0:a.kind==='fm'?-1:1)||(a.none-b.none)||(b.n-a.n)||a.name.localeCompare(b.name));
  MLB.sig=sig;MLB.rows=rows;MLB.plans=plans;
  return MLB.d={M,days,keys,labs,grid,types,n:list.length,loading:!plans||!rows};
}
/* the free Labs of one day (today when the month holds it, else the month's first working day) */
function mlbFreeLine(D){
  const td=ymd(new Date());let i=D.keys.indexOf(td);if(i<0)i=D.days.findIndex(d=>!isOffDay(d));if(i<0)return '';
  const k=D.keys[i];const rows=D.grid.filter(g=>g.lab);
  const free=rows.filter(g=>g.cells[i].st==='free'),some=rows.filter(g=>g.cells[i].st==='some');
  const nm=g=>`<b>${esc(mlbName(g.lab))}</b>`;
  return `<p class="mlb-today"><span>${k===td?'วันนี้':esc(fmtShort(parseD(k)))} ว่าง:</span> ${free.length?free.map(nm).join(' · '):'<i>ไม่มี Lab ว่างทั้งวัน</i>'}${some.length?` <span class="mlb-sep">· ยังรับเพิ่มได้:</span> ${some.map(g=>`${nm(g)} <small>อีก ${g.cells[i].c-g.cells[i].n}</small>`).join(' · ')}`:''}</p>`;
}
function mlbHtml(){
  const D=mlbData();const ed=can('master');
  if(D.loading&&!D.n)return `<section class="mp-card mlb"><p class="hint"><span class="sk-spin" aria-hidden="true"></span> กำลังรวมข้อมูล Lab ของเดือนนี้…</p></section>`;
  const capSet=D.grid.some(g=>g.cap);const today=ymd(new Date());
  const head=`<th class="lb">Lab</th>${D.days.map((d,i)=>`<th class="d${isOffDay(d)?' off':''}${D.keys[i]===today?' today':''}" title="${esc(fmtDay(D.keys[i])+(holidayOf(D.keys[i])?' · '+holidayOf(D.keys[i]):''))}"><small>${TH_DAY[d.getDay()]}</small>${d.getDate()}</th>`).join('')}<th class="t" title="วันทำงานที่ยังรับเพิ่มได้">วันว่าง</th>`;
  const body=D.grid.map(g=>`<tr class="${g.lab?'':'none'}"><th class="lb"><div class="mlb-ln"><b>${esc(mlbName(g.lab))}</b><small>${g.n} เครื่อง${g.cap?` · รับได้ ${g.cap}/วัน`:g.lab?' · ยังไม่ตั้งรับได้':''}</small></div></th>${g.cells.map(x=>{
      const t=`${mlbName(g.lab)} · ${fmtDay(x.k)} · ลงไว้ ${x.n} เครื่อง${x.c?` · รับได้ ${x.c} · ${x.n>x.c?'เกิน '+(x.n-x.c):'ว่าง '+(x.c-x.n)}`:''}${x.tags.length?'\n'+x.tags.slice(0,12).join(', ')+(x.tags.length>12?` … +${x.tags.length-12}`:''):''}`;
            return x.n||g.lab?`<td class="c st-${x.st}"><button type="button" data-mlb-go="${esc(g.lab)}|${x.k}|${x.ins&&x.ins*2>=x.n?'ins':'fm'}" title="${esc(t+'\nกดเพื่อเปิด Weekly Cal / Ins วันนั้น')}" aria-label="${esc(t)}">${x.n||''}</button></td>`:`<td class="c st-${x.st}"></td>`}).join('')}<td class="t">${g.lab?`<b>${g.free}</b>`:'–'}</td></tr>`).join('');
  const labCols=D.labs;
  const tyHead=`<th class="ty">Type</th>${labCols.map(l=>`<th>${esc(l?labDisp(l):'ไม่ระบุ')}</th>`).join('')}<th class="t">รวม</th>`;
  const kinds=['fm','ins'].filter(k=>D.types.some(t=>t.kind===k));
  const tyBody=kinds.map(k=>{const ts=D.types.filter(t=>t.kind===k);const sumBy=l=>ts.reduce((a,t)=>a+(t.by[l]||0),0);
    return `<tr class="kh k-${k}"><th class="ty">${MP_KIND[k]}</th>${labCols.map(l=>`<td>${sumBy(l)||''}</td>`).join('')}<td class="t">${ts.reduce((a,t)=>a+t.n,0)}</td></tr>`
      +ts.map(t=>`<tr class="${t.none?'none':''}"><th class="ty">${esc(t.name)}</th>${labCols.map(l=>`<td>${t.by[l]||''}</td>`).join('')}<td class="t">${t.n}</td></tr>`).join('')}).join('');
  /* v4.94.0: a tab of the Master Plan page (S.mp.page 'lab'); the Lab list and รับได้/วัน moved to ข้อมูลหลัก › Lab */
  const set=ed?`<button type="button" class="btn sm" data-mlb-set="">ตั้งค่า Lab · รับได้/วัน</button>`:'';
  return `<section class="mp-card mlb"><header class="mlb-hd"><div><h3>สรุป Lab</h3><p>${D.n} เครื่องในเดือนนี้ · ว่าง / มีงาน / เต็ม ของแต่ละ Lab ทุกวัน · ข้อมูลเดียวกับ Weekly Cal / Ins</p></div>${set}</header>
    ${mlbFreeLine(D)}
    ${capSet?'':`<p class="hint mlb-hint">${ed?'ตั้งจำนวนเครื่องที่แต่ละ Lab รับได้ต่อวันที่ จัดการข้อมูล › Lab (ปุ่มด้านบน) เพื่อให้รู้ว่า Lab ไหนยังรับเพิ่มได้':'Admin / Planner ยังไม่ได้ตั้งจำนวนที่แต่ละ Lab รับได้ต่อวัน'} · ตอนนี้ช่องว่าง = ไม่มีเครื่องลงไว้</p>`}
    <div class="mlb-key" aria-hidden="true"><span class="st-free"><i></i>ว่าง</span>${capSet?'<span class="st-some"><i></i>มีงาน ยังรับได้</span><span class="st-full"><i></i>เต็ม</span><span class="st-over"><i></i>เกิน</span>':'<span class="st-busy"><i></i>มีงาน</span>'}<span class="st-off"><i></i>วันหยุด</span><em>ตัวเลข = จำนวนเครื่องที่ลงไว้วันนั้น · กดช่องเพื่อเปิด Weekly Cal / Ins</em></div>
    <div class="mp-scroll mlb-scroll"><table class="mlb-g"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
    <h4 class="mlb-h">จำนวนเครื่องแยกตาม Lab × Type</h4>
    ${D.types.length?`<div class="mp-scroll"><table class="mlb-t"><thead><tr>${tyHead}</tr></thead><tbody>${tyBody}</tbody><tfoot><tr><th class="ty">รวม</th>${labCols.map(l=>`<td>${D.grid.find(g=>g.lab===l).n||''}</td>`).join('')}<td class="t">${D.n}</td></tr></tfoot></table></div>`:'<p class="hint">ยังไม่มีเครื่องในเดือนนี้</p>'}
    <p class="hint mlb-note">นับจากแผนใน Weekly Plan Onsite (Weekly plan calibration / instrument ไม่นับที่เลื่อน / ยกเลิก) และ Master Plan ของเดือนนี้ · เครื่องเดียวกัน (PN + Tag) นับครั้งเดียว · วันที่ใช้ Lab = วันที่ลงรหัสงานในช่องวันที่ หรือวันที่ของแผน · Lab ของเครื่อง = Lab ในแผน, ใน Master Plan หรือในใบรับคำร้อง</p>
  </section>`;
}
function mlbFill(){const box=$('#mpLabs');if(box)box.innerHTML=S.mpRows?mlbHtml():''}
/* for the Master Plan KPI card: the free Labs of today (or the month's first working day) — null while loading */
function mlbFreeToday(){
  const D=mlbData();if(D.loading&&!D.n)return null;
  const td=ymd(new Date());let i=D.keys.indexOf(td);if(i<0)i=D.days.findIndex(d=>!isOffDay(d));if(i<0)return null;
  const rows=D.grid.filter(g=>g.lab);
  return {k:D.keys[i],today:D.keys[i]===td,n:rows.length,free:rows.filter(g=>g.cells[i].st==='free').map(g=>g.lab),some:rows.filter(g=>g.cells[i].st==='some').map(g=>g.lab)};
}
document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('[data-mlb-set]')){S.md='labs';goView('settings')}});

/* ---------- ข้อมูลหลัก › Lab (v4.94.0): the Lab list (S.cfg.labs [{v, active}], order = the list's order) + รับได้/วัน (S.cfg.labCap) ---------- */
function labSection(){
  const L=labCfgList();const cap=mlbCap();const dis=can('master')?'':' disabled';const ed=can('master');
  return {id:'labs',title:'Lab',sub:`${L.filter(x=>x.active!==false).length} Lab · รับได้/วัน`,count:L.length,
    desc:'ตัวเลือก Lab ทั้งระบบ: ใบรับคำร้อง (รายการเครื่อง), Weekly Cal / Ins, Master Plan และส่วนกลางของเลข JOB No. (เช่น Mob.LG → JB26-MOBLG-0001) · "รับได้/วัน" = จำนวนเครื่องที่ Lab นั้นสอบเทียบได้ต่อวัน ใช้บอก Lab ว่าง / เต็ม ในหน้า Master Plan › สรุป Lab (ไม่ใส่ = ดูได้แค่วันที่ไม่มีเครื่อง) · ปิดใช้งาน = ไม่แสดงเป็นตัวเลือกใหม่ แต่ข้อมูลเดิมที่ใช้ Lab นั้นยังอยู่ · เปลี่ยนชื่อ Lab ไม่แก้ข้อมูลเดิมที่บันทึกชื่อเก่าไว้',
    body:`<div class="scroll-x plain md-scroll"><table class="edit-table lab-tbl"><thead><tr><th>ลำดับ</th><th>ชื่อ Lab</th><th>รหัสใน JOB No.</th><th>รับได้/วัน</th><th>ใช้งาน</th><th></th></tr></thead><tbody>
      ${L.map((x,i)=>`<tr class="${x.active===false?'inactive':''}"><td class="lab-ord">${ed?`<button type="button" class="icon-btn sm" data-lab-mv="${i}|-1"${i?'':' disabled'} aria-label="เลื่อน ${esc(x.v)} ขึ้น">↑</button><button type="button" class="icon-btn sm" data-lab-mv="${i}|1"${i<L.length-1?'':' disabled'} aria-label="เลื่อน ${esc(x.v)} ลง">↓</button>`:i+1}</td>
        <td><input id="lab-v-${i}" data-lab-i="${i}" data-lab-f="v" value="${esc(x.v)}" maxlength="20"${dis} aria-label="ชื่อ Lab"></td>
        <td class="mono hint">${esc(typeof jbLabCode==='function'?jbLabCode(x.v):'')}</td>
        <td><input class="w-num" type="number" min="0" max="99" inputmode="numeric" id="lab-c-${i}" data-lab-i="${i}" data-lab-f="cap" value="${Number(cap[x.v])||''}" placeholder="–"${dis} aria-label="${esc(labDisp(x.v))} รับได้ต่อวัน"></td>
        <td><input type="checkbox" id="lab-a-${i}" data-lab-i="${i}" data-lab-f="active"${x.active!==false?' checked':''}${dis} aria-label="${esc(labDisp(x.v))} ใช้งาน"></td>
        <td>${ed?`<button type="button" class="btn sm danger" data-lab-del="${i}">ลบ</button>`:''}</td></tr>`).join('')}
      </tbody></table></div>
      ${ed?`<form class="add-row" data-lab-add><input name="v" id="add-lab-v" placeholder="ชื่อ Lab เช่น 3.4 หรือ Ins.2" maxlength="20" required aria-label="ชื่อ Lab ใหม่"><input name="cap" class="w-num" type="number" min="0" max="99" inputmode="numeric" id="add-lab-cap" placeholder="รับได้/วัน" aria-label="รับได้ต่อวัน"><button class="btn primary" type="submit">เพิ่ม Lab</button></form>`:''}`};
}
const labKey=v=>String(v||'').trim().toUpperCase().replace(/\s+/g,'');
async function labSave(list,cap,msg){MLB.sig='';const ok=await saveCfg({labs:list.map(x=>({v:String(x.v).trim(),active:x.active!==false})),labCap:cap},msg);if(ok)render();return ok}
document.addEventListener('change',async e=>{const t=e.target.closest&&e.target.closest('[data-lab-i]');if(!t||!can('master'))return;
  const i=Number(t.dataset.labI),f=t.dataset.labF;const L=labCfgList().map(x=>Object.assign({},x));const x=L[i];if(!x)return;const cap=Object.assign({},mlbCap());
  if(f==='active'){x.active=t.checked;return labSave(L,cap,`${labDisp(x.v)} · ${t.checked?'ใช้งาน':'ปิดใช้งาน'}`)}
  if(f==='cap'){const n=Math.max(0,Math.min(99,Math.floor(Number(t.value)||0)));if((Number(cap[x.v])||0)===n)return;if(n)cap[x.v]=n;else delete cap[x.v];
    return labSave(L,cap,n?`${labDisp(x.v)} รับได้ ${n} เครื่องต่อวัน`:`${labDisp(x.v)} · ไม่ตั้งจำนวนรับได้`)}
  if(f==='v'){const v=String(t.value||'').trim();if(v===x.v)return;
    if(!v||L.some((y,j)=>j!==i&&labKey(y.v)===labKey(v))){toast(v?`มี Lab ${v} อยู่แล้ว`:'ใส่ชื่อ Lab');t.value=x.v;return}
    if(cap[x.v]!=null){cap[v]=cap[x.v];delete cap[x.v]}const old=x.v;x.v=v;return labSave(L,cap,`เปลี่ยน ${labDisp(old)} เป็น ${labDisp(v)} แล้ว (ข้อมูลเดิมยังใช้ชื่อเก่า)`)}
});
document.addEventListener('click',async e=>{
  const mv=e.target.closest&&e.target.closest('[data-lab-mv]');
  if(mv&&can('master')){const [i,d]=mv.dataset.labMv.split('|').map(Number);const L=labCfgList().map(x=>Object.assign({},x));const j=i+d;if(j<0||j>=L.length)return;[L[i],L[j]]=[L[j],L[i]];return labSave(L,Object.assign({},mlbCap()))}
  const del=e.target.closest&&e.target.closest('[data-lab-del]');
  if(del&&can('master')){const i=Number(del.dataset.labDel);const L=labCfgList().map(x=>Object.assign({},x));const x=L[i];if(!x)return;
    if(!await askConfirm(`ลบ ${labDisp(x.v)}?`,'ไม่แสดงเป็นตัวเลือก Lab อีก · ข้อมูลเดิมที่บันทึก Lab นี้ไว้ยังอยู่ (ถ้าแค่หยุดใช้ชั่วคราว เอาติ๊ก "ใช้งาน" ออกแทนได้)','ลบ Lab'))return;
    const cap=Object.assign({},mlbCap());delete cap[x.v];L.splice(i,1);return labSave(L,cap,`ลบ ${labDisp(x.v)} แล้ว`)}
});
document.addEventListener('submit',async e=>{const f=e.target.closest&&e.target.closest('[data-lab-add]');if(!f)return;e.preventDefault();if(!can('master'))return;
  const v=String(f.elements.v.value||'').trim();const n=Math.max(0,Math.min(99,Math.floor(Number(f.elements.cap.value)||0)));if(!v)return;
  const L=labCfgList().map(x=>Object.assign({},x));if(L.some(y=>labKey(y.v)===labKey(v))){toast(`มี Lab ${v} อยู่แล้ว`);return}
  L.push({v,active:true});const cap=Object.assign({},mlbCap());if(n)cap[v]=n;await labSave(L,cap,`เพิ่ม ${labDisp(v)} แล้ว`);
});
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-mlb-go]');if(!b)return;
  const [lab,k,tab]=b.dataset.mlbGo.split('|');
  jumpWeek(k);S.ws.tab=tab;S.ws.f=Object.assign(WS_F0(),{lab:lab||'-',day:k});goView('wsheet');
});
