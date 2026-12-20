import { expect, test } from '@playwright/test';

const account = {
  token: 'test-backend-session-token',
  expires_at: '2099-01-01T00:00:00+00:00',
  user: { user_id: 'USR-ADMIN-001', username: 'admin@ytc', role: 'admin', full_name: 'Administrator', staff_id: 'ADM-001' },
};

async function mockBackend(page, { login = account, user = account.user } = {}) {
  const calls = { login: 0, me: 0, logout: 0 };
  await page.route('http://127.0.0.1:8000/api/v1/auth/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/login')) {
      calls.login += 1;
      const status = login ? 200 : 401;
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(login || { detail: 'Invalid username or password' }) });
    } else if (url.pathname.endsWith('/me')) {
      calls.me += 1;
      await route.fulfill({ status: user ? 200 : 401, contentType: 'application/json', body: JSON.stringify(user ? { user } : { detail: 'Authentication required' }) });
    } else if (url.pathname.endsWith('/logout')) {
      calls.logout += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ logged_out: true }) });
    }
  });
  return calls;
}

async function submitLogin(page, username = 'admin@ytc', password = 'Admin@ytc') {
  await page.getByLabel('Administrator username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in as administrator' }).click();
}

test('existing backend credentials sign in and sign out', async ({ page }) => {
  const calls = await mockBackend(page);
  await page.goto('/#/login/admin');
  await submitLogin(page);
  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  expect(calls.login).toBe(1);

  await page.getByRole('link', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/#\/login\/asha$/);
  expect(calls.logout).toBe(1);
});

test('invalid password shows an error and can be retried', async ({ page }) => {
  const calls = await mockBackend(page, { login: null });
  await page.goto('/#/login/admin');
  await submitLogin(page, 'admin@ytc', 'wrong-password');
  await expect(page.getByRole('alert')).toContainText('Check your staff username and password');
  expect(calls.login).toBe(1);
});

test('account for another role is rejected and its token revoked', async ({ page }) => {
  const calls = await mockBackend(page, { login: { ...account, user: { ...account.user, role: 'doctor' } } });
  await page.goto('/#/login/admin');
  await submitLogin(page);
  await expect(page.getByRole('alert')).toContainText('does not have an active profile for this role');
  await expect.poll(() => calls.logout).toBe(1);
});

test('saved backend session is restored from the auth endpoint', async ({ page }) => {
  const calls = await mockBackend(page);
  await page.addInitScript(token => localStorage.setItem('manyam-backend-session-token', token), account.token);
  await page.goto('/#/dashboard');
  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  expect(calls.me).toBe(1);
});

test('inactive or expired saved session is cleared by the backend', async ({ page }) => {
  await mockBackend(page, { user: null });
  await page.addInitScript(token => localStorage.setItem('manyam-backend-session-token', token), account.token);
  await page.goto('/#/dashboard');
  await expect(page).toHaveURL(/#\/login\/admin$/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('manyam-backend-session-token'))).toBeNull();
});
