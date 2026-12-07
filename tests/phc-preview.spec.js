import { expect, test } from '@playwright/test';

test('PHC login opens PHC Medical Officer Dashboard and workspace routes', async ({ page }) => {
  await page.goto('/#/login/phc');
  await page.getByRole('button', { name: 'Fill login details' }).click();
  await page.getByRole('button', { name: 'Sign in as phc medical officer', exact: true }).click();
  await expect(page).toHaveURL(/#\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'PHC Medical Officer Dashboard' })).toBeVisible();
  await expect(page.locator('.phc-stat')).toHaveCount(4);
  await expect(page.getByRole('progressbar')).toHaveCount(3);

  await page.locator('.sidebar').getByRole('link', { name: 'Villages', exact: true }).click();
  const villages = page.getByRole('table', { name: 'Assigned villages' });
  await expect(villages.locator('tbody tr')).toHaveCount(3);
  await expect(villages).not.toContainText('Hukumpeta');
  await page.locator('.sidebar').getByRole('link', { name: 'ASHA Workers', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Assigned ASHA workers' })).toContainText('DEMO-ASHA-01');
  await page.locator('.sidebar').getByRole('link', { name: 'Referrals', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Sample referral queue' })).toContainText('DEMO-PHC-001');
});

test('PHC camp planning works on mobile and stays outside the shared camp list', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/#/phc-preview');
  await page.getByRole('combobox', { name: 'Language' }).selectOption('te');
  await expect(page.getByRole('heading', { name: 'ప్రాథమిక ఆరోగ్య కేంద్ర వైద్యాధికారి డ్యాష్‌బోర్డ్' })).toBeVisible();
  await page.getByRole('combobox', { name: 'భాష' }).selectOption('en');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Screening Camps', exact: true }).click();
  await page.getByRole('button', { name: 'Plan a camp' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Village name').selectOption('v-2');
  await expect(dialog).toContainText('DEMO-ASHA-03');
  const date = dialog.getByLabel('Scheduled date');
  await date.fill(await date.getAttribute('min'));
  await dialog.getByRole('button', { name: 'Save sample camp' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sample camp added to this preview.' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Sample screening camps' })).toContainText('Dumbriguda');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page.locator('.phc-stat').filter({ hasText: 'Upcoming screening camps' }).locator('dd')).toHaveText('3');

  const admin = await context.newPage();
  await admin.addInitScript(() => sessionStorage.setItem('manyam-demo-session', JSON.stringify({
    roleId: 'admin', expiresAt: Date.now() + 900000,
  })));
  await admin.goto('/#/camps');
  await expect(admin.getByRole('table', { name: 'Camp schedule' }).locator('tbody tr')).toHaveCount(2);
  await page.goto('/#/phc-preview/screening-camps');
  await page.reload();
  await expect(page.getByRole('table', { name: 'Sample screening camps' }).locator('tbody tr')).toHaveCount(2);
});
