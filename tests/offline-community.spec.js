import {test,expect} from '@playwright/test';

test.use({baseURL:'http://127.0.0.1:4173'});
test('production shell opens unvisited modules offline, plays local audio and preserves drafts',async({page,context})=>{
  test.setTimeout(60000);
  await page.goto('/');
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}))});
  await context.setOffline(true);
  await page.goto('/#/login/asha');await expect(page.locator('.worker-login-card')).toBeVisible();expect(await page.locator('.worker-scene-photo').evaluate(async image=>{await image.decode();return image.naturalWidth>0})).toBe(true);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const route of ['lifemap','health-card','accessibility']){
    await page.goto('/#/'+route);
    await expect(page.locator('.community-page')).toBeVisible();
  }
  const audioDurations=await page.evaluate(async()=>{
    const cache=await caches.open('manyam-community-v7');
    const urls=(await cache.keys()).map(r=>r.url).filter(url=>url.endsWith('.mp3'));
    return Promise.all(urls.map(url=>new Promise((resolve,reject)=>{const audio=new Audio(url);audio.onloadedmetadata=()=>resolve(audio.duration);audio.onerror=()=>reject(Error('Bundled audio failed: '+url));audio.load()})));
  });
  expect(audioDurations).toHaveLength(26);expect(audioDurations.every(d=>d>1)).toBe(true);
  await page.goto('/#/pain-map');
  await page.locator('.interactive-body-map').getByRole('button',{name:'Head',exact:true}).click();
  await page.getByLabel('Pain duration',{exact:true}).fill('2');
  await page.getByLabel('Pain description',{exact:true}).fill('Sample offline draft');
  await page.getByLabel('I confirm this symptom record is synthetic.').check();
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await expect(page.getByText('Pain draft saved offline.')).toBeVisible();
  await page.reload();
  await page.getByRole('button',{name:'Edit',exact:true}).click();
  await expect(page.getByLabel('Pain description',{exact:true})).toHaveValue('Sample offline draft');
  await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeDisabled();
  await context.setOffline(false);
  await page.getByRole('button',{name:'Retry sync',exact:true}).click();
  await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('blood-report PDF extraction and review generation work offline',async({page,context})=>{
  test.setTimeout(90000);await page.addInitScript(()=>sessionStorage.setItem('manyam-demo-session',JSON.stringify({roleId:'doctor',expiresAt:Date.now()+3600000})));
  await page.goto('/');await page.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}))});await context.setOffline(true);
  await page.goto('/#/blood-report');await page.getByRole('checkbox',{name:'I have consent to read this synthetic blood report on this device.'}).check();await page.getByRole('button',{name:'Use sample blood report',exact:true}).click();await expect(page.locator('.blood-value-row')).toHaveCount(10,{timeout:20000});await page.getByRole('checkbox',{name:'I checked every extracted result, unit and range against the original report.'}).check();await page.getByRole('checkbox',{name:'I checked that this report belongs to the selected synthetic patient.'}).check();await page.getByRole('button',{name:'Generate diagnosis review draft'}).click();await expect(page.locator('.blood-report-result')).toContainText('DRAFT — NOT A CONFIRMED DIAGNOSIS');
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=1100;c.height=350;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,1100,350);x.fillStyle='black';x.font='40px Arial';x.fillText('Hemoglobin 9.4 g/dL 12.0 - 15.5',30,120);return c.toDataURL('image/png').split(',')[1]});await page.getByLabel('Blood report file',{exact:true}).setInputFiles({name:'offline-cv-report.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});await expect(page.getByLabel('Result value Hemoglobin',{exact:true})).toHaveValue('9.4',{timeout:60000});await expect(page.locator('.blood-engine')).toContainText('OpenCV enhanced the report image before OCR.');
});

test('Aadhaar image OCR and scanned drafts work without a network after shell installation',async({page,context})=>{
  test.setTimeout(90000);
  await page.addInitScript(()=>sessionStorage.setItem('manyam-demo-session',JSON.stringify({roleId:'asha',expiresAt:Date.now()+3600000})));
  await page.goto('/');
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}))});
  await context.setOffline(true);
  await page.goto('/#/registration');
  const data=await page.evaluate(async()=>{
    const svg=(await(await fetch('/registration/demo-card.svg')).text()).replace(/<g id="demo-qr"[\s\S]*?<\/g>/,'');
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
    try{const image=new Image();image.src=url;await image.decode();const canvas=document.createElement('canvas');canvas.width=1400;canvas.height=900;canvas.getContext('2d').drawImage(image,0,0);return canvas.toDataURL('image/png').split(',')[1]}finally{URL.revokeObjectURL(url)}
  });
  await page.getByRole('checkbox',{name:'I have the card holder’s consent to read this document on this device.'}).check();
  await page.getByLabel('Aadhaar card image',{exact:true}).setInputFiles({name:'synthetic-offline-front.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
  await expect(page.locator('.aadhaar-details')).toContainText('Anitha Rao',{timeout:60000});
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await expect(page.getByRole('status').last()).toContainText('saved offline');
  await page.reload();await page.getByRole('button',{name:'Restore saved draft',exact:true}).click();
  await expect(page.locator('.aadhaar-details')).toContainText('Anitha Rao');
  await expect(page.getByLabel('Patient name',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:/^Manual entry/}).click();await page.getByLabel('Patient name',{exact:true}).fill('Sample Offline Patient');await page.getByLabel('Birth details',{exact:true}).selectOption('age');await page.getByLabel('Age in years',{exact:true}).fill('30');await page.getByLabel('Gender',{exact:true}).selectOption('Female');await page.getByLabel('Village',{exact:true}).fill('Araku');await page.getByRole('button',{name:'Save draft',exact:true}).click();await expect(page.getByRole('status').last()).toContainText('saved offline');await page.reload();await page.getByRole('button',{name:'Restore saved draft',exact:true}).click();await expect(page.getByLabel('Patient name',{exact:true})).toHaveValue('Sample Offline Patient');await expect(page.getByLabel('Age in years',{exact:true})).toHaveValue('30');
});
