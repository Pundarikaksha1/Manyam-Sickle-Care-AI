/* global importScripts */
// Pinned official OpenCV build, bundled locally with its Apache license.
let ready;
function loadCV(){if(!ready)ready=new Promise((resolve,reject)=>{try{importScripts('/opencv/opencv.js');const cv=self.cv;if(cv?.Mat)resolve({cv});else if(typeof cv?.then==='function')cv.then(()=>resolve({cv}));else if(cv)cv.onRuntimeInitialized=()=>resolve({cv});else reject(Error('OpenCV unavailable'))}catch(error){reject(error)}});return ready}
self.onmessage=async event=>{
  const mats=[];let contours;
  try{
    const {cv}=await loadCV();const {width,height,buffer}=event.data;
    const source=cv.matFromImageData(new ImageData(new Uint8ClampedArray(buffer),width,height));mats.push(source);
    const gray=new cv.Mat(),smooth=new cv.Mat(),binary=new cv.Mat(),inverse=new cv.Mat(),hierarchy=new cv.Mat(),rgba=new cv.Mat();mats.push(gray,smooth,binary,inverse,hierarchy,rgba);
    cv.cvtColor(source,gray,cv.COLOR_RGBA2GRAY);cv.GaussianBlur(gray,smooth,new cv.Size(3,3),0,0,cv.BORDER_DEFAULT);
    if(width>=31&&height>=31)cv.adaptiveThreshold(smooth,binary,255,cv.ADAPTIVE_THRESH_GAUSSIAN_C,cv.THRESH_BINARY,31,15);else cv.threshold(smooth,binary,0,255,cv.THRESH_BINARY+cv.THRESH_OTSU);
    cv.bitwise_not(binary,inverse);contours=new cv.MatVector();cv.findContours(inverse,contours,hierarchy,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE);
    let textRegions=0;for(let i=0;i<contours.size();i++){const contour=contours.get(i);try{const rect=cv.boundingRect(contour);if(rect.width>=2&&rect.height>=4&&rect.width*rect.height<width*height*.1)textRegions++}finally{contour.delete()}}
    cv.cvtColor(binary,rgba,cv.COLOR_GRAY2RGBA);const result=new Uint8ClampedArray(rgba.data);self.postMessage({width,height,textRegions,buffer:result.buffer},[result.buffer]);
  }catch{self.postMessage({error:true})}finally{contours?.delete();for(const mat of mats)mat.delete()}
};
