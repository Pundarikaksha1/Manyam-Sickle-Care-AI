// Signs a page in by answering the backend session check locally, so no real
// staff account or running backend is needed.
export async function signInAs(page, role = 'doctor') {
  await page.addInitScript(() => localStorage.setItem('manyam-backend-session-token', 'synthetic-test-token'));
  await page.route('**/api/v1/auth/me', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' },
    json: { user: { user_id: 'test-user', role, full_name: 'Test Staff', staff_id: 'TEST-001', username: 'staff@example.invalid' } },
  }));
}
