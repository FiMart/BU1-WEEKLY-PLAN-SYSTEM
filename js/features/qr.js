'use strict';
/* BU1 Weekly Plan · QR code on the paper head + scanning (user, 18 Nov 2026: "เพิ่ม data flow meter check sheet และ เพิ่มระบบการสแกน qr code อยู่บนหัวกระดาษ";
   chose: the QR opens that Check Sheet (an older paper QR that holds only a PN, like "PN-26-10020", opens that PN's plan) · scanned by a phone's own
   camera (the QR is a link to this app) and by สแกน QR in the app · on every Check Sheet and on FLS-F-018).
   QR = <this app>?cs=<check id> | ?job=<booking id> (?pn=<PN> also works). The link is kept through sign-in (sessionStorage) and opened once the
   data is ready (deepLinkTry, from render()). Libraries load from jsDelivr only when needed: qrcode-generator (making) and jsQR (reading, when the
   browser has no BarcodeDetector). */
const QR_LIB='https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
const QR_READ_LIB='https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
/* make sure the QR maker is loaded before a print page is built (resolves null when offline: the page prints without the QR) */
const qrReady=()=>loadLib(QR_LIB,'qrcode').catch(()=>null);
const qrLink=(k,id)=>`${location.origin}${location.pathname}?${k}=${encodeURIComponent(id)}`;
/* the QR as an <img> (GIF data URL: prints, goes into PDF files and downloaded copies); '' when the maker is not loaded */
function qrImg(text,px){
  if(typeof window.qrcode!=='function')return '';
  try{const q=window.qrcode(0,'M');q.addData(text);q.make();return `<img class="qr" src="${q.createDataURL(4,0)}" width="${px}" height="${px}" alt="QR" style="display:block;width:${px}px;height:${px}px;image-rendering:pixelated">`}catch(e){return ''}
}
/* the block on a print head: QR + the lines under it */
const qrBlock=(link,lines,px)=>{const img=qrImg(link,px||62);return img?`<div style="display:grid;justify-items:center;gap:1px;font-size:8.5px;line-height:1.2;text-align:center">${img}${lines.filter(Boolean).map(l=>`<span style="white-space:nowrap">${esc(l)}</span>`).join('')}</div>`:''};

/* ---------- opening a document from a link / a scan ---------- */
const QR_DL={k:'',v:''};
(()=>{try{const p=new URLSearchParams(location.search);for(const k of ['cs','job','pn']){const v=p.get(k);if(v){QR_DL.k=k;QR_DL.v=v;sessionStorage.setItem('bu1wp.qrdl',k+'|'+v);break}}
  if(!QR_DL.k){const s=sessionStorage.getItem('bu1wp.qrdl');if(s){const i=s.indexOf('|');QR_DL.k=s.slice(0,i);QR_DL.v=s.slice(i+1)}}}catch(e){}})();
