'use strict';
/* BU1 Weekly Plan · PDF files of the filled paper forms (user, 15 Oct 2026: "Export มาเป็น PDF ที่กรอกข้อมูลทั้งหมด";
   chose a direct .pdf download + one file for a whole booking).
   Each form's print page (csPrintHtml / jbPrintHtml) is laid out in a hidden iframe at the A4 text width, cut between rows / blocks
   (never through a row, a signature box or a heading), drawn by html-to-image (the browser renders the Thai text itself)
   and placed on A4 pages by jsPDF. The page footer (form code · number · Page x / y) is written by jsPDF in Latin letters only. */
const PDF_LIB='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const PDF_MM={p:[210,297],l:[297,210]};const PDF_M=10;const PDF_FOOT=4;
/* blocks a page may not cut through (v4.75.2: the print kit of v4.62.0 — head, section title bands, checklist items, signature boxes,
   foot lines — and FLS-F-018's boxes; before, only the older class names were listed, so pages were cut through boxes and items) */
const PDF_ATOMS='tr,h1,h2,p,img,.sg,.box,.ap,.req,.iso-ctl,.pk-hd,.pk-sh,.pk-box,.pk-sig,.pk-ft,.iv,.okc,.df-hd,.df-cu,.df-sg,.hd,.low,.end,.pol,.ft,.ex';
/* a cut before these is better than one after them (a title band stays with what follows) */
const PDF_HEADS=/^H[12]$/;const PDF_HEAD_SEL='.pk-sh,.pk-sec,.sec,.sh,p.tt';
/* boxes kept whole on one page when they fit in most of a page (as break-inside:avoid does in print) */
const PDF_KEEP='.pk-sec:not(.split),.sec';
/* a document's own print layout (v4.75.2, user 2 Dec 2026: "แก้ไขตอนกดพิมพ์ PDF … ทั้งชุด … หน้ากระดาษให้เป็นปกติ"): the @page margin and the print zoom
   (FLS-F-018 prints at html{zoom:.91}), so the PDF is laid out exactly as wide as the printed page — same line breaks, same text size, same pages */
