import { test, expect } from '@playwright/test';

test('lab login opens an independent five-section dashboard', async ({ page }) => {
  await page.goto('/#/login/lab');
  await page.getByRole('button', { name: 'Fill login details' }).click();
  await page.getByRole('button', { name: 'Sign in as laboratory technician' }).click();
  await expect(page.getByRole('heading', { name: 'Laboratory dashboard' })).toBeVisible();
  await expect(page.locator('.sidebar nav a')).toHaveCount(5);
  await expect(page.locator('.lab-stat')).toHaveCount(4);
  await expect(page.locator('.lab-stat').nth(0)).toContainText('4');
  await expect(page.locator('.lab-stat').nth(1)).toContainText('2');
  await expect(page.locator('.lab-stat').nth(2)).toContainText('2');
  await expect(page.locator('.lab-stat').nth(3)).toContainText('1');
  await expect(page.locator('.lab-table tbody tr')).toHaveCount(4);
});

test('lab sample to report flow stays local and separates AI screening from lab results', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('manyam-demo-session', JSON.stringify({ roleId: 'lab', expiresAt: Date.now() + 900000 })));
  await page.goto('/#/samples');
  await expect(page.getByRole('heading', { name: 'Blood samples', exact: true })).toBeVisible();
  await expect(page.locator('.lab-card').first().locator('tbody tr')).toHaveCount(2);
  await page.getByLabel('Patient ID').selectOption('MS-2045');
  await page.getByLabel('Sample ID').fill('LAB-3000');
  await page.getByLabel('Sample status').selectOption('Awaiting collection');
  await page.getByRole('button', { name: 'Register sample' }).click();
  await expect(page.locator('.lab-card').last()).toContainText('LAB-3000');
  await page.getByRole('button', { name: 'Mark received' }).click();

  await page.goto('/#/analysis?sample=LAB-3000');
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    return canvas.toDataURL('image/png');
  });
  await page.getByLabel('Upload blood smear image').setInputFiles({ name: 'synthetic-smear.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') });
  await expect(page.getByText('Meets preview resolution guide')).toBeVisible();
  await page.getByRole('button', { name: 'Run AI Screening' }).click();
  await expect(page.getByText('The uploaded image was not analyzed.', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'AI screening findings' })).toBeVisible();

  await page.goto('/#/lab-results?sample=LAB-3000');
  await expect(page.getByText('CBC alone does not confirm sickle cell status.', { exact: false })).toBeVisible();
  const today = await page.evaluate(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
  await page.getByLabel('Test date').fill(today);
  await page.getByLabel('Reported result or values').fill('Synthetic test value for demonstration');
  await page.getByLabel('Laboratory observations').fill('Sample slide reviewed for demonstration.');
  await page.getByRole('button', { name: 'Save laboratory result' }).click();
  await expect(page.getByRole('status')).toContainText('separate from AI screening');

  await page.goto('/#/reports');
  const report = page.locator('.lab-report').filter({ hasText: 'LAB-3000' });
  await expect(report).toContainText('Ready to submit');
  await report.getByRole('button', { name: 'Submit Report to Doctor' }).click();
  await expect(report).toContainText('Submitted (demo)');
  await expect(page.getByRole('status')).toContainText('No doctor was contacted');
});

test('mobile Telugu lab view works and lab-only routes deny the doctor role', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => sessionStorage.setItem('manyam-demo-session', JSON.stringify({ roleId: 'lab', expiresAt: Date.now() + 900000 })));
  await page.goto('/#/dashboard');
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390);
  await page.locator('.topbar select').selectOption('te');
  await expect(page.getByRole('heading', { name: 'ప్రయోగశాల డ్యాష్‌బోర్డ్' })).toBeVisible();
  await page.locator('.mobile-menu').click();
  await expect(page.locator('.sidebar nav a')).toHaveCount(5);

  const doctorPage = await page.context().newPage();
  await doctorPage.addInitScript(() => sessionStorage.setItem('manyam-demo-session', JSON.stringify({ roleId: 'doctor', expiresAt: Date.now() + 900000 })));
  await doctorPage.goto('/#/samples');
  await expect(doctorPage.locator('.access-denied')).toBeVisible();
  await expect(doctorPage.locator('.lab-page')).toHaveCount(0);
  await doctorPage.goto('/#/lab-results');
  await expect(doctorPage.locator('.access-denied')).toBeVisible();
});

test('other role dashboards retain their own overview', async ({ page }) => {
  const expected = [
    ['asha', 'Dashboard overview'],
    ['doctor', 'Doctor dashboard'],
    ['phc', 'PHC Medical Officer Dashboard'],
    ['admin', 'Admin dashboard'],
  ];
  for (const [roleId, heading] of expected) {
    const rolePage = await page.context().newPage();
    await rolePage.addInitScript(id => sessionStorage.setItem('manyam-demo-session', JSON.stringify({ roleId: id, expiresAt: Date.now() + 900000 })), roleId);
    await rolePage.goto('/#/dashboard');
    await expect(rolePage.getByRole('heading', { name: heading })).toBeVisible();
    await rolePage.close();
  }
});