function qrClear(){QR_DL.k='';try{sessionStorage.removeItem('bu1wp.qrdl');const u=new URL(location.href);['cs','job','pn'].forEach(x=>u.searchParams.delete(x));history.replaceState(history.state,'',u.pathname+u.search+u.hash)}catch(e){}}
/* called at the end of every render(): opens the linked document once signed in and its list is read */
function deepLinkTry(){
  if(!QR_DL.k||notReady()||S.mode==='connecting')return;
  const k=QR_DL.k,v=QR_DL.v;if(k==='cs'&&!S.checksReady||k==='job'&&!S.jobsReady)return;
  qrClear();setTimeout(()=>qrGo(k,v),0);
}
function qrGo(k,v){
  v=String(v||'').trim();
  if(k==='cs'){const c=csById(v)||S.checks.find(x=>String(x.no).toUpperCase()===v.toUpperCase());if(c){openCs(c.id);return}toast('ไม่พบ Check Sheet นี้ในระบบ (อาจถูกลบไปแล้ว)');return}
  if(k==='job'){const j=jbById(v)||S.jobs.find(x=>String(x.jobNo).toUpperCase()===v.toUpperCase());if(j){goView('jobs');openJob(j.id);return}toast('ไม่พบใบรับคำร้องนี้ในระบบ');return}
  if(k==='pn')qrPn(v);
}
/* a PN: one plan opens straight away; several days (or a booking only) open ค้นหาด่วน with the PN, which lists every plan, booking and sheet of it */
async function qrPn(pn){
  pn=pn.toUpperCase();const pool=new Map();
  (typeof NTF!=='undefined'&&NTF.range||[]).concat(S.tasks,[...known.values()],ALL.data||[]).forEach(t=>{if(t&&String(t.planNo).toUpperCase()===pn)pool.set(t.id,t)});
  if(!pool.size){try{(await Store.where('tasks','planNo','==',pn)).forEach(t=>{t=normTask(t);known.set(t.id,t);pool.set(t.id,t)})}catch(e){}}
  const l=[...pool.values()];
  if(l.length===1){openTask(l[0].id);return}
  if(!l.length&&!S.jobs.some(j=>String(j.planNo).toUpperCase()===pn)&&!S.checks.some(c=>String(c.planNo).toUpperCase()===pn)){toast(`ไม่พบ ${pn} ในระบบ`);return}
  qkOpen();$('#qkQ').value=pn;qkDraw();
}
/* what a scanned QR holds: a link of this app (any address), a Check Sheet / booking number, or a PN */
function qrHandle(txt){
  const s=String(txt||'').trim();
  try{const u=new URL(s);for(const k of ['cs','job','pn']){const v=u.searchParams.get(k);if(v){qrGo(k,v);return}}}catch(e){}
  const S2=s.toUpperCase();const cs=S2.match(/\b(QC|DF|RR|SR)-\d{2}-\d{5}\b/);const jb=S2.match(/\bJB-\d{2}-\d{5}\b/);const pn=S2.match(/\bPN-\d{2}-\d{4,5}\b/);/* PN-YY-NNNN since v4.65.0 */
  const jn=S2.match(/\bJB\d{2}-[A-Z0-9.]+-\d{4,}\b/);/* a meter's JOB No. (v4.69.0): opens the request that holds it */
  if(cs){qrGo('cs',cs[0]);return}if(jb){qrGo('job',jb[0]);return}
  if(jn&&typeof jobNoFind==='function'){const f=jobNoFind(jn[0]);if(f){goView('jobs');openJob(f.job.id);toast(`JOB No. ${jn[0]} · ${f.item.tag||''} · ใบรับคำร้อง ${jbNo(f.job)}`);return}toast(`ไม่พบ JOB No. ${jn[0]} ในใบรับคำร้อง`);return}
  if(pn){qrGo('pn',pn[0]);return}
  toast(`QR นี้ไม่ใช่เอกสารของระบบ: ${s.slice(0,60)}`);
}

/* ---------- สแกน QR in the app: the camera (BarcodeDetector, else jsQR), or a photo from the device ---------- */
const QR_SCAN={stream:null,raf:0,det:null,busy:false,cv:null};
function qrMsg(m,bad){const p=$('#qrMsg');if(p){p.textContent=m;p.classList.toggle('bad',!!bad)}}
/* onText (v4.75.0, Lab โหมดสแกน): the camera stays open and every new code goes to onText(text) → a message shown under the picture;
   without it a code closes the scanner and opens what it points to (qrHandle) */
