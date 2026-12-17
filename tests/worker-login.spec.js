import { expect, test } from '@playwright/test';
import { mockSupabase } from './supabase-auth-fixture.js';

test('worker login ignores previously remembered demo identities', async ({ page }) => {
  const calls = await mockSupabase(page);
  await page.addInitScript(() => localStorage.setItem('manyam-worker-login-name', 'ASHA-001'));
  await page.goto('/#/login/asha');
  await expect(page.getByLabel('Worker email')).toBeEmpty();
  await expect(page.getByLabel('Password', { exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Sign in as asha worker', exact: true })).toBeEnabled();
  expect(calls.signIn).toBe(0);
});

test('worker assistance directs staff to their system administrator', async ({ page }) => {
  await page.goto('/#/login/asha');
  await expect(page.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', '#/');
  await page.getByRole('button', { name: 'Login with Biometric' }).click();
  await expect(page.getByRole('dialog', { name: 'Biometric sign-in' })).toContainText('Contact your system administrator');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Forgot Password?' }).click();
  await expect(page.getByRole('dialog', { name: 'Password assistance' })).toContainText('Contact your system administrator');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Fill login details' })).toHaveCount(0);
});
