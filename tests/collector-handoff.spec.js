import { expect, test } from '@playwright/test';
import { signInAs } from './session-helper';

const registration = { id: 'reg-1', patientId: 'MS-420001', name: 'Offline Patient', age: 30, gender: 'Female', village: 'Araku', status: 'Registered', consent: true };
const collector = { user_id: 'USR-COLL-002', staff_id: 'COL-002', full_name: 'Sita Devi' };

async function saveOnDevice(page) {
  await page.goto('/#/login/asha');
  await page.evaluate(record => new Promise((resolve, reject) => {
    const request = indexedDB.open('manyam-community-demo', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('items', { keyPath: 'key' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction('items', 'readwrite');
      tx.objectStore('items').put({ key: `registrations:${record.id}`, bucket: 'registrations', value: record });
      tx.oncomplete = () => { request.result.close(); resolve(); };
    };
  }), registration);
}

test('ASHA sends device-only registrations to the server and assigns the chosen collector', async ({ page }) => {
  const patients = [];
  let assigned;
  await signInAs(page, 'asha');
  await page.route('**/api/v1/workflow/references', route => route.fulfill({ json: { collectors: [{ user_id: 'USR-COLL-001', staff_id: 'COL-001', full_name: 'Ramesh Naik' }, collector] } }));
  await page.route('**/api/v1/workflow/patients', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { patients } });
    const body = route.request().postDataJSON();
    patients.push({ ...body, active_assignment: null });
    return route.fulfill({ json: { patient: body } });
  });
  await page.route('**/api/v1/workflow/assignments', route => {
    assigned = route.request().postDataJSON();
    patients[0].active_assignment = { assignment_id: 'ASG-1', status: 'ASSIGNED', priority: assigned.priority, collector_name: collector.full_name };
    return route.fulfill({ json: { assignment: { assignment_id: 'ASG-1' } } });
  });
  await saveOnDevice(page);
  await page.goto('/#/dashboard');
  await page.reload();

  const panel = page.getByRole('region', { name: 'Sample Collector Task Assignment' });
  await expect(panel.getByLabel('Patient')).toHaveValue('MS-420001');
  await panel.getByLabel('Collector').selectOption('USR-COLL-002');
  await panel.getByRole('button', { name: 'Assign collector' }).click();
  await expect(panel.getByRole('status')).toContainText('Sita Devi (COL-002)');
  await expect(panel.locator('.asha-active-tasks li')).toContainText('Waiting for collector');
  expect(assigned).toMatchObject({ patient_id: 'MS-420001', collector_user_id: 'USR-COLL-002' });
});

test('ASHA sees why assignment is unavailable and can retry', async ({ page }) => {
  await signInAs(page, 'asha');
  await page.route('**/api/v1/workflow/**', route => route.fulfill({ status: 500, json: { detail: 'Server unavailable' } }));
  await page.goto('/#/dashboard');
  const panel = page.getByRole('region', { name: 'Sample Collector Task Assignment' });
  await expect(panel.getByRole('alert')).toContainText('Server unavailable');
  await expect(panel.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('collector sees whose queue is empty, then the new task without reloading', async ({ page }) => {
  let patients = [];
  await signInAs(page, 'collector');
  await page.route('**/api/v1/collector/assigned-patients**', route => route.fulfill({ json: { patients } }));
  await page.goto('/#/collect');
  await expect(page.getByText('Test Staff (TEST-001)')).toBeVisible();

  patients = [{ assignment_id: 'ASG-1', patient_id: 'MS-420001', patient_name: 'Offline Patient', village: 'Araku', phc_name: 'Araku PHC', consent_status: 'RECORDED', collection_status: 'ASSIGNED', assigned_date: '2026-12-28', priority: 'HIGH', sample_id: null }];
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByRole('heading', { name: 'Step 1: Verify Patient Identity' })).toBeVisible();
  await expect(page.getByLabel('Assigned Collection Task')).toHaveValue('ASG-1');
});