async function qrScan(onText){
  QR_SCAN.cb=typeof onText==='function'?onText:null;QR_SCAN.last='';QR_SCAN.lastAt=0;
  let d=$('#qrDlg');
  if(!d){d=document.createElement('dialog');d.id='qrDlg';d.className='qr-dlg';d.setAttribute('aria-labelledby','qrT');document.body.appendChild(d);
    d.innerHTML=`<div class="qr-wrap"><header><b id="qrT">สแกน QR code</b><button type="button" class="icon-btn" data-qr-close aria-label="ปิด">✕</button></header>
      <div class="qr-cam"><video id="qrVid" playsinline muted></video><i class="qr-aim" aria-hidden="true"></i></div><p id="qrMsg" class="qr-msg" role="status"></p>
      <div class="qr-act"><label class="btn"><input type="file" id="qrFile" accept="image/*" class="sr-only">เลือกรูปถ่าย QR</label><button type="button" class="btn" data-qr-close>ปิด</button></div></div>`;
    d.addEventListener('click',e=>{if(e.target===d||e.target.closest('[data-qr-close]'))d.close()});
    d.addEventListener('close',qrStop);
    $('#qrFile').addEventListener('change',async e=>{const f=e.target.files&&e.target.files[0];e.target.value='';if(!f)return;qrMsg('กำลังอ่านรูป…');
      const img=new Image();const u=URL.createObjectURL(f);try{img.src=u;await img.decode();const t=await qrRead(img);if(t){if(QR_SCAN.cb){const r=await QR_SCAN.cb(t);qrMsg(r||t)}else{d.close();qrHandle(t)}}else qrMsg('อ่าน QR ในรูปไม่ได้ · ถ่ายให้ QR ชัดและเต็มกรอบมากขึ้น',true)}
      catch(err){qrMsg('เปิดรูปนี้ไม่ได้',true)}finally{URL.revokeObjectURL(u)}})}
  if(!d.open)d.showModal();qrMsg('กำลังเปิดกล้อง…');
  if(!QR_SCAN.det&&'BarcodeDetector' in window){try{const f=await window.BarcodeDetector.getSupportedFormats();if(f.includes('qr_code'))QR_SCAN.det=new window.BarcodeDetector({formats:['qr_code']})}catch(e){}}
  if(!QR_SCAN.det)loadLib(QR_READ_LIB,'jsQR').catch(()=>{});
  try{
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw new Error('nocam');
    QR_SCAN.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(!d.open){qrStop();return}
    const v=$('#qrVid');v.srcObject=QR_SCAN.stream;await v.play();qrMsg('ส่องกล้องไปที่ QR code บนหัวกระดาษ');qrLoop();
  }catch(e){qrMsg(e&&e.name==='NotAllowedError'?'ไม่ได้รับอนุญาตให้ใช้กล้อง · กด "เลือกรูปถ่าย QR" แทนได้':'เปิดกล้องไม่ได้ · กด "เลือกรูปถ่าย QR" แทนได้',true)}
}
/* the text of the first QR in a video frame / picture, or null */
async function qrRead(src){
  if(QR_SCAN.det){try{const r=await QR_SCAN.det.detect(src);if(r&&r[0])return r[0].rawValue}catch(e){}}
  if(!window.jsQR){try{await loadLib(QR_READ_LIB,'jsQR')}catch(e){return null}}
  const w=src.videoWidth||src.naturalWidth||src.width,h=src.videoHeight||src.naturalHeight||src.height;if(!w||!h)return null;
  const sc=Math.min(1,900/Math.max(w,h));const cv=QR_SCAN.cv||(QR_SCAN.cv=document.createElement('canvas'));cv.width=Math.round(w*sc);cv.height=Math.round(h*sc);
  const x=cv.getContext('2d',{willReadFrequently:true});x.drawImage(src,0,0,cv.width,cv.height);const im=x.getImageData(0,0,cv.width,cv.height);
  const r=window.jsQR(im.data,im.width,im.height,{inversionAttempts:'attemptBoth'});return r&&r.data?r.data:null;
}
function qrLoop(){
  const v=$('#qrVid');let last=0;
  const tick=async now=>{if(!QR_SCAN.stream)return;QR_SCAN.raf=requestAnimationFrame(tick);if(QR_SCAN.busy||now-last<200||v.readyState<2)return;last=now;QR_SCAN.busy=true;
    try{const t=await qrRead(v);
      if(t&&QR_SCAN.stream&&QR_SCAN.cb){if(t!==QR_SCAN.last||now-QR_SCAN.lastAt>3000){QR_SCAN.last=t;QR_SCAN.lastAt=now;const r=await QR_SCAN.cb(t);qrMsg(r||t)}}/* keep scanning; the same code is read once in 3 s */
      else if(t&&QR_SCAN.stream){const d=$('#qrDlg');if(d&&d.open)d.close();qrHandle(t)}}finally{QR_SCAN.busy=false}};
  QR_SCAN.raf=requestAnimationFrame(tick);
}
function qrStop(){cancelAnimationFrame(QR_SCAN.raf);if(QR_SCAN.stream){QR_SCAN.stream.getTracks().forEach(t=>t.stop());QR_SCAN.stream=null}const v=$('#qrVid');if(v)v.srcObject=null}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-qr-scan]');if(b)qrScan(null)});

