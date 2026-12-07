export async function createLocalOCR(onProgress) {
  const {createWorker}=await import('tesseract.js');
  return createWorker('eng',1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr',langPath:'/ocr',workerBlobURL:false,cacheMethod:'none',logger:m=>{if(m.status==='recognizing text')onProgress(Math.round(m.progress*100))}});
}
export async function scanQRImage(file,elementId) {
  const {Html5Qrcode}=await import('html5-qrcode');
  const reader=new Html5Qrcode(elementId);
  try{return await reader.scanFile(file,false)}finally{try{reader.clear()}catch{}}
}
