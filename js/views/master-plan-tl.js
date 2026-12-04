'use strict';
/* BU1 Weekly Plan · Master Plan timeline (v4.82.0, user 3 Dec 2026: "ปรับ Design หน้า Master Plan ใหม่หมดจดให้ดูง่าย"; chose a timeline by
   Request No. · a code menu when a day is clicked · the meter's details in a side panel · one slim top line).
   - Timeline (view 'tl', the default off phones): one row a Request No. (its codes of the day merged, the strongest colour) that opens into
     its meters (S.mp.fold = the PNs folded); the 1…31 day columns start right after the first column (Request / Tag / JOB No.).
   - A day of a meter = a button: click / Enter = the code menu #mpPop (FM: code buttons that build D/C/I, a box to type; INS: a count);
     typing a letter / digit on a focused day opens it with that key, Delete clears, arrows move between days.
   - The side panel #mpSide (outside #view, so a redraw keeps it): a meter's fields (the same data-mp="id|field" inputs as the sheet, so the
     sheet's change handler saves them) or a Request No.'s (rename, Cal / หน้างาน, its meters, + เพิ่มเครื่อง). Nothing new is stored. */
S.mp.fold=new Set();
const MPT={side:null/* {k:'r'|'g', id, key} */,pop:null/* {id, n, key} */,focus:'',sc:{k:'',l:0}};
/* the order codes are written in when picked from the menu (the team's spelling: R/C/S, D/W/I, I/L) */
const MP_ORDER=['R','D','C','W','TE','TP','K','I','L','S','T','P','F','C-OS','CHECK-OS','SWITCH','CLAMP-ON','INTERNAL','SIM'];
const mpCodeSort=toks=>toks.slice().sort((a,b)=>{const i=MP_ORDER.indexOf(a.toUpperCase()),j=MP_ORDER.indexOf(b.toUpperCase());return (i<0?99:i)-(j<0?99:j)});
/* the timeline's colour of a cell: the sheet's classes, R / S alone = 'rs' */
/* v4.83.0: one sheet for both kinds — a number (an older Instrument count) = 'cnt' on any row, everything else = the work codes */
function mpTlCls(v){const s=String(v==null?'':v).trim();if(/^\d+(\.\d+)?$/.test(s))return 'cnt';const k=mpTokens(s);if(!k.length)return '';
  const c=mpCellCls(v);return c==='x'&&k.every(x=>x==='R'||x==='S')?'rs':c}
const MPT_RANK=['w','c','os','sw','di','rs','x','cnt'];
const mpTlKey=()=>(S.mp.kind||'all')+'|'+mpMonth();
const MP_LBL={reqNo:'Request No. (PN)',jobNo:'JOB No.',cust:'Customer',tag:'Tag',size:'Size (Inch)',type:'Type',sale:'SALE',fm:'Flow meter No.',ins:'Ins',fc:'Flowcom',co:'Clamp-on',
  remark:'Remark',lab:'LAB',plant:'Plant',range:'Range / Set Point / Nor.Temp',remove:'Remove',cal:'Cal',install:'install (final)',bu:'BU (R / I)',rs:'รับ/ส่ง',contact:'ชื่อลูกค้า',booking:'Total Booking'};
const MP_DL={size:'dl-mpSize',type:'dl-mpType',sale:'dl-mpSale',lab:'dl-mpLab',bu:'dl-mpBu',rs:'dl-mpRs'};
const MPI_DL={remark:'dl-insRemark'};/* Type = dl-mpType for every row: Flow Meter + Instrument types (v4.83.0) */