/* ---------- ป้าย QR JOB No. ติดเครื่อง (v4.75.1, user 2 Dec 2026: "เพิ่มปุ่มพิมพ์ป้าย QR JOB No. ติดเครื่อง"; chose both papers, picked when
   printing — A4 sticker sheet 3 × 8 = 24 labels of 70 × 37 mm (a start position skips labels already used) or a label printer, one 50 × 30 mm
   label a page · QR + JOB No. + TAG + PN + customer + Lab · buttons in the Lab tracking table, the request's meter section and the Lab
   board's meter card). The QR holds the JOB No. as plain text: Lab โหมดสแกน, keyboard barcode readers and สแกน QR (opens the request) read it.
   rows = [{jobNo, tag, pn, cust, lab}]; meters without a JOB No. are skipped (said in the dialog). ---------- */
const JNL={fmt:'a4',start:1};
try{const v=localStorage.getItem('bu1wp.jnlFmt');if(v==='a4'||v==='roll')JNL.fmt=v}catch(e){}
const jnlRow=(j,it)=>({jobNo:String(it.jobNo||'').trim().toUpperCase(),tag:String(it.tag||'').trim(),pn:(j&&j.planNo)||'',cust:(j&&j.customer)||'',lab:it.lab&&typeof jbLabCode==='function'?jbLabCode(it.lab):''});
function jnLabels(rows,title){
  const ok=rows.filter(r=>r.jobNo);const skip=rows.length-ok.length;
  if(!ok.length){toast(rows.length?'เครื่องที่เลือกยังไม่เปิด JOB · ยังไม่มีเลขให้พิมพ์ป้าย':'ไม่มีเครื่องให้พิมพ์ป้าย');return}
  qrReady();let d=$('#jnlDlg');
  if(!d){d=document.createElement('dialog');d.id='jnlDlg';d.className='confirm-dlg jnl-dlg';d.setAttribute('aria-labelledby','jnlT');document.body.appendChild(d)}
  const f=JNL.fmt;
  d.innerHTML=`<form method="dialog" class="confirm-wrap"><h2 id="jnlT">พิมพ์ป้าย QR JOB No. · ${ok.length} ป้าย</h2>
    <p>${esc(title||'')}${skip?` · ข้าม ${skip} เครื่องที่ยังไม่เปิด JOB`:''}</p>
    <div class="jnl-opt" role="radiogroup" aria-label="กระดาษ">
      <label><input type="radio" name="jnl-fmt" value="a4"${f==='a4'?' checked':''}><span><b>กระดาษสติกเกอร์ A4</b><small>24 ดวงต่อแผ่น (3 × 8) · ดวงละ 70 × 37 มม. · เครื่องพิมพ์สำนักงาน</small></span></label>
      <label><input type="radio" name="jnl-fmt" value="roll"${f==='roll'?' checked':''}><span><b>เครื่องพิมพ์ฉลาก</b><small>1 ดวงต่อหน้า · 50 × 30 มม.</small></span></label></div>
    <label class="jnl-start"${f==='a4'?'':' hidden'}><span>เริ่มที่ดวงที่ (ข้ามดวงที่ใช้ไปแล้วบนแผ่น)</span><input type="number" id="jnl-start" min="1" max="24" value="${JNL.start}"></label>
    <div class="confirm-act"><button type="button" class="btn" data-jnl="no">ยกเลิก</button><button type="button" class="btn primary" data-jnl="go">พิมพ์ป้าย</button></div></form>`;
  d.onchange=e=>{if(e.target.name==='jnl-fmt'){const s=d.querySelector('.jnl-start');if(s)s.hidden=e.target.value!=='a4'}};
  d.onclick=e=>{const b=e.target.closest('[data-jnl]');if(!b){if(e.target===d)d.close();return}if(b.dataset.jnl==='no'){d.close();return}
    const fmt=(d.querySelector('input[name="jnl-fmt"]:checked')||{}).value||'a4';const start=Math.max(1,Math.min(24,Math.floor(Number(($('#jnl-start')||{}).value)||1)));
    JNL.fmt=fmt;JNL.start=start;try{localStorage.setItem('bu1wp.jnlFmt',fmt)}catch(err){}d.close();
    const go=()=>csOpenPrint(jnlHtml(ok,fmt,fmt==='a4'?start:1),`ป้าย-JOB-No_${ok.length}.html`);
    if(typeof window.qrcode==='function')go();else qrReady().then(go)};/* the print window opens in the same click when the QR maker is loaded (no popup block) */
  d.showModal();
}
function jnlHtml(rows,fmt,start){
  const a4=fmt==='a4';const lab=r=>`<div class="lb"><div class="q">${qrImg(r.jobNo,96)}</div><div class="t"><b>${esc(r.jobNo)}</b>${r.tag?`<span class="tag">${esc(r.tag)}</span>`:''}<span>${esc([r.pn,r.lab].filter(Boolean).join(' · '))}</span>${r.cust?`<span class="cu">${esc(r.cust)}</span>`:''}</div></div>`;
  let pages='';
  if(a4){const cells=Array.from({length:start-1},()=>null).concat(rows);for(let i=0;i<cells.length;i+=24)pages+=`<div class="pg a4">${cells.slice(i,i+24).map(r=>r?lab(r):'<div class="lb no"></div>').join('')}</div>`}
  else pages=rows.map(r=>`<div class="pg roll">${lab(r)}</div>`).join('');
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ป้าย QR JOB No. · ${rows.length} ป้าย</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600;700&family=IBM+Plex+Mono:wght@600;700&display=swap">
<style>@page{size:${a4?'A4':'50mm 30mm'};margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html{background:#d5dce6}body{margin:0;padding:12px;font-family:"IBM Plex Sans Thai",Tahoma,sans-serif;color:#000}
.bar{display:flex;gap:10px;align-items:center;max-width:210mm;margin:0 auto 10px;padding:8px 12px;background:#eef3fa;border-radius:8px;font-size:12px}.bar button{font:inherit;font-weight:600;padding:6px 14px;border-radius:6px;border:0;background:#1462d0;color:#fff;cursor:pointer}
.pg{background:#fff;margin:0 auto 12px;box-shadow:0 3px 14px rgba(11,27,51,.22);overflow:hidden;break-after:page;page-break-after:always}
div.pg:last-of-type{break-after:auto;page-break-after:auto}
.pg.a4{width:210mm;height:296.8mm;display:grid;grid-template-columns:repeat(3,70mm);grid-template-rows:repeat(8,37.1mm)}/* a hair under the paper, or rounding adds a blank page */
.pg.a4 .lb{outline:1px dashed #c3ccd9;outline-offset:-1px}
.lb{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2.5mm;align-items:center;padding:2.5mm 3mm;overflow:hidden}
.q img{display:block;width:25mm!important;height:25mm!important;image-rendering:pixelated}
.t{display:grid;gap:.5mm;min-width:0;line-height:1.2}
.t b{font:700 9.5pt "IBM Plex Mono",monospace;word-break:break-all}
.t span{font-size:7.6pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.t .tag{font-size:9pt;font-weight:700}
.t .cu{color:#333}
.pg.roll{width:50mm;height:29.8mm}.roll .lb{height:29.8mm;padding:1.5mm 2mm;gap:1.5mm}
.roll .q img{width:19mm!important;height:19mm!important}.roll .t b{font-size:6.5pt;white-space:nowrap;word-break:normal}.roll .t span{font-size:6.2pt}.roll .t .tag{font-size:7.4pt}
@media print{html{background:#fff}body{padding:0}.bar{display:none}.pg{margin:0;box-shadow:none}.pg.a4 .lb{outline:0}}</style></head><body>
<div class="bar">${typeof printBackHtml==='function'?printBackHtml():''}<button onclick="window.print()">พิมพ์ป้าย</button><span>${rows.length} ป้าย · ${a4?`กระดาษสติกเกอร์ A4 24 ดวง (70 × 37 มม.)${start>1?` · เริ่มดวงที่ ${start}`:''}`:'ฉลาก 50 × 30 มม.'} · ตั้งการพิมพ์ "ขนาดจริง / 100%" ไม่ย่อหน้า</span></div>
${pages}</body></html>`;
}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-jnl-job]');if(!b)return;
  /* a request's meters: as stored, or as on screen while the request form is open */
  const j=jbById(b.dataset.jnlJob);if(!j)return;const its=(typeof jbEdit!=='undefined'&&jbEdit&&jbEdit.id===j.id?jbEdit.items:j.items)||[];
  const only=b.dataset.jnlItem;jnLabels(its.filter(it=>String(it.tag||'').trim()&&(!only||it.id===only)).map(it=>jnlRow(j,it)),`${jbNo(j)} · ${j.customer||''}`)});