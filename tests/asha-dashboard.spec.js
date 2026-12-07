import { test, expect } from '@playwright/test';

test('ASHA overview shows four record-based counts and opens patient registration', async ({ page }) => {
  await page.goto('/#/login/asha');
  await page.getByRole('button', { name: 'Fill login details' }).click();
  await page.getByRole('button', { name: 'Sign in as asha worker' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard overview' })).toBeVisible();
  await expect(page.locator('.asha-stat')).toHaveCount(4);
  await expect(page.locator('.asha-stat').nth(0)).toContainText('5');
  await expect(page.locator('.asha-stat').nth(1)).toContainText('0');
  await expect(page.locator('.asha-stat').nth(2)).toContainText('0');
  await expect(page.locator('.asha-stat').nth(3)).toContainText('2');
  await expect(page.locator('.sidebar nav a')).toHaveCount(6);
  await page.getByRole('link', { name: 'Register New Patient' }).click();
  await expect(page).toHaveURL(/#\/registration$/);
  await page.goto('/#/dashboard');
  await page.locator('.topbar select').selectOption('te');
  await expect(page.getByRole('heading', { name: 'డ్యాష్‌బోర్డ్ అవలోకనం' })).toBeVisible();
});

test('ASHA records are role-gated and remain usable on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => sessionStorage.setItem('manyam-demo-session', JSON.stringify({ roleId: 'asha', expiresAt: Date.now() + 900000 })));
  await page.goto('/#/dashboard');
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390);
  await page.locator('.asha-record').first().click();
  await expect(page).toHaveURL(/#\/patients\?id=/);
  await expect(page.getByRole('region', { name: 'Sample patient record' })).toBeVisible();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.locator('.sidebar nav a')).toHaveCount(6);
  await page.locator('.sidebar').getByRole('link', { name: 'Follow-ups' }).click();
  await expect(page.locator('.asha-record')).toHaveCount(2);

  const doctorPage = await page.context().newPage();
  await doctorPage.addInitScript(() => sessionStorage.setItem('manyam-demo-session', JSON.stringify({ roleId: 'doctor', expiresAt: Date.now() + 900000 })));
  await doctorPage.goto('/#/patients');
  await expect(doctorPage.getByRole('heading', { name: /This page isn/ })).toBeVisible();
  await expect(doctorPage.locator('.asha-record')).toHaveCount(0);
});
