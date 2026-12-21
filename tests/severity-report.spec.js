import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { signInAs } from './session-helper';

const generateButton = page => page.getByRole('button', { name: 'Generate diagnosis review draft' });
const liveReport = page => page.locator('.blood-report-result>.blood-document');
const parameter = (page, key) => liveReport(page).locator(`tr[data-parameter="${key}"]`);

const overflowingCells = page => liveReport(page).locator('.severity-section :is(th,td)').evaluateAll(cells => cells.filter(cell => cell.scrollWidth > cell.clientWidth + 1).map(cell => cell.innerText));

test.beforeEach(async ({ page }) => {
  await page.route('**/api/gemini/status', route => route.fulfill({ json: { configured: false } }));
  await signInAs(page);
  await page.goto('/#/blood-report');
});

async function upload(page, text) {
  await page.getByRole('checkbox', { name: 'I have consent to read this synthetic blood report on this device.' }).check();
  await page.getByLabel('Blood report file', { exact: true }).setInputFiles({ name: 'report.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
}
async function generate(page) {
  await page.getByRole('checkbox', { name: 'I checked every extracted result, unit and range against the original report.' }).check();
  await page.getByRole('checkbox', { name: 'I checked that this report belongs to the selected synthetic patient.' }).check();
  await generateButton(page).click();
}

test('all five parameters show a coloured severity and stage on screen, in the PDF and in the text report', async ({ page }) => {
  await upload(page, 'Hemoglobin 11.5 g/dL 12.0 - 15.5\nHbA 10 % 95 - 98\nHbS 82 % 0 - 0\nReticulocyte count 8.5 % 0.5 - 2.5\nTotal bilirubin 1.0 mg/dL 0.3 - 1.2');
  await page.getByLabel('Pain crises in the last 12 months', { exact: true }).fill('2');
  await page.getByRole('checkbox', { name: 'Leg ulcers' }).check();
  await generate(page);
  const colours = new Set();
  for (const [key, level, stage] of [['hb', 'Mild', 'Stage 1'], ['hbs', 'Severe', 'Stage 3'], ['retic', 'Moderate', 'Stage 2'], ['bilirubin', 'Normal', 'Stage 0'], ['history', 'Moderate', 'Stage 2']]) {
    await expect(parameter(page, key)).toContainText(level);
    await expect(parameter(page, key)).toContainText(stage);
    colours.add(await parameter(page, key).locator('.severity-chip').evaluate(node => getComputedStyle(node).color));
  }
  expect(colours.size).toBe(4);
  const overall = liveReport(page).locator('.severity-overall');
  await expect(overall).toContainText('Severe');
  await expect(overall).toContainText('Stage 3');
  await expect(overall).toContainText('5/5');
  expect(await overflowingCells(page)).toEqual([]);
  await liveReport(page).screenshot({ path: 'artifacts/severity-report.png' });

  const pdf = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF', exact: true }).click();
  await (await pdf).saveAs('artifacts/SAMPLE-severity-report.pdf');
  const text = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download text report' }).click();
  const content = fs.readFileSync(await (await text).path(), 'utf8');
  expect(content).toContain('Overall severity level: Severe');
  expect(content).toContain('Reticulocyte count: 8.5 %; Severity level: Moderate; Current stage: Stage 2');
  expect(content).toContain('Pain crises in the last 12 months: 2 · Leg ulcers');
});

test('missing results are reported as missing, can be added by hand, and never count as normal', async ({ page }) => {
  await upload(page, 'Hemoglobin 13.0 g/dL 12.0 - 15.5');
  await generate(page);
  await expect(liveReport(page).locator('.severity-overall')).toContainText('Not determined');
  await expect(liveReport(page).locator('.severity-overall')).toContainText('1/5');
  await expect(parameter(page, 'bilirubin')).toContainText('Not assessed');

  await page.getByRole('button', { name: 'Total bilirubin', exact: true }).click();
  await expect(liveReport(page)).toHaveCount(0);
  await expect(generateButton(page)).toBeDisabled();
  await page.getByLabel('Result value Total bilirubin', { exact: true }).fill('4');
  await generate(page);
  await expect(parameter(page, 'bilirubin')).toContainText('Severe');
  await expect(liveReport(page).locator('.severity-overall')).toContainText('Severe');

  await page.getByLabel('Pain crises in the last 12 months', { exact: true }).fill('1.5');
  await expect(page.getByRole('alert')).toHaveText('Enter pain crises as a whole number from 0 to 365.');
});

test('Telugu severity section is translated and fits a phone', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('manyam-language', 'te'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.locator('.blood-builder .checkbox input').first().check();
  await page.locator('.blood-file').setInputFiles({ name: 'report.txt', mimeType: 'text/plain', buffer: Buffer.from('Hemoglobin 7.5 g/dL 12.0 - 15.5') });
  await page.getByRole('checkbox', { name: /చదివిన ప్రతి ఫలితం/ }).check();
  await page.getByRole('checkbox', { name: /ఈ నివేదిక ఎంచుకున్న/ }).check();
  await page.locator('.blood-builder .btn:has(.lucide-clipboard-check)').click();
  await expect(parameter(page, 'hb')).toContainText('తీవ్రం');
  await expect(parameter(page, 'hb')).toContainText('దశ 3');
  const section = await liveReport(page).locator('.severity-section').innerText();
  expect(section).not.toMatch(/Severity|Stage|Missing|assessed|Pain|Add the/);
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390);
  expect(await overflowingCells(page)).toEqual([]);
  await liveReport(page).locator('.severity-section').screenshot({ path: 'artifacts/severity-te-mobile.png' });
});
