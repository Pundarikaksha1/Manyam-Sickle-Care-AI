import {test,expect} from '@playwright/test';
import fs from 'node:fs';
import {jsPDF} from 'jspdf';
import {scanDemo} from './scan-helpers';
test.beforeEach(async({page})=>page.route('**/api/gemini/status',route=>route.fulfill({json:{configured:false}})));
const seed=async(page,roleId='doctor')=>page.addInitScript(roleId=>sessionStorage.setItem('manyam-demo-session',JSON.stringify({roleId,expiresAt:Date.now()+3600000})),roleId);
async function sample(page){await page.getByRole('checkbox',{name:'I have consent to read this synthetic blood report on this device.'}).check();await page.getByRole('button',{name:'Use sample blood report',exact:true}).click();await expect(page.locator('.blood-value-row')).toHaveCount(10,{timeout:20000})}
async function confirm(page){await page.getByRole('checkbox',{name:'I checked every extracted result, unit and range against the original report.'}).check();await page.getByRole('checkbox',{name:'I checked that this report belongs to the selected synthetic patient.'}).check()}
test('PDF values produce a reviewed clinical draft, editable corrections and PDF/text downloads',async({page})=>{
  await seed(page);await page.goto('/#/blood-report');await expect(page.getByRole('button',{name:'Upload blood report',exact:true})).toBeDisabled();await sample(page);
  await expect(page.getByLabel('Result value Hemoglobin',{exact:true})).toHaveValue('9.4');await expect(page.getByLabel('Result value HbS',{exact:true})).toHaveValue('38');
  await expect(page.getByRole('button',{name:'Generate diagnosis review draft'})).toBeDisabled();await confirm(page);await page.getByRole('button',{name:'Generate diagnosis review draft'}).click();
  await expect(page.locator('.blood-report-result')).toContainText('DRAFT — NOT A CONFIRMED DIAGNOSIS');await expect(page.locator('.blood-report-result')).toContainText('This may be consistent with anemia');await expect(page.locator('.blood-report-result')).toContainText('non-zero HbS fraction');
  const pdf=page.waitForEvent('download');await page.getByRole('button',{name:'Download PDF',exact:true}).click();const downloaded=await pdf;await downloaded.saveAs('artifacts/SAMPLE-clinical-review.pdf');expect(downloaded.suggestedFilename()).toContain('SAMPLE-clinical-review.pdf');
  const text=page.waitForEvent('download');await page.getByRole('button',{name:'Download text report'}).click();const textDownload=await text;const content=fs.readFileSync(await textDownload.path(),'utf8');expect(content).toContain('9.4 g/dL');expect(content).toContain('NOT A CONFIRMED DIAGNOSIS');
  await page.getByLabel('Result value Hemoglobin',{exact:true}).fill('13.2');await expect(page.locator('.blood-report-result')).toHaveCount(0);await expect(page.getByRole('button',{name:'Generate diagnosis review draft'})).toBeDisabled();await confirm(page);await page.getByRole('button',{name:'Generate diagnosis review draft'}).click();await expect(page.locator('.blood-report-result')).not.toContainText('may be consistent with anemia');
});
test('image OCR reads actual report pixels and unsupported images do not fabricate values',async({page})=>{
  test.setTimeout(90000);await seed(page);await page.goto('/#/blood-report');
  const image=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=1500;canvas.height=700;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1500,700);ctx.fillStyle='#111';ctx.font='36px Arial';['SYNTHETIC BLOOD REPORT','Hemoglobin 8.6 g/dL 12.0 - 15.5','MCV 70 fL 80 - 100','Platelets 230 10^3/uL 150 - 450'].forEach((line,i)=>ctx.fillText(line,60,100+i*100));return canvas.toDataURL('image/png').split(',')[1]});
  await page.getByRole('checkbox',{name:'I have consent to read this synthetic blood report on this device.'}).check();await page.getByLabel('Blood report file',{exact:true}).setInputFiles({name:'synthetic-report.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});await expect(page.getByLabel('Result value Hemoglobin',{exact:true})).toHaveValue('8.6',{timeout:60000});
  await page.getByLabel('Blood report file',{exact:true}).setInputFiles({name:'unrelated.txt',mimeType:'text/plain',buffer:Buffer.from('This is not a blood report.')});await expect(page.getByText('No supported blood-test values were found. Upload a clearer CBC or haemoglobin report.')).toBeVisible();await expect(page.locator('.blood-value-row')).toHaveCount(0);await expect(page.locator('.blood-report-result')).toHaveCount(0);
});
test('missing ranges stay unclassified and invalid or duplicate values require correction',async({page})=>{
  await seed(page,'phc');await page.goto('/#/blood-report');await expect(page.getByLabel('Synthetic patient',{exact:true})).toBeVisible();
  await page.getByRole('checkbox',{name:'I have consent to read this synthetic blood report on this device.'}).check();await page.getByLabel('Blood report file',{exact:true}).setInputFiles({name:'range-missing.txt',mimeType:'text/plain',buffer:Buffer.from('Hemoglobin 10.0 g/dL\nHbS 160 % 0 - 0')});
  await expect(page.locator('.blood-value-row').first()).toContainText('Range unavailable');await expect(page.getByRole('alert')).toHaveText('Percentage values must be between 0 and 100.');await expect(page.getByRole('button',{name:'Generate diagnosis review draft'})).toBeDisabled();
  await page.getByLabel('Result value HbS',{exact:true}).fill('0');await confirm(page);await page.getByRole('button',{name:'Generate diagnosis review draft'}).click();await expect(page.locator('.blood-report-result')).not.toContainText('may be consistent with anemia');
});
test('registration can use the blood-report draft in medical-history notes',async({page})=>{
  await seed(page,'asha');await page.goto('/#/registration');await scanDemo(page);await page.getByRole('button',{name:'Continue',exact:true}).click();await page.locator('.blood-history-inline>summary').click();await sample(page);await confirm(page);await page.getByRole('button',{name:'Generate diagnosis review draft'}).click();await page.getByRole('button',{name:'Use findings in medical history'}).click();await expect(page.getByLabel('Previous laboratory results',{exact:true})).toHaveValue(/Draft blood-report review.*Hemoglobin 9.4/);
});
test('Telugu mobile blood review is translated and fits the viewport',async({page})=>{
  await seed(page);await page.addInitScript(()=>localStorage.setItem('manyam-language','te'));await page.setViewportSize({width:390,height:844});await page.goto('/#/blood-report');await page.getByRole('checkbox',{name:'ఈ కల్పిత రక్త నివేదికను ఈ పరికరంలో చదవడానికి సమ్మతి తీసుకున్నాను.'}).check();await page.getByRole('button',{name:'నమూనా రక్త నివేదికను ఉపయోగించండి'}).click();await expect(page.locator('.blood-value-row')).toHaveCount(10);await expect(page.getByLabel('ఫలిత విలువ హీమోగ్లోబిన్',{exact:true})).toHaveValue('9.4');await expect(page.locator('body')).toHaveJSProperty('scrollWidth',390);await page.screenshot({path:'artifacts/blood-report-te-mobile.png',fullPage:true});
});
test('scanned image PDFs use actual local OCR',async({page})=>{
  test.setTimeout(90000);await seed(page);await page.goto('/#/blood-report');
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=1500;c.height=600;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,1500,600);x.fillStyle='black';x.font='40px Arial';['SYNTHETIC LAB REPORT','Hemoglobin 8.6 g/dL 12.0 - 15.5','Platelets 230 10^3/uL 150 - 450'].forEach((line,i)=>x.fillText(line,50,100+i*120));return c.toDataURL('image/png')});
  const pdf=new jsPDF();pdf.addImage(png,'PNG',10,15,190,76);const buffer=Buffer.from(pdf.output('arraybuffer'));
  await page.getByRole('checkbox',{name:'I have consent to read this synthetic blood report on this device.'}).check();await page.getByLabel('Blood report file',{exact:true}).setInputFiles({name:'scanned-lab.pdf',mimeType:'application/pdf',buffer});await expect(page.getByLabel('Result value Hemoglobin',{exact:true})).toHaveValue('8.6',{timeout:60000});
});
test('parser refuses ambiguous numbers, missing units and duplicate tests',async({page})=>{
  await seed(page);await page.goto('/#/blood-report');
  const result=await page.evaluate(async()=>{const m=await import('/src/community/blood-report-data.js');const parse=m.parseBloodText;return {comma:parse('Hemoglobin 9,4 g/dL 12 - 16'),unknown:parse('This is not a laboratory report'),duplicate:m.validateBloodRows(parse('Hemoglobin 9 g/dL 12 - 16\nHemoglobin 8 g/dL 12 - 16')),unit:m.validateBloodRows(parse('Hemoglobin 9 12 - 16')),negative:m.validateBloodRows(parse('Hemoglobin -9 g/dL 12 - 16')),variants:parse('HbA2 3 % 2 - 3.5\nHbA 58 % 95 - 98\nHbS 38 % 0 - 0').map(r=>r.key)}});
  expect(result.comma).toEqual([]);expect(result.unknown).toEqual([]);expect(result.duplicate).toContain('Duplicate');expect(result.unit).toContain('unit');expect(result.negative).toContain('result');expect(result.variants).toEqual(['hba2','hba','hbs']);
});
