import { expect, test } from '@playwright/test';

async function openAs(page, roleId, route) {
  await page.addInitScript(id => sessionStorage.setItem('manyam-demo-session', JSON.stringify({
    roleId: id, expiresAt: Date.now() + 900000,
  })), roleId);
  await page.goto(`/#/${route}`);
}

test('administrator sees aggregate reports and cannot open patient-level routes', async ({ page }) => {
  await page.goto('/#/login/admin');
  await page.getByRole('button', { name: 'Fill login details' }).click();
  await page.getByRole('button', { name: 'Sign in as administrator' }).click();
  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  await expect(page.locator('.sidebar nav a')).toHaveText(['Dashboard', 'Staff Management', 'Village Monitoring', 'Screening Camps', 'Reports']);
  await expect(page.locator('.admin-stat')).toHaveCount(4);
  await expect(page.locator('.recharts-bar-rectangle')).toHaveCount(6);
  await page.getByRole('link', { name: 'Reports', exact: true }).click();
  await expect(page.locator('.admin-totals div').filter({ hasText: /Confirmed sickle cell/ })).toHaveText([
    'Confirmed sickle cell disease casesUnavailable', 'Confirmed sickle cell trait casesUnavailable',
  ]);
  await expect(page.getByRole('table', { name: 'Village-wise screening coverage' })).toContainText('Araku');
  for (const route of ['monitoring', 'blood-report', 'health-card', 'pain-map', 'clinical-assessment']) {
    await page.goto(`/#/${route}`);
    await expect(page.locator('.access-denied')).toBeVisible();
  }
});

test('staff changes carry into camp planning and saved camps appear in the ASHA camp view', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAs(page, 'admin', 'staff-management');
  await expect(page.getByRole('table', { name: 'Healthcare staff directory' })).toContainText('PHC medical officer');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', { name: 'Edit staff entry LAB-001' }).click();
  await page.getByLabel('Assigned location').selectOption('Araku');
  await page.getByLabel('Account status').selectOption('Inactive');
  await page.getByRole('button', { name: 'Save staff entry' }).click();
  const labRow = page.getByRole('row').filter({ hasText: 'LAB-001' });
  await expect(labRow).toContainText('Inactive');
  await expect(labRow).toContainText('Araku');

  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Screening Camps', exact: true }).click();
  await page.getByRole('button', { name: 'Plan a camp' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox', { name: /LAB-001/ })).toHaveCount(0);
  await dialog.getByLabel('Camp location').selectOption('Hukumpeta');
  const today = await page.evaluate(() => new Date().toLocaleDateString('sv-SE'));
  await dialog.getByLabel('Scheduled date').fill(today);
  await dialog.getByRole('checkbox', { name: /ASHA-001/ }).check();
  await dialog.getByRole('button', { name: 'Save sample camp' }).click();
  await expect(page.getByRole('status')).toContainText('Sample camp saved');
  await page.reload();
  await expect(page.getByRole('table', { name: 'Camp schedule' })).toContainText('Hukumpeta');

  const asha = await context.newPage();
  await openAs(asha, 'asha', 'staff-management');
  await expect(asha.locator('.access-denied')).toBeVisible();
  await asha.goto('/#/camps');
  await expect(asha.getByRole('heading', { name: 'Hukumpeta outreach camp' })).toBeVisible();
});