/* ---------- the timeline ---------- */
const MPT_DW=33,MPT_WMAX=136;/* default day width (css --dw) · widest a day column may grow (v4.89.2) */
/* the Request No. line's day text: every code joined by "/", cut with "…" past 18 letters (was the first two codes only) */
function mpAggTxt(toks){let t='';for(const x of toks){const nx=t?t+'/'+x:x;if(nx.length>18)return (t||x.slice(0,17))+'…';t=nx}return t}
function mpTlHtml(list,ed,lgd){
  const days=mpDays();const today=ymd(new Date());const G=mpGroups(list);const all=mpSorted().filter(mpKindOk);const hasIns=all.some(r=>mpKind(r)==='ins');
  const [y,m]=mpMonth().split('-').map(Number);
  const dc=d=>{const k=ymd(d);return [isOffDay(d)?'off':'',holidayOf(k)?'hol':'',k===today?'today':''].filter(Boolean).join(' ')};
  if(!G.length)return `<div class="jbl-empty"><b>ไม่พบ Request No. ที่ตรงกับตัวกรอง</b><span>ลองเปลี่ยนตัวกรองด้านบนหรือคำค้น</span></div>`;
  const anyOpen=G.some(g=>g.pn&&!S.mp.fold.has(g.pn));
  /* v4.89.2 (user: "ปรับไทม์ไลน์ … ให้โชว์รหัสงานให้เพียงพอ"): a day column is as wide as its longest code — every meter cell of the
     list (folded groups too, so folding does not move the columns) and the Request No. line — up to MPT_WMAX px; other days stay --dw */
  const isNum=v=>/^\d+(\.\d+)?$/.test(v);
  const aggToks=vals=>mpCodeSort([...new Set(vals.flatMap(v=>mpTokens(v)).map(x=>MP_CANON[x]||x))]);
  const wide=days.map(d=>{const n=d.getDate();let w=0;
    G.forEach(g=>{const vals=g.rows.map(r=>String((r.days||{})[n]||'').trim()).filter(Boolean);if(!vals.length)return;
      vals.forEach(v=>{w=Math.max(w,v.length*6.4+12)});
      if(g.pn&&!vals.every(isNum))w=Math.max(w,mpAggTxt(aggToks(vals)).length*6.1+(vals.length>1?String(vals.length).length*5.5+3:0)+17)});
    return w>MPT_DW?Math.min(MPT_WMAX,Math.ceil(w)):0});
  const xw=wide.reduce((a,w)=>a+w,0),nw=wide.filter(Boolean).length;
  const head=`<tr class="mpt-hd"><th class="mpt-l" scope="col"><div class="mpt-lh"><span><b>${G.filter(g=>g.pn).length}</b> Request · <b>${list.length}</b> เครื่อง</span>
      ${G.some(g=>g.pn)?`<button type="button" class="mpt-foldall" data-mpt-foldall="">${anyOpen?'ย่อทั้งหมด':'ขยายทั้งหมด'}</button>`:''}</div></th>
    ${days.map((d,i)=>`<th class="mpt-d ${dc(d)}${wide[i]?' wide':''}" scope="col"${wide[i]?` style="width:${wide[i]}px"`:''}${holidayOf(ymd(d))?` title="${esc(holidayOf(ymd(d)))}"`:''}><small>${TH_DAY[d.getDay()]}</small><b>${d.getDate()}</b></th>`).join('')}</tr>`;
  /* the day totals under the head: FM = C and W of the whole month's rows (like the team's sheet), INS = the count */
  const per=f=>days.map(d=>all.reduce((a,r)=>a+f((r.days||{})[d.getDate()]),0));
  const sumRow=(lbl,cls,a,tip)=>`<tr class="mpt-sum ${cls}"><th class="mpt-l" scope="row" title="${esc(tip)}">${lbl}<b>${a.reduce((x,y)=>x+y,0)}</b></th>${a.map((n,i)=>`<td class="mpt-d ${dc(days[i])}">${n||''}</td>`).join('')}</tr>`;
  /* v4.83.0: C and W of every row; an Instrument line (its calibrations: older counts + C / W codes) when the month has Instrument rows */
  const perI=f=>days.map(d=>all.reduce((a,r)=>a+(mpKind(r)==='ins'?f((r.days||{})[d.getDate()]):0),0));
  const sums=(hasIns?sumRow('INS · สอบเทียบต่อวัน','cnt',perI(mpInsCal),'Instrument: จำนวนที่สอบเทียบต่อวัน (ตัวเลขเดิม + รหัส C / W)'):'')
    +sumRow('C · Cal. ต่อวัน','c',per(v=>mpTokens(v).filter(x=>x==='C').length),'จำนวน C ต่อวัน (ทุกแถวของเดือน)')+sumRow('W · Witness ต่อวัน','w',per(v=>mpTokens(v).filter(x=>x==='W').length),'จำนวน W ต่อวัน (ทุกแถวของเดือน)');
  const on=MPT.side&&MPT.side.key===mpTlKey()?MPT.side:null;
  const cells=(r,no)=>{const dv=r.days||{};const cls=days.map(d=>mpTlCls(dv[d.getDate()]));
    return days.map((d,i)=>{const n=d.getDate();const v=String(dv[n]||'').trim();const c=cls[i];
      const j=c&&c!=='cnt'?(cls[i-1]===c?' jl':'')+(cls[i+1]===c?' jr':''):'';
      const bc=mpBadCls(v);const lbl=`${r.tag||r.reqNo||'แถว '+no} วันที่ ${n} ${TH_MON[m-1]}: ${v||'ว่าง'}${bc?' · '+MP_BAD_TIP:''}`;
      return `<td class="mpt-d ${dc(d)}">${ed?`<button type="button" class="mpt-c ${c}${j}${bc}" data-mpt-c="${esc(r.id)}|${n}" aria-label="${esc(lbl)}"${v?` title="${esc(lbl)}"`:''}>${esc(v)}</button>`
        :v?`<span class="mpt-c ${c}${j}${bc}" title="${esc(lbl)}">${esc(v)}</span>`:''}</td>`}).join('')};
  const meterRow=(r,no,loose)=>{const ins=mpKind(r)==='ins';const sub=ins?[r.jobNo||'',r.lab?jbLabCode(r.lab):'',r.type].filter(Boolean):[r.jobNo||'',r.size?r.size+'"':'',r.type].filter(Boolean);
    const sel=on&&on.k==='r'&&on.id===r.id;
    return `<tr class="mpt-r${ins?' kind-ins':''}${loose?' loose':''}${sel?' on':''}${r.sample?' sample':''}" data-mp-row="${esc(r.id)}"><th class="mpt-l" scope="row">
      <button type="button" class="mpt-rn" data-mpt-side="r|${esc(r.id)}" title="ดูและแก้รายละเอียด"><span class="no">${esc(no)}</span><span class="mpt-rt"><span class="mpt-tg"><b class="mono">${esc(loose?(r.tag||r.cust||'แถวใหม่'):(r.tag||'(ยังไม่มี Tag)'))}</b>${ins?'<i class="mp-kb" title="Instrument">INS</i>':''}</span>
        <small>${loose?'<em>ยังไม่มี Request No.</em>':r.jobNo?'':'<em class="nojob">ยังไม่เปิด JOB</em>'+(sub.length?' · ':'')}${sub.map(esc).join(' · ')}</small></span></button></th>${cells(r,no)}</tr>`};
  const body=G.map((g,gi)=>{
    if(!g.pn)return meterRow(g.rows[0],String(gi+1),true);
    const open=!S.mp.fold.has(g.pn);const s=mpSvcOf(g.rows);const nw=typeof mpInTag==='function'?mpInTag(g.pn):'';
    const first=f=>{const r=g.rows.find(x=>String(x[f]||'').trim());return r?String(r[f]).trim():''};
    const wpn=mpSvcSite(s)?mpWpOf(g.pn):null;
    const svc=s==='site'?`<i class="mpt-svc site" title="ไปหน้างานอย่างเดียว">หน้างาน</i>`:s==='both'?`<i class="mpt-svc both" title="Cal + ไปหน้างาน">Cal+หน้างาน</i>`:s==='cal'?`<i class="mpt-svc cal" title="Cal อย่างเดียว">Cal</i>`:s==='mix'?`<i class="mpt-svc mix" title="เครื่องในกลุ่มเลือกไม่เหมือนกัน">ปนกัน</i>`:'';
    const wp=wpn===0?`<i class="mpt-wp" title="ไปหน้างาน แต่ยังไม่ลง Weekly Plan" role="img" aria-label="ยังไม่ลง Weekly Plan">⚠</i>`:'';
    const agg=days.map((d,i)=>{const n=d.getDate();const vals=g.rows.map(r=>String((r.days||{})[n]||'').trim()).filter(Boolean);
      if(!vals.length)return `<td class="mpt-d ${dc(d)}"></td>`;
      const nums=vals.filter(v=>/^\d+(\.\d+)?$/.test(v));if(nums.length===vals.length){const t=nums.reduce((a,v)=>a+mpNum(v),0);return `<td class="mpt-d ${dc(d)}"><span class="mpt-a cnt bad" title="${n} ${TH_MON[m-1]}: ${t} เครื่อง · ${MP_BAD_TIP}">${t}</span></td>`}
      const bad=vals.some(mpBadDay)?' bad':'';
      const toks=aggToks(vals);
      const c=MPT_RANK.find(k=>vals.some(v=>mpTlCls(v)===k))||'x';const txt=mpAggTxt(toks);
      return `<td class="mpt-d ${dc(d)}"><span class="mpt-a ${c}${bad}" title="${esc(`${n} ${TH_MON[m-1]}: ${toks.join(', ')} · ${vals.length} เครื่อง${bad?' · มีช่องที่ไม่ใช่รหัสงาน':''}`)}">${esc(txt)}${vals.length>1?`<sup>${vals.length}</sup>`:''}</span></td>`}).join('');
    const sel=on&&on.k==='g'&&on.id===g.pn;
    return `<tr class="mpt-g svc-${s}${open?' open':''}${nw?' is-new':''}${sel?' on':''}" data-mp-grp-row="${esc(g.pn)}"><th class="mpt-l" scope="row"><div class="mpt-gl">
        <button type="button" class="mpt-tog" data-mpt-fold="${esc(g.pn)}" aria-expanded="${open}" aria-label="${open?'ย่อ':'ขยาย'} ${esc(g.label)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
        <button type="button" class="mpt-gn" data-mpt-side="g|${esc(g.pn)}" title="ดูและแก้ Request No. นี้"><b class="mono">${esc(g.label)}</b><span>${svc}${esc(first('cust')||'—')}</span></button>
        <span class="mpt-gm">${nw}${wp}<i class="mpt-n" title="${g.rows.length} เครื่อง">${g.rows.length}</i></span></div></th>${agg}</tr>`
      +(open?g.rows.map((r,ri)=>meterRow(r,`${gi+1}.${ri+1}`)).join(''):'');
  }).join('');
  return `<section class="mp-card mpt-card"><header class="mpt-cap"><div><h3>${S.mp.kind?MP_KIND[S.mp.kind]:'Master Plan'} · ${TH_MON_FULL[m-1]} ${y+543}</h3>
      <p>${ed?'กดช่องวันที่เพื่อเลือกรหัสงาน (หรือพิมพ์ได้เลย ลูกศรเลื่อนช่อง Delete ล้าง) · กดชื่อเครื่อง / Request No. เพื่อดูและแก้รายละเอียด':'กดชื่อเครื่อง / Request No. เพื่อดูรายละเอียด'}</p></div>${mpLegendDots()}${hasIns&&all.some(r=>Object.values(r.days||{}).some(v=>/^\s*\d+(\.\d+)?\s*$/.test(String(v))))?mpTlKeyIns():''}${mpBadList(all).length?'<span class="mpr-key"><i class="bad"></i>กรอบแดง = ไม่ใช่รหัสงาน ต้องแก้เป็นตัวย่อ</span>':''}</header>
    <div class="mpt-scroll" id="mptScroll"><table class="mpt" style="--n:${days.length};--nw:${nw};--xw:${xw}px"><thead>${head}${sums}</thead><tbody>${body}</tbody></table></div></section>${lgd||''}`;
}
const mpTlKeyIns=()=>`<span class="mpr-key"><i class="cnt"></i>ตัวเลข = จำนวนที่สอบเทียบ (Instrument แบบเดิม)</span>`;
/* draw into #mpBody keeping the focused day (a live read or a save redraws the timeline while someone moves with the arrow keys) */
function mpTlPut(body,html){
  const ae=document.activeElement;const k=ae&&body.contains(ae)&&ae.dataset&&ae.dataset.mptC;
  if(k&&!MPT.focus)MPT.focus=k;body.innerHTML=html;mpTlAfter();
}
/* after drawing: the scroll place (a month opened fresh starts near today), the focused day */
function mpTlAfter(){
  const sc=$('#mptScroll');if(sc){const k=mpTlKey();
    if(MPT.sc.k===k)sc.scrollLeft=MPT.sc.l;
    else{const th=sc.querySelector('thead th.mpt-d.today');const l=sc.querySelector('thead th.mpt-l');
      sc.scrollLeft=th&&l?Math.max(0,th.offsetLeft-l.offsetWidth-3*th.offsetWidth):0;MPT.sc={k,l:sc.scrollLeft}}}
  if(MPT.focus){const b=document.querySelector(`.mpt [data-mpt-c="${CSS.escape(MPT.focus)}"]`);MPT.focus='';
    const ae=document.activeElement;if(b&&!MPT.pop&&(!ae||ae===document.body||!ae.isConnected||ae.closest('.mpt')))b.focus({preventScroll:true})}
  mpSideDraw();
}
document.addEventListener('scroll',e=>{if(e.target&&e.target.id==='mptScroll')MPT.sc={k:mpTlKey(),l:e.target.scrollLeft}},true);