function pdfLayoutOf(html){
  const s=String(html);const m=s.match(/@page\s*\{[^}]*?margin:\s*([\d.]+)mm/);const z=s.match(/@media print\s*\{\s*html\s*\{[^}]*?zoom:\s*([\d.]+)/);
  const mm=m?+m[1]:PDF_M,zoom=z?+z[1]:1;return {m:mm>=3&&mm<=25?mm:PDF_M,zoom:zoom>.3&&zoom<=1.5?zoom:1}
}
let pdfBusy=false;

/* one document → page images [{data, h (mm), w (mm)}] + its margin */
async function pdfPages(lib,fontCSS,doc){
  const [pw,ph]=PDF_MM[doc.orient]||PDF_MM.p;const lay=pdfLayoutOf(doc.html);const M=lay.m;const cw=pw-2*M,ch=ph-2*M-PDF_FOOT;
  let W=Math.round(cw/25.4*96/lay.zoom),H=Math.floor(W*ch/cw);
  const fr=document.createElement('iframe');fr.setAttribute('aria-hidden','true');fr.tabIndex=-1;
  fr.style.cssText=`position:fixed;left:-20000px;top:0;width:${W}px;height:${H}px;border:0;pointer-events:none`;
  document.documentElement.appendChild(fr);/* outside <body>, so the page zoom (--z) does not touch it */
  try{
    const d=fr.contentDocument;
    d.open();d.write(String(doc.html).replace('</head>',`<style>.bar{display:none!important}html,body{margin:0!important;padding:0!important;background:#fff!important;max-width:none!important}.sheet{width:auto!important;min-height:0!important;margin:0!important;padding:0!important;box-shadow:none!important;zoom:1!important}#pdfRoot{box-sizing:border-box;width:${W}px;background:#fff;padding:1px 2px}</style></head>`));d.close();
    /* v4.89.2: 2 px each side (was 0) — a 1 px box border lying on the image's right edge was rounded away (FLS-F-018 boxes lost their right line) */
    await new Promise(r=>{if(d.readyState==='complete')r();else{fr.onload=r;setTimeout(r,5000)}});
    d.body.innerHTML=`<div id="pdfRoot">${d.body.innerHTML}</div>`;
    const root=d.getElementById('pdfRoot');void root.offsetHeight;
    try{await Promise.race([d.fonts.ready,new Promise(r=>setTimeout(r,5000))])}catch(e){}
    await Promise.all([...d.images].map(im=>im.complete?0:new Promise(r=>{im.onload=im.onerror=r;setTimeout(r,4000)})));
    /* a table wider than the page: lay the page out as wide as it, the image is scaled down onto A4 */
    const sw=Math.ceil(root.scrollWidth);if(sw>W+2){root.style.width=sw+'px';fr.style.width=sw+'px';W=sw;H=Math.floor(W*ch/cw);void root.offsetHeight}
    const top=root.getBoundingClientRect().top;
    /* the end of what is drawn (not the box's own height: trailing margins / padding used to make an empty last page) */
    let end=0;root.querySelectorAll('*').forEach(el=>{const r=el.getBoundingClientRect();if(r.height>0&&r.width>0&&r.bottom-top>end)end=r.bottom-top});
    const total=Math.min(Math.ceil(root.scrollHeight),Math.ceil(end)+3)||Math.ceil(root.scrollHeight);
    const box=el=>{const r=el.getBoundingClientRect();return {t:r.top-top,b:r.bottom-top}};
    const atoms=[...root.querySelectorAll(PDF_ATOMS)].map(el=>Object.assign(box(el),{h2:PDF_HEADS.test(el.tagName)||el.matches(PDF_HEAD_SEL)}))
      .concat([...root.querySelectorAll(PDF_KEEP)].map(box).filter(a=>a.b-a.t<=H*.85));
    const heads=[...root.querySelectorAll(PDF_HEAD_SEL)].map(box);
    /* a cut is fine where no block is crossed; before a heading / section is better than right after it */
    const cand=new Set([total]);atoms.forEach(a=>cand.add(Math.ceil(a.b)+1));heads.forEach(a=>cand.add(Math.floor(a.t)-1));
    const cuts=[...cand].filter(y=>y>0&&y<=total&&!atoms.some(a=>a.t<y-.5&&a.b>y+.5)).sort((a,b)=>a-b);
    /* only a little over one page (FLS-F-018 and the one-page forms): shrink it onto one page instead */
    const one=total>H&&total<=H*(doc.fit1||1.15);
    const spans=[];if(one)spans.push([0,total]);else for(let y=0;y<total-6;){let n=cuts.filter(c=>c>y+H*.35&&c<=y+H).pop();if(n==null)n=Math.min(total,y+H);
      /* a heading left alone at the foot of a page goes to the next one */
      const lone=atoms.find(a=>a.h2&&a.t>=y&&a.b<=n&&a.b>n-40);if(lone&&n<total&&lone.t-1>y+H*.35)n=Math.floor(lone.t)-1;
      spans.push([y,n]);y=n}
    const pr=Math.max(1,Math.min(2,15000/Math.max(1,total)));
    const canvas=await lib.toCanvas(root,{pixelRatio:pr,width:W,height:total,backgroundColor:'#ffffff',...(fontCSS?{fontEmbedCSS:fontCSS}:{skipFonts:true})});
    return spans.map(([a,b])=>{const c=document.createElement('canvas');c.width=Math.round(W*pr);c.height=Math.max(1,Math.round((b-a)*pr));
      const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(canvas,0,Math.round(a*pr),c.width,c.height,0,0,c.width,c.height);
      const h=(b-a)*cw/W;return {data:c.toDataURL('image/jpeg',.9),h:Math.min(h,ch),w:h>ch?cw*ch/h:cw,m:M}});
  }finally{fr.remove()}
}
/* docs = [{html, orient 'p'|'l', foot}] → one .pdf; each document starts on a new page */
async function pdfExport(docs,fname,btn){
  if(pdfBusy||!docs.length)return;pdfBusy=true;
  const btns=[...document.querySelectorAll('#csPdf,#jbPdf,#jbPdfAll')];const old=btn?btn.textContent:'';
  btns.forEach(b=>b.disabled=true);if(btn)btn.textContent='กำลังสร้าง PDF…';
  try{
    const [lib,jsp,fontCSS]=await Promise.all([loadLib(H2I_LIB,'htmlToImage'),loadLib(PDF_LIB,'jspdf'),shotFontCSS()]);
    const or=o=>o==='l'?'landscape':'portrait';
    const pdf=new jsp.jsPDF({unit:'mm',format:'a4',orientation:or(docs[0].orient),compress:true});let first=true;
    for(const [di,doc] of docs.entries()){
      if(btn&&docs.length>1)btn.textContent=`กำลังสร้าง PDF ${di+1}/${docs.length}…`;
      const pages=await pdfPages(lib,fontCSS,doc);const [pw,ph]=PDF_MM[doc.orient]||PDF_MM.p;
      const foot=String(doc.foot||'').replace(/[^\x20-\x7e]+/g,' ').replace(/\s+/g,' ').trim();
      pages.forEach((p,i)=>{if(!first)pdf.addPage('a4',or(doc.orient));first=false;
        const M=p.m||PDF_M;pdf.addImage(p.data,'JPEG',M+(pw-2*M-p.w)/2,M,p.w,p.h,undefined,'FAST');
        pdf.setFontSize(7.5);pdf.setTextColor(98,115,143);
        if(foot)pdf.text(foot,M,ph-M+1.5);pdf.text(`Page ${i+1} / ${pages.length}`,pw-M,ph-M+1.5,{align:'right'})});
    }
    await saveFile(fname,pdf.output('blob'),'ดาวน์โหลดไฟล์ PDF แล้ว');
  }catch(e){toast('สร้าง PDF ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่ หรือกด "พิมพ์" แล้วเลือกบันทึกเป็น PDF')}
  finally{pdfBusy=false;btns.forEach(b=>b.disabled=false);if(btn)btn.textContent=old}
}
