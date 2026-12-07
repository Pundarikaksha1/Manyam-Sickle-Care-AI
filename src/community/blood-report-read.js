import {parseBloodText} from './blood-report-data';
import {createLocalOCR} from './aadhaar-ocr';
import {preprocessImage} from './opencv-image';
export async function readBloodDocument(file,{onProgress=()=>{},isActive=()=>true,onWorker=()=>{},onPDF=()=>{}}={}){
  let worker,pdf,loading;const processing=[];
  async function ocr(image){if(!isActive())throw Error('Reading cancelled.');const enhanced=await preprocessImage(image,{isActive,onProgress:label=>onProgress(label,0)});processing.push(enhanced.processing);try{if(!worker){worker=await createLocalOCR(percent=>onProgress('Reading report text locally…',percent));onWorker(worker);if(!isActive()){await worker.terminate();throw Error('Reading cancelled.')}}const result=await worker.recognize(enhanced.image);if(!parseBloodText(result.data.text).length&&!enhanced.processing.fallback){const original=await worker.recognize(image);return original.data.text}return result.data.text}finally{enhanced.cleanup()}}
  try{
    if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){
      const lib=await import('pdfjs-dist');lib.GlobalWorkerOptions.workerSrc='/pdf/pdf.worker.min.mjs';
      loading=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false,useSystemFonts:true});onPDF(loading);
      pdf=await loading.promise;if(pdf.numPages>5)throw Error('Use a report with at most five pages.');const parts=[];
      for(let i=1;i<=pdf.numPages;i++){
        if(!isActive())throw Error('Reading cancelled.');onProgress('Reading PDF pages…',Math.round((i-1)/pdf.numPages*100));const page=await pdf.getPage(i);const content=await page.getTextContent();const lines=[];
        for(const item of content.items){if(!item.str)continue;const y=item.transform[5];let line=lines.find(l=>Math.abs(l.y-y)<3);if(!line){line={y,items:[]};lines.push(line)}line.items.push({x:item.transform[4],text:item.str})}
        let text=lines.sort((a,b)=>b.y-a.y).map(line=>line.items.sort((a,b)=>a.x-b.x).map(item=>item.text).join(' ')).join('\n');
        if(!parseBloodText(text).length){const first=page.getViewport({scale:1});const scale=Math.min(2,1800/first.width,2400/first.height);const viewport=page.getViewport({scale});const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);try{await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;text=await ocr(canvas)}finally{canvas.width=0;canvas.height=0}}
        parts.push(text);page.cleanup();
      }
      return {rows:parseBloodText(parts.join('\n')),pages:pdf.numPages,processing};
    }
    if(file.type==='text/plain')return {rows:parseBloodText(await file.text()),pages:1,processing};
    return {rows:parseBloodText(await ocr(file)),pages:1,processing};
  }finally{if(worker)await worker.terminate().catch(()=>{});if(loading)await loading.destroy().catch(()=>{})}
}