/* ---------- a day's value ---------- */
function mpSetDay(id,n,raw){
  const r=(S.mpRows||[]).find(x=>x.id===id);if(!r)return;if(!mpCanEdit()){toast('บัญชีนี้แก้ Master Plan ไม่ได้');return}
  const p=mpCodeParse(raw);if(p.bad.length){toast(mpBadMsg(p.bad));return false}/* v4.84.1: work codes only */
  const v=p.v;
  const days=Object.assign({},r.days||{});if(v)days[n]=v;else delete days[n];
  if(JSON.stringify(days)===JSON.stringify(r.days||{}))return;
  MPT.focus=id+'|'+n;mpSave(id,{days});fillMp();
}

/* ---------- the code menu ---------- */
function mpPopEl(){let p=$('#mpPop');if(!p){p=document.createElement('div');p.id='mpPop';p.className='mpp';p.setAttribute('role','dialog');p.hidden=true;document.body.appendChild(p)}return p}
function mpPopOpen(btn,typed){
  const [id,n]=btn.dataset.mptC.split('|');const r=(S.mpRows||[]).find(x=>x.id===id);if(!r||!mpCanEdit())return;
  /* v4.83.0: the work codes for every row; an older Instrument count (a number) can still be typed / kept */
  const ins=false,old=mpBadDay((r.days||{})[n]);/* v4.84.1: a saved value that is not work codes */const [y,m]=mpMonth().split('-').map(Number);const d=new Date(y,m-1,Number(n));
  const cur=typed!=null?typed:String((r.days||{})[n]||'');MPT.pop={id,n,key:mpTlKey(),anchor:btn};
  const p=mpPopEl();
  const keys=ins?[1,2,3,4,5,6,8,10,12,15,20].map(k=>`<button type="button" class="mpp-k cnt" data-mpp-n="${k}">${k}</button>`).join('')
    :MP_CODES.concat(MP_OTHER).map(([c,l])=>`<button type="button" class="mpp-k ${mpTlCls(c)}" data-mpp-k="${esc(c)}" aria-pressed="false" title="${esc(l)}"><b>${esc(c)}</b><small>${esc(l)}</small></button>`).join('');
  p.innerHTML=`<header class="mpp-h"><div><b>${esc(r.tag||r.reqNo||'แถวนี้')}</b><span>${TH_DAY_FULL[d.getDay()]} ${Number(n)} ${TH_MON_FULL[m-1]} ${y+543}${r.reqNo&&r.tag?' · '+esc(r.reqNo):''}</span></div><button type="button" class="icon-btn" data-mpp="x" aria-label="ปิด">×</button></header>
    <div class="mpp-ks${ins?' ins':''}" role="group" aria-label="${ins?'จำนวน':'รหัสงาน · เลือกได้หลายรหัส'}">${keys}</div>
    <label class="mpp-in"><span>${old?`ค่าเดิม "${esc(String((r.days||{})[n]))}" ไม่ใช่รหัสงาน · เลือกรหัสด้านบนแทน หรือกด ล้างช่องนี้`:'รหัส (เลือกด้านบน หรือพิมพ์ตัวย่อ เช่น D/C/I)'}</span><input id="mpp-v" value="${esc(cur)}" ${ins?'inputmode="numeric" maxlength="5"':'list="dl-mpCode" maxlength="60"'} autocomplete="off" aria-label="${ins?'จำนวน':'รหัสงาน'}" aria-describedby="mpp-err"></label>
    <p class="mpp-err" id="mpp-err" aria-live="polite"></p>
    <footer class="mpp-f"><button type="button" class="btn sm" data-mpp="clear">ล้างช่องนี้</button><span class="grow"></span><button type="button" class="btn sm" data-mpp="x">ยกเลิก</button><button type="button" class="btn sm primary" data-mpp="ok">บันทึก</button></footer>`;
  p.hidden=false;mpPopSync();mpPopPlace();
  const inp=$('#mpp-v');inp.focus({preventScroll:true});const L=inp.value.length;try{inp.setSelectionRange(L,L)}catch(e){}
}
function mpPopSync(){const p=$('#mpPop');if(!p||p.hidden)return;const v=$('#mpp-v');const P=mpCodeParse(v&&v.value);const t=new Set(P.v?P.v.toUpperCase().split('/'):[]);
  p.querySelectorAll('[data-mpp-k]').forEach(b=>b.setAttribute('aria-pressed',String(t.has(b.dataset.mppK.toUpperCase()))));
  /* v4.84.1: say at once what will not be accepted, or what a full name becomes */
  const e=$('#mpp-err');if(!e||!v)return;const raw=v.value.trim();
  if(P.bad.length){e.className='mpp-err bad';e.textContent=`ไม่ใช่รหัสงาน: ${P.bad.slice(0,4).join(', ')}${P.bad.length>4?' …':''} · ใช้ตัวย่อเท่านั้น`;v.setAttribute('aria-invalid','true')}
  else{v.removeAttribute('aria-invalid');if(P.v&&P.v!==raw&&P.v.toUpperCase()!==raw.toUpperCase().replace(/\s+/g,'')){e.className='mpp-err ok';e.textContent=`จะบันทึกเป็น ${P.v}`}else{e.className='mpp-err';e.textContent=''}}}
