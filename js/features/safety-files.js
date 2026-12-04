'use strict';
/* BU1 Weekly Plan · Safety Training: หนังสือยินยอมอบรม / ไฟล์แนบ of a request (v4.89.0, user 4 Dec 2026: "เวลากดปุ่มขออบรม ในฟอร์มให้เพิ่มการแนบไฟล์
   และแนบรูปไปด้วย"; the photo = หนังสือยินยอมอบรม · camera on phones · drag / drop / paste · photos shrunk before sending · shown in the
   request dialog · more can be added later · a mistaken file can be removed).
   Files go where the request's other files go: bucket safety-docs "requests/<request id>/<uuid>-<safe name>" + a row in safety.attachments
   {request_id, emp_code null, area_document_id null, doc_type_id null, kind 'document', storage_path, note}. note = what it is + whose + the real
   file name ("หนังสือยินยอมอบรม - สมชาย ใจดี - scan.jpg"), so the Safety officer sees it and a download gets that name. No new column.
   One staging list ("bag") per place: rf = the ขออบรม form (sent with the request), rq = the request dialog (sent with its own button). */
const SFX_KINDS=[['consent','หนังสือยินยอมอบรม'],['other','ไฟล์อื่น ๆ']];
const SFX_MAX=10,SFX_MB=20,SFX_PX=2000;
const SFX_ACCEPT='image/*,application/pdf,.pdf,.heic,.heif,.doc,.docx,.xls,.xlsx';
const SFX_OK_RE=/\.(jpe?g|png|gif|webp|heic|heif|bmp|pdf|docx?|xlsx?)$/i;
const SFX_IMG_RE=/\.(jpe?g|png|gif|webp|heic|heif|bmp)$/i;
const RQX={items:[],busy:false};
/* bag → its items, redraw and the people to pick from */
const SFX_BAGS={
  rf:{items:()=>RF.xf||(RF.xf=[]),draw:()=>drawRF(),people:()=>[...(RF.sel||[])]},
  rq:{items:()=>RQX.items,draw:()=>drawRequest(),people:()=>(RQ.people||[]).map(p=>p.emp_code)}};
