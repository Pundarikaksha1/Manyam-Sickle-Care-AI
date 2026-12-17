import { expect } from '@playwright/test';

const userId = '20e9d3e6-3a99-4b1c-bc66-2f1f88191234';
const staffEmail = 'staff@example.invalid';
const testPassword = 'synthetic-test-password';
const factorId = '98e5e306-6f50-4aa2-bd8d-3d9c93389dc2';
const challengeId = '9863e954-3491-49eb-acee-86a8cb845647';
const testCode = '024681';

export const adminProfile = {
  id: userId,
  staff_id: 'ADM-001',
  full_name: 'Pilot Admin',
  role: 'admin',
  is_active: true,
};

const portals = {
  admin: ['Administrator email', 'administrator'],
  asha: ['Worker email', 'asha worker'],
  doctor: ['Clinical email', 'doctor'],
  lab: ['Laboratory email', 'laboratory technician'],
  phc: ['Officer email', 'phc medical officer'],
};

function makeToken(aal) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims = { sub: userId, aal, exp: Math.floor(Date.now() / 1000) + 3600 };
  return [encode({ alg: 'HS256', typ: 'JWT' }), encode(claims), 'test-signature'].join('.');
}

export async function mockSupabase(page, {
  getProfile = () => adminProfile,
  getProfileStatus = () => 200,
  getLogoutStatus = () => 204,
  enrolled = true,
} = {}) {
  const calls = { signIn: 0, getUser: 0, profiles: 0, logout: 0, enroll: 0, challenge: 0, verify: 0 };
  const respond = (route, status, json) => route.fulfill({ status, json });
  let factor = enrolled ? { id: factorId, status: 'verified', factor_type: 'totp', friendly_name: 'Work phone' } : null;
  const listUser = () => ({
    id: userId,
    email: staffEmail,
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: { role: 'admin' },
    factors: factor ? [factor] : [],
  });
  const firstToken = makeToken('aal1');
  const verifiedToken = makeToken('aal2');
  const allowedAuthorization = ['Bearer ' + firstToken, 'Bearer ' + verifiedToken];
  const buildSession = access_token => ({
    access_token,
    refresh_token: 'test-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    user: listUser(),
  });
  await page.route('**/auth/v1/**', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/auth/v1/token') {
      expect(url.searchParams.get('grant_type')).toBe('password');
      calls.signIn++;
      const credentials = request.postDataJSON();
      if (credentials.email !== staffEmail || credentials.password !== testPassword) {
        return route.fulfill({
          status: 400,
          headers: { 'x-supabase-api-version': '2024-01-01', 'access-control-expose-headers': 'x-supabase-api-version' },
          json: { code: 'invalid_credentials', msg: 'Invalid login credentials' },
        });
      }
      return respond(route, 200, buildSession(firstToken));
    }
    expect(allowedAuthorization).toContain(request.headers().authorization);
    if (url.pathname === '/auth/v1/user') {
      calls.getUser++;
      return respond(route, 200, listUser());
    }
    if (url.pathname === '/auth/v1/factors' && request.method() === 'POST') {
      calls.enroll++;
      expect(request.postDataJSON().factor_type).toBe('totp');
      factor = { id: factorId, factor_type: 'totp', status: 'unverified' };
      return respond(route, 200, {
        id: factorId,
        type: 'totp',
        totp: {
          qr_code: '<svg xmlns="http://www.w3.org/2000/svg" />',
          uri: 'otpauth://totp/Test?secret=JBSWY3DPEHPK3PXP',
          secret: 'JBSWY3DPEHPK3PXP',
        },
      });
    }
    if (url.pathname === '/auth/v1/factors/' + factorId && request.method() === 'DELETE') {
      expect(factor?.status).toBe('unverified');
      factor = null;
      return respond(route, 200, { id: factorId });
    }
    if (url.pathname === '/auth/v1/factors/' + factorId + '/challenge') {
      calls.challenge++;
      return respond(route, 200, { id: challengeId, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 60 });
    }
    if (url.pathname === '/auth/v1/factors/' + factorId + '/verify') {
      calls.verify++;
      const verification = request.postDataJSON();
      expect(verification.challenge_id).toBe(challengeId);
      if (verification.code !== testCode) return respond(route, 422, { error_code: 'mfa_verification_failed', msg: 'Invalid code' });
      factor = { ...factor, status: 'verified' };
      return respond(route, 200, buildSession(verifiedToken));
    }
    expect(url.pathname).toBe('/auth/v1/logout');
    expect(url.searchParams.get('scope')).toBe('local');
    calls.logout++;
    const status = getLogoutStatus();
    return respond(route, status, status === 204 ? undefined : { msg: 'Temporary failure' });
  });

  await page.route('**/rest/v1/profiles?*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    expect(allowedAuthorization).toContain(request.headers().authorization);
    expect(url.searchParams.get('id')).toBe('eq.' + userId);
    expect(url.searchParams.get('select')).toBe('id,staff_id,full_name,role,is_active');
    calls.profiles++;
    const status = getProfileStatus();
    if (status !== 200) return respond(route, status, { message: 'Profile query failed' });
    const profile = await getProfile();
    return respond(route, 200, profile ? [profile] : []);
  });

  return calls;
}

export async function submitStaffLogin(page, { role = 'admin', password = testPassword, remember = false } = {}) {
  const [emailLabel, roleLabel] = portals[role];
  await page.getByLabel(emailLabel).fill(staffEmail);
  await page.getByLabel('Password', { exact: true }).fill(password);
  if (remember) await page.getByLabel('Remember email').check();
  await page.getByRole('button', { name: 'Sign in as ' + roleLabel }).click();
}

export async function verifyStaffOtp(page, code = testCode) {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Six-digit authenticator code').fill(code);
  await dialog.getByRole('button', { name: 'Verify code' }).click();
}

export async function submitAdminLogin(page) {
  await submitStaffLogin(page);
  await verifyStaffOtp(page);
}