function mpPopPlace(){
  const p=$('#mpPop');if(!p||p.hidden||!MPT.pop)return;let b=MPT.pop.anchor;
  if(!b||!b.isConnected)b=MPT.pop.anchor=document.querySelector(`[data-mpt-c="${CSS.escape(MPT.pop.id+'|'+MPT.pop.n)}"]`);
  const z=parseFloat(getComputedStyle(document.body).zoom)||1;const r=b&&b.getBoundingClientRect();
  const vw=window.innerWidth/z,vh=window.innerHeight/z,w=p.offsetWidth,h=p.offsetHeight;
  if(!r||!r.width){p.style.left=Math.max(8,(vw-w)/2)+'px';p.style.top=Math.max(8,(vh-h)/2)+'px';return}
  const left=Math.max(8,Math.min(r.left/z+r.width/z/2-w/2,vw-w-8));let top=r.bottom/z+6;if(top+h>vh-8&&r.top/z-h-6>=8)top=r.top/z-h-6;
  p.style.left=left+'px';p.style.top=Math.max(8,Math.min(top,vh-h-8))+'px';
}
function mpPopClose(back){const p=$('#mpPop');if(!p||p.hidden)return;const P=MPT.pop;if(p.contains(document.activeElement))document.activeElement.blur();p.hidden=true;MPT.pop=null;
  if(back&&P){const b=document.querySelector(`[data-mpt-c="${CSS.escape(P.id+'|'+P.n)}"]`);if(b)b.focus({preventScroll:true})}}
