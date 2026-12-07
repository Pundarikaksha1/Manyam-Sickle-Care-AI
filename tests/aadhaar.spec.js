import {test,expect} from '@playwright/test';
import {scanDemo,consentToSave} from './scan-helpers';
test.beforeEach(async({page})=>page.addInitScript(()=>sessionStorage.setItem('manyam-demo-session',JSON.stringify({roleId:'asha',expiresAt:Date.now()+3600000}))));
async function demoImage(page,{withoutQR=false}={}) {
  const base64=await page.evaluate(async withoutQR=>{let text=await(await fetch('/registration/demo-card.svg')).text();if(withoutQR)text=text.replace(/<g id="demo-qr"[\s\S]*?<\/g>/,'');const url=URL.createObjectURL(new Blob([text],{type:'image/svg+xml'}));try{const img=new Image();img.src=url;await img.decode();const canvas=document.createElement('canvas');canvas.width=1400;canvas.height=900;canvas.getContext('2d').drawImage(img,0,0);return canvas.toDataURL('image/png').split(',')[1]}finally{URL.revokeObjectURL(url)}},withoutQR);
  return {name:withoutQR?'synthetic-front.png':'synthetic-qr.png',mimeType:'image/png',buffer:Buffer.from(base64,'base64')};
}
test('Aadhaar QR scan fills read-only details, requires review and saves no document or number',async({page})=>{
  await page.goto('/#/registration');
  await expect(page.getByRole('button',{name:'Upload Aadhaar image',exact:true})).toBeDisabled();
  await expect(page.getByLabel('Patient name',{exact:true})).toHaveCount(0);
  await scanDemo(page);
  await expect(page.locator('.aadhaar-details')).toContainText('Araku Valley');
  await expect(page.locator('.aadhaar-details')).toContainText('2002-02-14');
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await expect(page.getByRole('button',{name:'Complete registration',exact:true})).toBeDisabled();
  await consentToSave(page);
  await page.getByRole('button',{name:'Complete registration',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Registration complete',exact:true})).toBeVisible();
  const records=await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('manyam-community-demo',1);r.onsuccess=()=>{const q=r.result.transaction('items').objectStore('items').getAll();q.onsuccess=()=>resolve(q.result.filter(r=>r.bucket==='registrations').map(r=>r.value))}}));
  expect(records).toHaveLength(1);expect(records[0].name).toBe('Anitha Rao');expect(records[0].identitySource).toBe('aadhaar-legacy-qr');expect(records[0].identityVerification).toBe('unverified');
  const serialized=JSON.stringify(records);for(const forbidden of ['000000000000','PrintLetterBarcodeData','data:image','uid=','rawText'])expect(serialized).not.toContain(forbidden);
  await page.locator('.aadhaar-success').getByRole('link',{name:'Emergency Health Card',exact:true}).click();
  await expect(page.getByLabel('Patient',{exact:true})).toContainText('Anitha Rao');
});
test('printed Aadhaar front is read by actual local OCR when there is no QR',async({page})=>{
  test.setTimeout(90000);const external=[];page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:5173/')&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))external.push(r.url())});
  await page.goto('/#/registration');const file=await demoImage(page,{withoutQR:true});
  await page.getByRole('checkbox',{name:'I have the card holder’s consent to read this document on this device.'}).check();
  await page.getByLabel('Aadhaar card image',{exact:true}).setInputFiles(file);
  await expect(page.locator('.aadhaar-details')).toContainText('Anitha Rao',{timeout:60000});
  await expect(page.locator('.aadhaar-details')).toContainText('2002-02-14');
  await expect(page.getByRole('button',{name:'Continue',exact:true})).toBeEnabled();
  expect(external).toEqual([]);
});
test('draft restore keeps scan-only fields and camera denial has an upload fallback',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:()=>Promise.reject(new DOMException('Denied','NotAllowedError'))}));
  await page.goto('/#/registration');await scanDemo(page);
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await expect(page.getByRole('status').last()).toContainText('saved offline');
  await page.reload();await page.getByRole('button',{name:'Restore saved draft',exact:true}).click();
  await expect(page.locator('.aadhaar-details')).toContainText('Anitha Rao');
  await expect(page.getByLabel('Patient name',{exact:true})).toHaveCount(0);
  await page.getByRole('checkbox',{name:'I have the card holder’s consent to read this document on this device.'}).check();
  await page.getByRole('button',{name:'Scan with camera',exact:true}).click();
  await expect(page.getByText('Camera unavailable or permission denied. Upload a card image instead.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Upload Aadhaar image',exact:true})).toBeEnabled();
});
test('camera capture reads the card and releases the camera stream',async({page})=>{
  await page.goto('/#/registration');
  await page.evaluate(async()=>{
    const image=new Image();image.src='/registration/demo-card.svg';await image.decode();
    const canvas=document.createElement('canvas');canvas.width=1400;canvas.height=900;canvas.getContext('2d').drawImage(image,0,0);
    window.aadhaarTestStream=canvas.captureStream(10);window.aadhaarTestCanvas=canvas;
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>window.aadhaarTestStream});
  });
  await page.getByRole('checkbox',{name:'I have the card holder’s consent to read this document on this device.'}).check();
  await page.getByRole('button',{name:'Scan with camera',exact:true}).click();
  await expect(page.locator('.aadhaar-camera video')).toHaveJSProperty('videoWidth',1400);
  await page.getByRole('button',{name:'Capture and read card',exact:true}).click();
  await expect(page.locator('.aadhaar-details')).toContainText('Anitha Rao');
  expect(await page.evaluate(()=>window.aadhaarTestStream.getTracks().every(track=>track.readyState==='ended'))).toBe(true);
  await expect(page.locator('.aadhaar-camera video')).toHaveCount(0);
});
test('invalid birth details, unsafe XML and unsupported secure QR cannot become verified identities',async({page})=>{
  await page.goto('/#/registration');
  const result=await page.evaluate(async()=>{
    const m=await import('/src/community/aadhaar-data.js');
    const errors=[];for(const raw of ['9'.repeat(200),'<Invalid/>','<!DOCTYPE x><PrintLetterBarcodeData/>']){try{m.parseAadhaarQR(raw)}catch(e){errors.push(e.message)}}
    return {invalid:m.birthDetails('31/02/2002'),year:m.birthDetails('2002'),errors,ready:m.profileReady(m.safeProfile({name:'Sample Bad Date',dob:'31/02/2002',gender:'Female'}))};
  });
  expect(result.invalid).toEqual({});expect(result.year.ageEstimated).toBe(true);expect(result.errors).toHaveLength(3);expect(result.ready).toBe(false);
});