function sfxFree(list){(list||[]).forEach(it=>{if(it.url)URL.revokeObjectURL(it.url)})}
const sfxSize=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' kB';
function sfxAdd(bag,files){
  const B=SFX_BAGS[bag];if(!B)return;const list=B.items();const bad=[],big=[];let n=0;
  [...files].forEach(f=>{if(!f)return;
    if(!SFX_OK_RE.test(f.name||'')&&!/^image\//.test(f.type||'')){bad.push(f.name||'ไฟล์');return}
    if(f.size>SFX_MB*1048576&&!/^image\/(jpeg|png|webp)$/.test(f.type)){big.push(f.name);return}
    if(list.length>=SFX_MAX)return;
    /* a pasted screenshot has no useful name */
    const name=f.name&&f.name!=='image.png'?f.name:`รูป-${ymd(new Date())}-${list.length+1}.${(f.type.split('/')[1]||'png').replace('jpeg','jpg')}`;
    const file=name===f.name?f:new File([f],name,{type:f.type});
    const img=/^image\/(jpeg|png|gif|webp|bmp)$/.test(file.type);
    list.push({id:uuid(),file,kind:list.some(x=>x.kind==='consent')?'other':'consent',emp:'',url:img?URL.createObjectURL(file):''});n++});
  if(bad.length)toast(`ไม่รับไฟล์ชนิดนี้: ${bad.join(', ')} (รับรูป, PDF, Word, Excel)`);
  if(big.length)toast(`ไฟล์ใหญ่เกิน ${SFX_MB} MB: ${big.join(', ')}`);
  if(list.length>=SFX_MAX&&n<files.length)toast(`แนบได้ครั้งละไม่เกิน ${SFX_MAX} ไฟล์`);
  B.draw();
}
/* the staging list + camera / choose / drop zone */
function sfxBagHtml(bag,busy){
  const B=SFX_BAGS[bag];const list=B.items();const ppl=B.people();
  const rows=list.map(it=>{const nm=it.file.name;
    const th=it.url?`<img src="${esc(it.url)}" alt="">`:`<b>${esc((nm.split('.').pop()||'').toUpperCase().slice(0,4)||'ไฟล์')}</b>`;
    return `<li class="sfx-it"><span class="sfx-th${it.url?' img':''}">${th}</span>
      <div class="sfx-meta"><b title="${esc(nm)}">${esc(nm)}</b><small>${sfxSize(it.file.size)}${SFX_IMG_RE.test(nm)&&it.file.size>1.5*1048576?' · จะย่อก่อนส่ง':''}</small>
        <div class="sfx-sel"><select data-sfx-kind="${bag}|${it.id}" aria-label="ไฟล์นี้คือ"${busy?' disabled':''}>${SFX_KINDS.map(([k,l])=>`<option value="${k}"${it.kind===k?' selected':''}>${l}</option>`).join('')}</select>
          <select data-sfx-emp="${bag}|${it.id}" aria-label="ของใคร"${busy?' disabled':''}><option value="">ทั้งคำขอ / ทุกคน</option>${ppl.map(c=>`<option value="${esc(c)}"${it.emp===c?' selected':''}>${esc(empName(c))}</option>`).join('')}</select></div></div>
      <button type="button" class="sfx-x" data-sfx-del="${bag}|${it.id}" aria-label="เอา ${esc(nm)} ออก"${busy?' disabled':''}>✕</button></li>`}).join('');
  return `<div class="sfx-drop" data-sfx-bag="${bag}">
      <div class="sfx-btns"><label class="btn sm sfx-cam${busy?' is-off':''}">📷 ถ่ายรูป<input type="file" class="sr-only" accept="image/*" capture="environment" data-sfx-pick="${bag}"${busy?' disabled':''}></label>
        <label class="btn sm${busy?' is-off':''}">📎 เลือกไฟล์ / รูป<input type="file" class="sr-only" multiple accept="${SFX_ACCEPT}" data-sfx-pick="${bag}"${busy?' disabled':''}></label>
        <span class="hint sfx-dh">หรือลากไฟล์มาวาง · วางรูปจากคลิปบอร์ด (Ctrl+V)</span></div>
      ${rows?`<ul class="sfx-list">${rows}</ul>`:''}
      <span class="hint">รูปภาพ, PDF, Word, Excel · ไม่เกิน ${SFX_MAX} ไฟล์ต่อครั้ง · รูปที่ใหญ่จะถูกย่อ (ด้านยาว ${SFX_PX} px) ให้ส่งเร็วขึ้น</span></div>`;
}
/* a big photo → JPEG, long side ≤ SFX_PX; anything else (or a failure) is sent as it is */
async function sfxShrink(file){
  if(!/^image\/(jpeg|png|webp|bmp)$/.test(file.type))return file;
  let bmp=null;
  try{
    bmp=typeof createImageBitmap==='function'?await createImageBitmap(file):await new Promise((res,rej)=>{const u=URL.createObjectURL(file);const i=new Image();i.onload=()=>{URL.revokeObjectURL(u);res(i)};i.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('decode'))};i.src=u});
    const W=bmp.width||bmp.naturalWidth,H=bmp.height||bmp.naturalHeight;const sc=Math.min(1,SFX_PX/Math.max(W,H));
    if(sc===1&&file.size<=1.5*1048576)return file;
    const c=document.createElement('canvas');c.width=Math.round(W*sc);c.height=Math.round(H*sc);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(bmp,0,0,c.width,c.height);
    const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));if(!blob||blob.size>=file.size)return file;
    return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'});
  }catch(e){return file}finally{if(bmp&&bmp.close)bmp.close()}
}
const sfxNote=(it,file)=>[(SFX_KINDS.find(k=>k[0]===it.kind)||SFX_KINDS[1])[1],it.emp?empName(it.emp):'',file.name].filter(Boolean).join(' - ');
/* upload one by one, each on its own (a failed file never spoils the others) → {ok:[notes], failed:[messages]} */
async function sfxUpload(rid,list,onStep){
  const ok=[],failed=[];let i=0;
  for(const it of list){i++;if(onStep)onStep(i,list.length);
    let path='';
    try{
      const file=await sfxShrink(it.file);if(file.size>SFX_MB*1048576)throw new Error(`ใหญ่เกิน ${SFX_MB} MB`);
      path=`requests/${rid}/${uuid()}-${safeFileName(file.name)}`;
      const up=await sfTimeout(sb.storage.from('safety-docs').upload(path,file,file.type?{contentType:file.type}:undefined),120000);if(up.error)throw up.error;
      const note=sfxNote(it,file);
      const ins=await sfDb().from('attachments').insert({request_id:rid,emp_code:null,area_document_id:null,doc_type_id:null,kind:'document',storage_path:path,note});
      if(ins.error){try{await sb.storage.from('safety-docs').remove([path])}catch(e){}throw ins.error}
      ok.push(note);
    }catch(err){failed.push(`${it.file.name}: ${(err&&err.message)||err}`)}
  }
  return {ok,failed};
}
/* ---------- request dialog: the request's files ---------- */
const sfxCanAdd=r=>!!r&&sfCanWrite()&&!['completed','cancelled'].includes(r.status);
/* our own general files, while the officer has not started on the request */
const sfxCanDel=(r,a)=>!!r&&sfCanWrite()&&['requested','draft','returned'].includes(r.status)&&!a.area_document_id&&a.kind!=='id_card_photo'&&!a.emp_code;
async function sfxLoad(id){
  try{const {data,error}=await sfTimeout(sfDb().from('attachments').select('*').eq('request_id',id).order('uploaded_at',{ascending:true}));if(error)throw error;
    if(RQ.id!==id)return;RQ.files=data||[];RQ.filesErr=''}
  catch(err){if(RQ.id!==id)return;RQ.files=[];RQ.filesErr=String((err&&err.message)||err)}
  if(!RQX.busy)drawRequest();
}
const sfxIsConsent=a=>/^หนังสือยินยอม/.test(a.note||'');
function sfxFilesHtml(r){
  const fs=RQ.files;const can=sfxCanAdd(r);
  if(fs==null)return `<h4 class="sf-h">หนังสือยินยอม / ไฟล์แนบ</h4>${loading()}`;
  const cons=fs.filter(sfxIsConsent).length;
  const rows=fs.map(a=>{const nm=a.note||String(a.storage_path).split('/').pop();const th=RQ.th.get(a.id);const isImg=SFX_IMG_RE.test(nm)||SFX_IMG_RE.test(a.storage_path);
    const pic=th&&th.kind==='img'?`<img src="${esc(th.url)}" alt="">`:isImg&&!th?'<i class="sfx-ld" aria-hidden="true"></i>':`<b>${esc((nm.split('.').pop()||'').toUpperCase().slice(0,4))}</b>`;
    const tag=a.area_document_id?'เอกสารพื้นที่':a.kind==='id_card_photo'?'รูปหน้าบัตร':sfxIsConsent(a)?'หนังสือยินยอม':'ไฟล์แนบ';
    return `<li class="sfx-it"><button type="button" class="sfx-th${th&&th.kind==='img'?' img':''}" data-sfx-open="${esc(a.id)}" title="เปิดดู">${pic}</button>
      <div class="sfx-meta"><b title="${esc(nm)}">${esc(nm)}</b><small><span class="sfx-tag${sfxIsConsent(a)?' c':''}">${tag}</span> · ${esc(sfDate(a.uploaded_at))}</small></div>
      <span class="sfx-act"><button type="button" class="btn sm" data-sfx-dl="${esc(a.id)}">ดาวน์โหลด</button>${sfxCanDel(r,a)?`<button type="button" class="btn sm danger" data-sfx-rm="${esc(a.id)}"${RQX.busy?' disabled':''}>ลบ</button>`:''}</span></li>`}).join('');
  return `<h4 class="sf-h">หนังสือยินยอม / ไฟล์แนบ (${fs.length})${cons?` <span class="sfx-tag c">หนังสือยินยอม ${cons}</span>`:''}</h4>
    ${RQ.filesErr?`<p class="hint">อ่านรายการไฟล์ไม่สำเร็จ: ${esc(RQ.filesErr)}</p>`:''}
    ${rows?`<ul class="sfx-list done">${rows}</ul>`:'<p class="hint">ยังไม่มีไฟล์แนบ</p>'}
    ${can?`<details class="sfx-more"${RQX.items.length?' open':''}><summary>+ แนบเพิ่ม (หนังสือยินยอม / รูป / ไฟล์)</summary>${sfxBagHtml('rq',RQX.busy)}
      ${RQX.items.length?`<div class="sfx-go"><span class="grow"></span><button type="button" class="btn" data-sfx-clear="rq"${RQX.busy?' disabled':''}>ล้าง</button><button type="button" class="btn primary" data-sf="rqx-up"${RQX.busy?' disabled':''}>${RQX.busy?esc(RQX.busy):`อัปโหลด ${RQX.items.length} ไฟล์`}</button></div>`:''}</details>`:''}`;
}
/* thumbnails of the request's pictures, read once (download → blob URL, freed with the dialog) */
function sfxThumbs(){
  (RQ.files||[]).forEach(a=>{const nm=(a.note||'')+' '+a.storage_path;if(RQ.th.has(a.id)||!SFX_IMG_RE.test(nm))return;RQ.th.set(a.id,null);const id=RQ.id;
    sfPhBlob(a.storage_path).then(r=>{if(RQ.id!==id)return;RQ.th.set(a.id,r);const b=document.querySelector(`#sfDlg [data-sfx-open="${CSS.escape(a.id)}"]`);
      if(b)b.outerHTML=`<button type="button" class="sfx-th${r.kind==='img'?' img':''}" data-sfx-open="${esc(a.id)}" title="เปิดดู">${r.kind==='img'?`<img src="${esc(r.url)}" alt="">`:`<b>${r.kind==='pdf'?'PDF':'รูป'}</b>`}</button>`})
      .catch(()=>{if(RQ.id===id)RQ.th.set(a.id,{kind:'err'})})});
}
async function sfxBlobOf(a){const r=RQ.th.get(a.id);if(r&&r.blob)return r;return sfPhBlob(a.storage_path)}
async function sfxOpen(id){const a=(RQ.files||[]).find(x=>x.id===id);if(!a)return;
  try{const r=await sfxBlobOf(a);RQ.th.set(a.id,r);if(r.url&&r.kind!=='heic'){window.open(r.url,'_blank','noopener');return}sfxDownload(id)}
  catch(err){toast('เปิดไฟล์ไม่สำเร็จ (ไม่มีสิทธิ์ หรือไม่พบไฟล์)')}}