function mpPopSave(v){const P=MPT.pop;if(!P)return;
  /* v4.84.1: not work codes → the menu stays open with the reason */
  if(mpCodeParse(v).bad.length){mpPopSync();const i=$('#mpp-v');if(i){i.focus({preventScroll:true});const e=$('#mpp-err');if(e){e.classList.remove('shake');void e.offsetWidth;e.classList.add('shake')}}return}
  mpPopClose(false);if(P.key!==mpTlKey())return;
  const r=(S.mpRows||[]).find(x=>x.id===P.id);if(!r)return;const before=String((r.days||{})[P.n]||'');
  mpSetDay(P.id,P.n,v);if(before===String(((r.days||{})[P.n])||'')){const b=document.querySelector(`[data-mpt-c="${CSS.escape(P.id+'|'+P.n)}"]`);if(b)b.focus({preventScroll:true})}}
document.addEventListener('click',e=>{
  const p=e.target.closest('#mpPop');if(!p)return;
  const k=e.target.closest('[data-mpp-k]');if(k){const inp=$('#mpp-v');const pv=mpCodeParse(inp.value).v;const t=pv?pv.split('/'):[];/* v4.84.1: only the codes already there stay (a non-code part is dropped) */const c=k.dataset.mppK;
    const i=t.findIndex(x=>x.toUpperCase()===c.toUpperCase());if(i>=0)t.splice(i,1);else t.push(c);inp.value=mpCodeSort(t).join('/');mpPopSync();inp.focus({preventScroll:true});return}
  const nb=e.target.closest('[data-mpp-n]');if(nb){mpPopSave(nb.dataset.mppN);return}
  const a=e.target.closest('[data-mpp]');if(!a)return;const act=a.dataset.mpp;
  if(act==='x')mpPopClose(true);else if(act==='clear')mpPopSave('');else if(act==='ok')mpPopSave(($('#mpp-v')||{}).value||'');
});
document.addEventListener('input',e=>{if(e.target.id==='mpp-v')mpPopSync()});
document.addEventListener('keydown',e=>{
  if(e.target.id==='mpp-v'){if(e.key==='Enter'){e.preventDefault();mpPopSave(e.target.value)}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();mpPopClose(true)}return}
  if(e.key==='Escape'&&MPT.pop&&e.target.closest&&e.target.closest('#mpPop')){e.preventDefault();mpPopClose(true)}
},true);
document.addEventListener('pointerdown',e=>{if(MPT.pop&&!e.target.closest('#mpPop')&&!e.target.closest('[data-mpt-c]'))mpPopClose(false)},true);
window.addEventListener('resize',()=>mpPopPlace());
document.addEventListener('scroll',e=>{if(MPT.pop&&!(e.target.closest&&e.target.closest('#mpPop')))mpPopPlace()},true);

