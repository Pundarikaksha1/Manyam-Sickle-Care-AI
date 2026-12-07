import { test, expect } from '@playwright/test';

test('doctor login opens its five-section dashboard and report overview', async ({ page }) => {
  await page.goto('/#/login/doctor');
  await page.getByRole('button', { name: 'Fill login details' }).click();
  await page.getByRole('button', { name: 'Sign in as doctor' }).click();
  await expect(page.getByRole('heading', { name: 'Doctor dashboard' })).toBeVisible();
  await expect(page.locator('.sidebar nav a')).toHaveCount(5);
  await expect(page.locator('.doctor-stat')).toHaveCount(4);
  await expect(page.locator('.doctor-stat').nth(0)).toContainText('5');
  await expect(page.locator('.doctor-stat').nth(1)).toContainText('2');
  await expect(page.locator('.doctor-stat').nth(2)).toContainText('0');
  await expect(page.locator('.doctor-stat').nth(3)).toContainText('2');
  await expect(page.locator('.doctor-list-row')).toHaveCount(2);
  await page.locator('.doctor-list-row').first().click();
  await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible();
  await expect(page.locator('.doctor-smear img')).toHaveAttribute('src', '/reports/demo-smear.svg');
  await expect(page.getByText('Illustrative image only.', { exact: false })).toBeVisible();
});

test('doctor reviews assigned records, verifies supported report, and prepares a local ASHA handoff', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('manyam-demo-session', JSON.stringify({ roleId: 'doctor', expiresAt: Date.now() + 900000 })));
  await page.goto('/#/doctor-patients');
  await page.getByLabel('Search patients').fill('Ravi');
  await page.getByLabel('Screening status filter').selectOption('Screening complete');
  await expect(page.locator('.doctor-list-row')).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Authorized patient record' })).toContainText('MS-2042');
  await expect(page.getByRole('heading', { name: 'Medical history' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Family history' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Previous medical reports' })).toBeVisible();

  await page.goto('/#/clinical-assessment?patient=MS-2044');
  await expect(page.getByLabel('Confirmed clinical diagnosis (optional)')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save and Verify Report' })).toBeDisabled();
  await page.goto('/#/clinical-assessment?patient=MS-2042');
  await page.getByLabel('Clinical observations').fill('Sample clinician review of supplied laboratory values.');
  await page.getByLabel('Medical recommendations').fill('Arrange a sample follow-up discussion.');
  await page.getByLabel('I reviewed the source laboratory result and patient context myself.').check();
  await page.getByRole('button', { name: 'Save and Verify Report' }).click();
  await expect(page.getByRole('status')).toContainText('No diagnosis was generated');
  await expect(page.getByLabel('Clinical observations')).toBeDisabled();
  await page.goto('/#/reports?report=LAB-2301');
  await expect(page.getByRole('region', { name: 'Laboratory report detail' })).toContainText('Verified');
  await page.goto('/#/dashboard');
  await expect(page.locator('.doctor-stat').nth(1)).toContainText('1');
  await expect(page.locator('.doctor-stat').nth(2)).toContainText('1');

  await page.goto('/#/doctor-follow-ups');
  await page.getByLabel('Patient ID').selectOption('MS-2042');
  const tomorrow = await page.evaluate(() => {
    const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    now.setUTCDate(now.getUTCDate() + 1);
    return now.toISOString().slice(0, 10);
  });
  await page.getByLabel('Follow-up date').fill(tomorrow);
  await page.getByRole('button', { name: 'Schedule follow-up' }).click();
  await expect(page.getByRole('status')).toContainText('No ASHA worker was contacted');
  await page.getByRole('button', { name: 'Prepare ASHA handoff' }).click();
  await expect(page.getByRole('heading', { name: 'Prepared ASHA handoff' })).toBeVisible();
  await expect(page.locator('.doctor-handoff')).toContainText('Arrange a sample follow-up discussion.');
  await expect(page.locator('.doctor-handoff')).toContainText('no message was sent');
});

test('requesting more testing is local and prevents report verification', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('manyam-demo-session', JSON.stringify({ roleId: 'doctor', expiresAt: Date.now() + 900000 })));
  await page.goto('/#/reports?report=LAB-2404');
  await page.getByRole('button', { name: 'Request additional testing' }).click();
  await expect(page.getByRole('region', { name: 'Laboratory report detail' })).toContainText('Additional testing requested');
  await expect(page.getByRole('status')).toContainText('No laboratory was contacted');
  await page.goto('/#/clinical-assessment?patient=MS-2044');
  await expect(page.getByRole('button', { name: 'Save and Verify Report' })).toBeDisabled();
});

test('mobile Telugu layout and doctor-only routes keep other roles separate', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => sessionStorage.setItem('manyam-demo-session', JSON.stringify({ roleId: 'doctor', expiresAt: Date.now() + 900000 })));
  await page.goto('/#/dashboard');
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390);
  await page.locator('.topbar select').selectOption('te');
  await expect(page.getByRole('heading', { name: 'వైద్యుల డ్యాష్‌బోర్డ్' })).toBeVisible();
  await page.locator('.mobile-menu').click();
  await expect(page.locator('.sidebar nav a')).toHaveCount(5);

  for (const roleId of ['asha', 'lab', 'phc', 'admin']) {
    const otherPage = await page.context().newPage();
    await otherPage.addInitScript(id => sessionStorage.setItem('manyam-demo-session', JSON.stringify({ roleId: id, expiresAt: Date.now() + 900000 })), roleId);
    await otherPage.goto('/#/clinical-assessment');
    await expect(otherPage.locator('.access-denied')).toBeVisible();
    await expect(otherPage.locator('.doctor-page')).toHaveCount(0);
    await otherPage.close();
  }
});