async function sfxDownload(id){const a=(RQ.files||[]).find(x=>x.id===id);if(!a)return;
  try{const r=await sfxBlobOf(a);const name=a.note||String(a.storage_path).split('/').pop();await (downloads||browserDownloads).save({filename:name,data:r.blob})}
  catch(err){toast('ดาวน์โหลดไม่สำเร็จ (ไม่มีสิทธิ์ หรือไม่พบไฟล์)')}}
async function sfxUploadRq(){
  const r=rqOf(RQ.id);if(!r||!sfxCanAdd(r)||RQX.busy||!RQX.items.length||!sfGuard())return;
  RQX.busy='กำลังอัปโหลด…';drawRequest();
  const res=await sfxUpload(r.id,RQX.items,(i,n)=>{RQX.busy=`กำลังอัปโหลด ${i}/${n}…`;const b=document.querySelector('#sfDlg [data-sf="rqx-up"]');if(b)b.textContent=RQX.busy});
  if(res.ok.length)await sfEvent(r.id,'files_updated','แนบเพิ่ม: '+res.ok.join(', '));
  sfxFree(RQX.items);RQX.items=[];RQX.busy=false;
  toast(res.failed.length?`อัปโหลดแล้ว ${res.ok.length} ไฟล์ · ไม่สำเร็จ ${res.failed.length}: ${res.failed.join(' · ')}`:`แนบไฟล์แล้ว ${res.ok.length} ไฟล์ · แจ้งแอป Safety แล้ว`);
  RQ.files=null;drawRequest();sfxLoad(r.id);
}
async function sfxRemove(id){
  const r=rqOf(RQ.id);const a=(RQ.files||[]).find(x=>x.id===id);if(!r||!a||!sfxCanDel(r,a)||RQX.busy||!sfGuard())return;
  const nm=a.note||String(a.storage_path).split('/').pop();if(!confirm(`ลบไฟล์ "${nm}" ออกจากคำขอนี้?`))return;
  RQX.busy='กำลังลบ…';drawRequest();
  try{const {data,error}=await sfDb().from('attachments').delete().eq('id',a.id).eq('request_id',r.id).select('id');if(error)throw error;
    if(!data||!data.length)throw new Error('ไม่มีสิทธิ์ลบไฟล์นี้ — แจ้งเจ้าหน้าที่ความปลอดภัยให้ลบให้');
    try{await sb.storage.from('safety-docs').remove([a.storage_path])}catch(e){}
    await sfEvent(r.id,'files_updated','ลบไฟล์: '+nm);RQ.files=RQ.files.filter(x=>x.id!==a.id);toast('ลบไฟล์แล้ว')}
  catch(err){toast('ลบไม่สำเร็จ: '+((err&&err.message)||err))}
  finally{RQX.busy=false;drawRequest()}
}
/* ---------- events (both bags) ---------- */
document.addEventListener('change',e=>{const t=e.target;const d=t.dataset||{};
  if(d.sfxPick){sfxAdd(d.sfxPick,t.files||[]);t.value='';return}
  const k=d.sfxKind||d.sfxEmp;if(!k)return;const [bag,id]=k.split('|');const B=SFX_BAGS[bag];if(!B)return;const it=B.items().find(x=>x.id===id);if(!it)return;
  if(d.sfxKind)it.kind=t.value;else it.emp=t.value;
});
document.addEventListener('click',e=>{
  const del=e.target.closest('[data-sfx-del]');if(del){const [bag,id]=del.dataset.sfxDel.split('|');const B=SFX_BAGS[bag];if(!B)return;const l=B.items();const i=l.findIndex(x=>x.id===id);if(i>=0){sfxFree([l[i]]);l.splice(i,1)}B.draw();return}
  const cl=e.target.closest('[data-sfx-clear]');if(cl){const B=SFX_BAGS[cl.dataset.sfxClear];if(B){const l=B.items();sfxFree(l);l.length=0;B.draw()}return}
  const op=e.target.closest('[data-sfx-open]');if(op){sfxOpen(op.dataset.sfxOpen);return}
  const dl=e.target.closest('[data-sfx-dl]');if(dl){dl.disabled=true;sfxDownload(dl.dataset.sfxDl).finally(()=>{dl.disabled=false});return}
  const rm=e.target.closest('[data-sfx-rm]');if(rm){sfxRemove(rm.dataset.sfxRm);return}
  const a=e.target.closest('[data-sf="rqx-up"]');if(a){sfxUploadRq();return}
});
/* drag a file onto the zone · paste a picture while the dialog shows one */
document.addEventListener('dragover',e=>{const z=e.target.closest&&e.target.closest('.sfx-drop');if(!z)return;e.preventDefault();z.classList.add('is-over')});
document.addEventListener('dragleave',e=>{const z=e.target.closest&&e.target.closest('.sfx-drop');if(z&&!z.contains(e.relatedTarget))z.classList.remove('is-over')});
document.addEventListener('drop',e=>{const z=e.target.closest&&e.target.closest('.sfx-drop');if(!z)return;e.preventDefault();z.classList.remove('is-over');
  if(e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files.length)sfxAdd(z.dataset.sfxBag,e.dataTransfer.files)});
document.addEventListener('paste',e=>{const dlg=$('#sfDlg');if(!dlg||!dlg.open)return;const z=dlg.querySelector('.sfx-drop');if(!z)return;
  const fs=[...((e.clipboardData&&e.clipboardData.files)||[])];if(!fs.length)return;
  e.preventDefault();const det=z.closest('details');if(det)det.open=true;sfxAdd(z.dataset.sfxBag,fs)});