/* ---------- the timeline's clicks and keys ---------- */
document.addEventListener('click',e=>{
  const c=e.target.closest('[data-mpt-c]');if(c){if(c.closest('#mpSide')||c.closest('.mpt'))mpPopOpen(c);return}
  const f=e.target.closest('[data-mpt-fold]');if(f){const pn=f.dataset.mptFold;if(S.mp.fold.has(pn))S.mp.fold.delete(pn);else S.mp.fold.add(pn);fillMp();return}
  if(e.target.closest('[data-mpt-foldall]')){const G=mpGroups(mpSorted().filter(mpMatch)).filter(g=>g.pn);
    if(G.some(g=>!S.mp.fold.has(g.pn)))G.forEach(g=>S.mp.fold.add(g.pn));else S.mp.fold.clear();fillMp();return}
  const s=e.target.closest('[data-mpt-side]');if(s){const [k,...id]=s.dataset.mptSide.split('|');mpSideOpen(k,id.join('|'));return}
  if(e.target.closest('[data-mps-close]'))mpSideClose();
});
document.addEventListener('keydown',e=>{const t=e.target;if(!t.matches||!t.matches('.mpt [data-mpt-c]'))return;
  const [id,n]=t.dataset.mptC.split('|');
  const mv={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key];
  if(mv){e.preventDefault();let go=null;
    if(mv[1]){go=document.querySelector(`.mpt [data-mpt-c="${CSS.escape(id+'|'+(Number(n)+mv[1]))}"]`)}
    else{let tr=t.closest('tr');do{tr=mv[0]<0?tr.previousElementSibling:tr.nextElementSibling}while(tr&&!tr.classList.contains('mpt-r'));
      go=tr&&tr.querySelector(`[data-mpt-c$="|${n}"]`)}
    if(go){go.focus();go.scrollIntoView({block:'nearest',inline:'nearest'})}return}
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();mpSetDay(id,n,'');return}
  if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&/[A-Za-z]/.test(e.key)){e.preventDefault();mpPopOpen(t,e.key)}/* v4.84.1: codes start with a letter */
});

/* ---------- the side panel ---------- */
function mpSideEl(){let a=$('#mpSide');if(!a){a=document.createElement('aside');a.id='mpSide';a.className='mps';a.setAttribute('aria-label','รายละเอียด Master Plan');a.hidden=true;document.body.appendChild(a)}return a}
function mpSideOpen(k,id){MPT.side={k,id,key:mpTlKey()};mpSideDraw(true);fillMp();
  const a=$('#mpSide');if(a){const f=a.querySelector('.mps-b input:not([disabled]),.mps-b select');if(f&&!window.matchMedia('(hover:none)').matches)f.focus({preventScroll:true});else a.focus&&a.focus()}}
function mpSideClose(){const a=$('#mpSide');MPT.side=null;if(a){a.hidden=true;a.innerHTML=''}document.body.classList.remove('mps-open');
  if(S.view==='mplan')fillMp()}
