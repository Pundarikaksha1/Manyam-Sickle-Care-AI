import { expect, test } from '@playwright/test';
import { adminProfile, mockSupabase, submitAdminLogin, submitStaffLogin, verifyStaffOtp } from './supabase-auth-fixture.js';

test('Admin signs in, restores the verified profile and signs out', async ({ page }) => {
  let finishProfileCheck;
  const profileCheck = new Promise(resolve => { finishProfileCheck = resolve; });
  const calls = await mockSupabase(page, { getProfile: () => profileCheck });

  await page.goto('/#/dashboard');
  await expect(page).toHaveURL(/#\/login\/admin$/);
  await expect(page.getByLabel('Administrator email')).toBeEmpty();
  await expect(page.getByLabel('Password', { exact: true })).toBeEmpty();
  await submitStaffLogin(page, { remember: true });
  await expect(page.getByRole('status')).toHaveText(/Signing in/);
  await expect(page.getByRole('button', { name: 'Sign in as administrator' })).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toHaveCount(0);
  finishProfileCheck(adminProfile);
  await expect(page.getByRole('dialog', { name: 'Verify your sign-in' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toHaveCount(0);
  await verifyStaffOtp(page);

  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  await page.goto('/#/settings');
  await expect(page.getByText('Pilot Admin', { exact: true })).toBeVisible();
  await expect(page.getByText(/Staff ID ADM-001/)).toBeVisible();
  expect(calls.profiles).toBeGreaterThanOrEqual(1);
  const profileReads = calls.profiles;
  await page.reload();
  await expect(page.getByText('Pilot Admin', { exact: true })).toBeVisible();
  expect(calls.profiles).toBeGreaterThan(profileReads);

  await page.locator('.page').getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/#\/login\/admin$/);
  await expect(page.getByLabel('Administrator email')).toHaveValue('staff@example.invalid');
  await expect(page.getByLabel('Password', { exact: true })).toBeEmpty();
  expect(calls.logout).toBe(1);
  await page.goto('/#/staff-management');
  await expect(page).toHaveURL(/#\/login\/admin$/);
});

test('invalid password shows an error and can be retried for the requested route', async ({ page }) => {
  const calls = await mockSupabase(page);
  await page.goto('/#/staff-management?pilot=1');
  await submitStaffLogin(page, { password: 'wrong-password' });
  await expect(page.getByRole('alert')).toContainText('Check your staff email and password');
  expect(calls.profiles).toBe(0);
  await submitAdminLogin(page);
  await expect(page).toHaveURL(/#\/staff-management\?pilot=1$/);
  await expect(page.getByRole('table', { name: 'Healthcare staff directory' })).toBeVisible();
});

for (const [label, profile] of [
  ['missing', null],
  ['inactive', { ...adminProfile, is_active: false }],
  ['non-Admin', { ...adminProfile, role: 'doctor' }],
  ['mismatched ID', { ...adminProfile, id: 'different-user' }],
]) {
  test('rejects a ' + label + ' profile after password authentication', async ({ page }) => {
    const calls = await mockSupabase(page, { getProfile: () => profile });
    await page.goto('/#/login/admin');
    await submitStaffLogin(page);
    await expect(page.getByRole('alert')).toContainText('does not have an active profile for this role');
    expect(calls.challenge).toBe(0);
    await expect.poll(() => calls.logout).toBe(1);
    await page.goto('/#/dashboard');
    await expect(page).toHaveURL(/#\/login\/admin$/);
  });
}

test('profile request failure and failed token revocation keep protected routes closed', async ({ page }) => {
  let profileStatus = 403;
  let logoutStatus = 204;
  const calls = await mockSupabase(page, {
    getProfileStatus: () => profileStatus,
    getLogoutStatus: () => logoutStatus,
  });
  await page.goto('/#/login/admin');
  await submitStaffLogin(page);
  await expect(page.getByRole('alert')).toContainText('Could not verify your staff profile');
  await expect(page.getByRole('button', { name: 'Sign in as administrator' })).toBeEnabled();
  expect(calls.logout).toBe(1);
  profileStatus = 200;
  await submitAdminLogin(page);
  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();

  logoutStatus = 500;
  await page.locator('.sidebar').getByRole('link', { name: 'Sign out' }).click();
  await expect(page.getByRole('alert')).toContainText('Supabase could not confirm session revocation');
  await page.goto('/#/dashboard');
  await expect(page).toHaveURL(/#\/login\/admin$/);
  await expect(page.getByRole('button', { name: 'Sign in as administrator' })).toBeEnabled();
  await page.reload();
  await expect(page).toHaveURL(/#\/login\/admin$/);
});

test('reload checks permissions again and rejects a deactivated Admin', async ({ page }) => {
  let profile = adminProfile;
  await mockSupabase(page, { getProfile: () => profile });
  await page.goto('/#/login/admin');
  await submitAdminLogin(page);
  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  profile = null;
  await page.reload();
  await expect(page).toHaveURL(/#\/login\/admin$/);
  await expect(page.getByRole('alert')).toContainText('does not have an active profile for this role');
});

test('old demo browser state cannot grant access and public routes remain public', async ({ page }) => {
  const calls = await mockSupabase(page);
  await page.addInitScript(() => sessionStorage.setItem('manyam-demo-session', JSON.stringify({
    roleId: 'admin',
    expiresAt: Date.now() + 3600000,
  })));
  for (const route of ['dashboard', 'reports', 'staff-management', 'village-monitoring', 'settings']) {
    await page.goto('/#/' + route);
    await expect(page).toHaveURL(/#\/login\/admin$/);
  }
  await page.goto('/#/awareness');
  await expect(page.locator('.page h1')).toBeVisible();
  await page.goto('/#/health-kiosk');
  await page.getByRole('button', { name: 'Staff authentication' }).click();
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Go to staff sign-in' })).toBeVisible();
  await expect(page.getByRole('dialog').locator('input')).toHaveCount(0);
  expect(calls.signIn).toBe(0);
  expect(calls.profiles).toBe(0);
});

test('all role layouts preserve their forms and mobile switcher', async ({ page }) => {
  const calls = await mockSupabase(page);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const role of ['asha', 'doctor', 'lab', 'phc', 'admin']) {
      await page.goto('/#/login/' + role);
      const login = page.locator('.role-login');
      await expect(login).toHaveAttribute('data-role', role);
      await expect(login.locator('.scene-' + role)).toBeVisible();
      await expect(login.locator('.login-role-switcher a')).toHaveCount(5);
      await expect(login.getByText('Fill login details')).toHaveCount(0);
      await expect(login.locator('.login-submit')).toBeEnabled();
      if (width === 390) await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390);
    }
  }
  await page.getByLabel('Language').selectOption('te');
  await expect(page.locator('html')).toHaveAttribute('lang', 'te');
  await expect(page.locator('.admin-submit')).not.toHaveText('Secure Sign In');
  expect(calls.signIn).toBe(0);
});

for (const role of ['asha', 'lab', 'doctor', 'phc']) {
  test(role + ' signs in with its assigned profile and MFA requirement', async ({ page }) => {
    const calls = await mockSupabase(page, { getProfile: () => ({ ...adminProfile, role }) });
    await page.goto('/#/login/' + role);
    await submitStaffLogin(page, { role });
    const needsCode = ['doctor', 'phc'].includes(role);
    if (needsCode) {
      await expect(page.getByRole('dialog', { name: 'Verify your sign-in' })).toBeVisible();
      await expect(page.locator('.workspace')).toHaveCount(0);
      await page.goto('/#/dashboard');
      await expect(page).toHaveURL(new RegExp('#/login/' + role + '$'));
      await verifyStaffOtp(page, '123456');
      await expect(page.getByRole('alert')).toContainText('Could not verify the code');
      await expect(page.locator('.workspace')).toHaveCount(0);
      await verifyStaffOtp(page);
    }
    await expect(page).toHaveURL(/#\/dashboard$/);
    await expect(page.locator('.workspace')).toHaveClass(new RegExp(role + '-workspace'));
    expect(calls.verify).toBe(needsCode ? 2 : 0);
  });
}

test('first sign-in enrolls a Supabase TOTP factor and requires a valid code', async ({ page }) => {
  const calls = await mockSupabase(page, { enrolled: false });
  await page.goto('/#/login/admin');
  await submitStaffLogin(page);
  const dialog = page.getByRole('dialog', { name: 'Set up your authenticator' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Set up authenticator' }).click();
  await expect(dialog.getByTitle('Authenticator setup QR code')).toBeVisible();
  await expect(dialog.getByText('Setup key', { exact: true })).toBeVisible();
  await expect(page.locator('.workspace')).toHaveCount(0);
  await verifyStaffOtp(page);
  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  expect(calls.enroll).toBe(1);
  expect(calls.verify).toBe(1);
});

test('canceling the OTP step signs out the password-only session', async ({ page }) => {
  const calls = await mockSupabase(page);
  await page.goto('/#/login/admin');
  await submitStaffLogin(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel sign-in' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByLabel('Administrator email')).toBeEnabled();
  await expect.poll(() => calls.logout).toBe(1);
  await page.goto('/#/dashboard');
  await expect(page).toHaveURL(/#\/login\/admin$/);
  expect(calls.verify).toBe(0);
});
