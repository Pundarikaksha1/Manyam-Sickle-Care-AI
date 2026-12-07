// OpenCV runs in a short-lived worker. Only pixel buffers cross the boundary.
export async function preprocessImage(image,{isActive=()=>true,onProgress=()=>{}}={}){
  let bitmap,worker,output;
  try{
    onProgress('Enhancing image with OpenCV…');
    bitmap=await createImageBitmap(image instanceof HTMLCanvasElement?await new Promise(resolve=>image.toBlob(resolve,'image/png')):image);
    if(!isActive())throw Error('Image processing cancelled.');
    const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height),Math.sqrt(3200000/(bitmap.width*bitmap.height)));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const context=canvas.getContext('2d',{willReadFrequently:true});context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();bitmap=null;
    const pixels=context.getImageData(0,0,canvas.width,canvas.height);canvas.width=0;canvas.height=0;
    worker=new Worker(new URL('./opencv.worker.js',import.meta.url));
    const enhanced=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{clearInterval(poll);reject(Error('OpenCV processing timed out.'))},45000);const poll=setInterval(()=>{if(!isActive()){clearTimeout(timer);clearInterval(poll);reject(Error('Image processing cancelled.'))}},100);const finish=callback=>value=>{clearTimeout(timer);clearInterval(poll);callback(value)};worker.onmessage=finish(event=>event.data.error?reject(Error('OpenCV could not process the image.')):resolve(event.data));worker.onerror=finish(()=>reject(Error('OpenCV could not load.')));worker.postMessage({width:pixels.width,height:pixels.height,buffer:pixels.data.buffer},[pixels.data.buffer])});
    if(!isActive())throw Error('Image processing cancelled.');
    output=document.createElement('canvas');output.width=enhanced.width;output.height=enhanced.height;output.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(enhanced.buffer),enhanced.width,enhanced.height),0,0);
    return {image:output,processing:{engine:'OpenCV.js 4.13.0',textRegions:enhanced.textRegions,width:enhanced.width,height:enhanced.height},cleanup:()=>{output.width=0;output.height=0}};
  }catch(error){if(!isActive())throw error;return {image,processing:{engine:'Original image OCR',fallback:true},cleanup:()=>{}}}
  finally{bitmap?.close();worker?.terminate()}
}