function mpTlClose(){mpPopClose(false);if(MPT.side){const a=$('#mpSide');MPT.side=null;if(a){a.hidden=true;a.innerHTML=''}document.body.classList.remove('mps-open')}}
function mpSideDraw(fresh){
  const s=MPT.side;if(!s)return;
  if(s.key!==mpTlKey()||S.view!=='mplan'||!S.mpRows){mpTlClose();return}
  const a=mpSideEl();const ed=mpCanEdit();let html='';/* v4.83.0: the kind is the row's own (a group = Instrument when every row is) */
  if(s.k==='r'){const r=S.mpRows.find(x=>x.id===s.id);if(!r){mpTlClose();return}html=mpSideRow(r,ed,mpKind(r)==='ins')}
  else{const g=mpGroups(mpSorted()).find(x=>x.pn===s.id);if(!g){mpTlClose();return}html=mpSideGrp(g,ed,g.rows.every(r=>mpKind(r)==='ins'))}
  const same=!fresh&&a.dataset.k===s.k+'|'+s.id;a.dataset.k=s.k+'|'+s.id;
  keepTyping(a,()=>{a.innerHTML=html},same);a.hidden=false;document.body.classList.add('mps-open');
}
function mpSideDays(r,ed,ins){
  const [y,m]=mpMonth().split('-').map(Number);const dv=r.days||{};
  const ks=Object.keys(dv).filter(k=>String(dv[k]||'').trim()).sort((a,b)=>a-b);
  const chips=ks.map(k=>{const d=new Date(y,m-1,Number(k));const v=String(dv[k]);const c=mpTlCls(v)+mpBadCls(v);
    return ed?`<button type="button" class="mps-day" data-mpt-c="${esc(r.id)}|${k}" aria-label="วันที่ ${k}: ${esc(v)} · กดเพื่อแก้"><small>${TH_DAY[d.getDay()]} ${k}</small><b class="mpt-c ${c}">${esc(v)}</b></button>`
      :`<span class="mps-day"><small>${TH_DAY[d.getDay()]} ${k}</small><b class="mpt-c ${c}">${esc(v)}</b></span>`}).join('');
  const add=ed?`<label class="mps-add"><span>+ ลงวัน</span><select data-mps-day="${esc(r.id)}" aria-label="เลือกวันที่จะลงรหัสงาน"><option value="">เลือกวันที่…</option>${mpDays().map(d=>{const n=d.getDate();return `<option value="${n}"${dv[n]?' disabled':''}>${TH_DAY[d.getDay()]} ${n} ${TH_MON[m-1]}</option>`}).join('')}</select></label>`:'';
  return `<div class="mps-sec"><h4>วันที่ลงรหัสงานเดือนนี้${ins?` · Total cal <b>${mpCal(r)}</b> / Booking ${esc(r.booking||'0')}`:''}</h4><div class="mps-days">${chips||'<span class="hint">ยังไม่ลงวัน</span>'}${add}</div></div>`;
}
function mpSideRow(r,ed,ins){
  /* v4.83.0: the Flow Meter form for every row (an Instrument row skips Size / Flow meter No. / Ins / Flowcom / Clamp-on), then the Instrument-only fields */
  const F=ins?['reqNo','jobNo','tag','cust','type','sale','remark']:['reqNo','jobNo','tag','cust','size','type','sale','fm','ins','fc','co','remark'];
  const FI=ins?['lab','plant','range','remove','cal','install','bu','rs','contact','booking']:[];
  const wide=new Set(['cust','range','remark','contact','reqNo','jobNo','tag']);const dl=ins?Object.assign({},MP_DL,MPI_DL):MP_DL;
  const job=r.reqNo&&S.jobs.find(j=>j.state!=='cancelled'&&String(j.planNo||'').toUpperCase()===String(r.reqNo).trim().toUpperCase());
  const fld=f=>{const v=String(r[f]||'');const id='mps-'+f;
    return `<label class="mps-f${wide.has(f)?' w':''}" for="${id}"><span>${esc(MP_LBL[f]||f)}</span>${ed?`<input id="${id}" class="mp-in${f==='reqNo'||f==='jobNo'||f==='tag'?' mono':''}" data-mp="${esc(r.id)}|${f}" value="${esc(v)}"${dl[f]?` list="${dl[f]}"`:''}${MP_NUM.has(f)?' inputmode="numeric"':''} maxlength="${f==='remark'||f==='range'?200:80}" autocomplete="off">`:`<b id="${id}">${esc(v)||'—'}</b>`}</label>`};
  const pn=String(r.reqNo||'').trim();
  return `<header class="mps-h"><div><small>${mpKindPick(r,ed)}${pn?' · <button type="button" class="lnk" data-mpt-side="g|'+esc(pn.toUpperCase())+'">'+esc(pn)+'</button>':' · ยังไม่มี Request No.'}</small><h3 class="mono">${esc(r.tag||'(ยังไม่มี Tag)')}</h3>
      <p>${r.jobNo?`JOB No. <b class="mono">${esc(r.jobNo)}</b>`:'<span class="nojob">ยังไม่เปิด JOB</span>'}${r.cust?' · '+esc(r.cust):''}</p></div><button type="button" class="icon-btn" data-mps-close="" aria-label="ปิดแผงรายละเอียด">×</button></header>
    <div class="mps-b">${mpSideDays(r,ed,ins)}<div class="mps-sec"><h4>รายละเอียด${ed?' <small>บันทึกทันทีเมื่อออกจากช่อง</small>':''}</h4><div class="mps-grid">${F.map(fld).join('')}</div></div>${FI.length?`<div class="mps-sec mps-ins"><h4>เฉพาะ Instrument</h4><div class="mps-grid">${FI.map(fld).join('')}</div></div>`:''}</div>
    <footer class="mps-ft">${can('del')?`<button type="button" class="btn sm danger" data-mp-del="${esc(r.id)}">ลบแถวนี้</button>`:''}<span class="grow"></span>
      ${job?`<button type="button" class="btn sm" data-job-open="${esc(job.id)}">ใบรับคำร้อง</button>`:''}${ed?`<button type="button" class="btn sm primary" data-mp-add="${esc(r.id)}">+ เพิ่มเครื่องถัดไป</button>`:''}</footer>`;
}
/* the row's kind (v4.83.0): Flow Meter | Instrument, changed here (an older mpins row stays Instrument until ย้าย) */
function mpKindPick(r,ed){
  if(r._ent==='mpins')return '<span class="mps-kind ins" title="ยังเก็บแยกแบบเดิม · กด ย้ายเข้า Master Plan รวม ด้านบน">Instrument แบบเดิม</span>';
  const k=mpKind(r);if(!ed)return `<span class="mps-kind ${k}">${MP_KIND[k]}</span>`;
  return `<select class="mps-kind ${k}" data-mp-kindset="${esc(r.id)}" aria-label="ชนิดเครื่อง">${['fm','ins'].map(x=>`<option value="${x}"${x===k?' selected':''}>${MP_KIND[x]}</option>`).join('')}</select>`;
}
document.addEventListener('change',e=>{const t=e.target;if(!t.matches||!t.matches('select[data-mp-kindset]'))return;
  if(!mpCanEdit()){toast('บัญชีนี้แก้ Master Plan ไม่ได้');return}
  const r=(S.mpRows||[]).find(x=>x.id===t.dataset.mpKindset);if(!r||r._ent==='mpins')return;const k=t.value==='ins'?'ins':'';
  if((r.kind||'')===k)return;mpSave(r.id,{kind:k});fillMp();toast(`${r.tag||'แถวนี้'} · ${MP_KIND[k||'fm']}`);
});
function mpSideGrp(g,ed,ins){
  const job=S.jobs.find(j=>j.state!=='cancelled'&&String(j.planNo||'').toUpperCase()===g.pn);
  const first=f=>{const r=g.rows.find(x=>String(x[f]||'').trim());return r?String(r[f]).trim():''};
  const nw=typeof mpInTag==='function'?mpInTag(g.pn):'';
  const kv=[['Customer',first('cust')],['Plant',first('plant')],['SALE',first('sale')],['ชื่อลูกค้า',first('contact')]].filter(x=>x&&x[1]);/* Plant / ชื่อลูกค้า come from Instrument rows */
  const meters=g.rows.map((r,i)=>{const n=Object.values(r.days||{}).filter(v=>String(v||'').trim()).length;const ins=mpKind(r)==='ins';
    return `<li><button type="button" class="mps-m" data-mpt-side="r|${esc(r.id)}"><span class="no">${i+1}</span><span><b class="mono">${esc(r.tag||'(ยังไม่มี Tag)')}</b>${ins?' <i class="mp-kb">INS</i>':''}<small>${r.jobNo?esc(r.jobNo):'<em class="nojob">ยังไม่เปิด JOB</em>'}${ins?(r.booking?` · Cal ${mpCal(r)}/${esc(r.booking)}`:''):(r.size||r.type?' · '+esc([r.size?r.size+'"':'',r.type].filter(Boolean).join(' ')):'')}</small></span><i>${n?n+' วัน':'ยังไม่ลงวัน'}</i></button></li>`}).join('');
  return `<header class="mps-h"><div><small>Request No. · ${ins?'Instrument':g.rows.some(r=>mpKind(r)==='ins')?'Flow Meter + Instrument':'Flow Meter'}</small><h3 class="mono">${esc(g.label)} ${nw}</h3><p>${g.rows.length} เครื่อง${first('cust')?' · '+esc(first('cust')):''}</p></div><button type="button" class="icon-btn" data-mps-close="" aria-label="ปิดแผงรายละเอียด">×</button></header>
    <div class="mps-b">
      ${ed?`<div class="mps-sec"><label class="mps-f w" for="mps-grp"><span>Request No. (แก้แล้วย้ายทุกเครื่องในกลุ่ม)</span><input id="mps-grp" class="mp-in mono" data-mp-grp="${esc(g.pn)}" value="${esc(g.label)}" maxlength="80" autocomplete="off"></label></div>`:''}
      <div class="mps-sec"><h4>ประเภทงาน</h4><div class="mps-svc">${mpSvcHtml(g,ed)||'<span class="hint">ยังไม่เลือก</span>'}</div></div>
      ${kv.length?`<div class="mps-sec"><dl class="mps-kv">${kv.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>`:''}
      <div class="mps-sec"><h4>เครื่องใน Request นี้ <small>กดเพื่อดูและแก้</small></h4><ol class="mps-ms">${meters}</ol></div></div>
    <footer class="mps-ft">${job?`<button type="button" class="btn sm" data-job-open="${esc(job.id)}">เปิดใบรับคำร้อง</button>`:''}<span class="grow"></span>${ed?`<button type="button" class="btn sm primary" data-mp-add="${esc(g.rows[g.rows.length-1].id)}">+ เพิ่มเครื่อง</button>`:''}</footer>`;
}
/* renaming the Request No. in the panel: the panel follows the new one (runs before master-plan.js's handler redraws) */
document.addEventListener('change',e=>{const t=e.target;if(!t.matches||!t.matches('#mpSide input[data-mp-grp]')||!MPT.side)return;
  const v=t.value.trim();if(v)MPT.side.id=v.toUpperCase()},true);
/* "+ ลงวัน": the menu of that day opens beside the picker */
document.addEventListener('change',e=>{const t=e.target;if(!t.matches||!t.matches('select[data-mps-day]')||!t.value)return;
  const fake=document.createElement('button');fake.dataset.mptC=t.dataset.mpsDay+'|'+t.value;const n=t.value;t.value='';
  mpPopOpen(fake);if(MPT.pop){MPT.pop.anchor=t;mpPopPlace()}void n});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&MPT.side&&!MPT.pop&&e.target.closest&&e.target.closest('#mpSide')){e.preventDefault();mpSideClose()}});
