import { expect, test } from '@playwright/test';
import { signInAs } from './session-helper';

test('Sample Collector portal login, 8-section nav, real DB state, and role access guards work', async ({ page }) => {
  await page.goto('/#/login/collector');
  await expect(page.getByRole('heading', { name: 'Sample collector login' })).toBeVisible();

  await page.getByLabel('Collector username').fill('sample@ytc');
  await page.getByLabel('Password', { exact: true }).fill('Sample@ytc');
  await page.getByRole('button', { name: 'Sign in as sample collector' }).click();

  await expect(page.getByRole('heading', { name: 'Sample Collector Dashboard' })).toBeVisible();
  await expect(page.locator('.sidebar nav a')).toHaveCount(8);

  // Dashboard shows 5 real DB stat cards without errors
  await expect(page.locator('.col-stat')).toHaveCount(5);

  // Visit Profile and Permissions guardrails
  await page.getByRole('link', { name: 'Profile' }).click();
  await expect(page.getByRole('heading', { name: 'Collector Profile' })).toBeVisible();
  await expect(page.getByText('Ramesh Naik')).toBeVisible();
  await expect(page.getByText('COL-001')).toBeVisible();

  // Unauthorized routes for collector must show Access Denied
  await page.goto('/#/analysis');
  await expect(page.locator('.access-denied')).toBeVisible();
  await page.goto('/#/staff-management');
  await expect(page.locator('.access-denied')).toBeVisible();
});

test('Guided 9-step collection, QR identification, history filters, transfer status, and mobile responsiveness', async ({ page }) => {
  await signInAs(page, 'collector');

  const assignment = {
    assignment_id: 'ASG-TEST-01',
    patient_id: 'MS-7701',
    patient_name: 'Sita Kumari',
    village: 'Araku',
    phc_id: 'PHC-ARK-01',
    phc_name: 'Araku Valley PHC',
    consent_status: 'RECORDED',
    collection_status: 'ASSIGNED',
    assigned_date: '2026-12-28',
    priority: 'URGENT',
    sample_id: null,
  };
  let savedSample = null;
  let sampleStatus = 'COLLECTED';
  let receiptAck = 0;

  await page.route('**/api/v1/collector/dashboard', route => route.fulfill({
    json: {
      counts: {
        assigned_collections: 1,
        pending_collections: savedSample ? 0 : 1,
        collected_samples: savedSample ? 1 : 0,
        samples_transferred: receiptAck ? 1 : 0,
        rejected_samples: 0,
      },
      recent_events: [],
    },
  }));
  await page.route('**/api/v1/collector/notifications', route => route.fulfill({
    json: { notifications: [], unread_count: 0 },
  }));
  await page.route('**/api/v1/collector/assigned-patients**', route => route.fulfill({
    json: {
      count: 1,
      patients: [{ ...assignment, collection_status: savedSample ? sampleStatus : assignment.collection_status, sample_id: savedSample?.sample_id || null }],
    },
  }));
  await page.route(`**/api/v1/collector/assignments/${assignment.assignment_id}/verify`, route => {
    assignment.collection_status = 'IDENTITY_VERIFIED';
    return route.fulfill({ json: { assignment } });
  });
  await page.route('**/api/v1/collector/collections', route => {
    const body = route.request().postDataJSON();
    const sid = body.requested_sample_id || 'MSC-SMP-AA11BB22';
    savedSample = {
      sample_id: sid,
      assignment_id: assignment.assignment_id,
      patient_id: 'MS-7701',
      collector_staff_id: 'COL-001',
      collector_name: 'Ramesh Naik',
      collection_timestamp: body.collection_timestamp,
      collection_location: body.collection_location,
      sample_condition: body.sample_condition,
      qr_token: `MSC-QR:${sid}:AABBCC112233`,
      status: 'COLLECTED',
      receipt_acknowledged: 0,
    };
    return route.fulfill({ json: { sample: { ...savedSample, duplicate_prevented: false } } });
  });
  await page.route('**/api/v1/collector/history**', route => route.fulfill({
    json: {
      items: savedSample ? [{
        sample_id: savedSample.sample_id,
        patient_id: 'MS-7701',
        collection_timestamp: savedSample.collection_timestamp,
        village: 'Araku',
        lab_name: receiptAck ? 'District Sickle Cell Screening Lab — Paderu' : null,
        current_status: sampleStatus,
      }] : [],
      total: savedSample ? 1 : 0,
      page: 1,
      page_size: 8,
      total_pages: 1,
    },
  }));
  await page.route('**/api/v1/collector/samples/**', route => route.fulfill({
    json: {
      ...(savedSample || {}),
      status: sampleStatus,
      transfer_status: sampleStatus === 'TRANSFERRED' ? 'PENDING_RECEIPT' : sampleStatus,
      receipt_acknowledged: receiptAck,
      custody_events: savedSample ? [{
        event_id: 'EVT-1',
        event_type: sampleStatus === 'TRANSFERRED' ? 'SAMPLE_TRANSFERRED' : 'SAMPLE_COLLECTED',
        from_status: 'IDENTITY_VERIFIED',
        to_status: sampleStatus,
        actor_role: 'collector',
        notes: 'Custody test event',
        created_at: '2026-12-28T14:30:00Z',
      }] : [],
    },
  }));
  await page.route('**/api/v1/workflow/references', route => route.fulfill({
    json: {
      phcs: [{ phc_id: 'PHC-ARK-01', phc_name: 'Araku Valley PHC' }],
      laboratories: [{ lab_id: 'LAB-MANYAM-01', lab_name: 'District Sickle Cell Screening Lab — Paderu' }],
      collectors: [],
      lab_technicians: [{ user_id: 'USR-LAB-001', full_name: 'Lab Technician', staff_id: 'LAB-001' }],
    },
  }));
  await page.route('**/api/v1/collector/transfers', route => {
    sampleStatus = 'TRANSFERRED';
    return route.fulfill({
      json: {
        transfer: {
          transfer_id: 'TRF-1001',
          sample_id: savedSample.sample_id,
          transfer_status: 'PENDING_RECEIPT',
          receipt_acknowledged: 0,
        },
      },
    });
  });

  // Navigate to Assigned Patients and start collection
  await page.goto('/#/assigned-patients');
  await expect(page.getByText('MS-7701')).toBeVisible();
  await page.getByRole('button', { name: 'Collect Sample' }).click();

  // Walk through all 9 guided steps
  await expect(page.getByRole('heading', { name: 'Step 1: Verify Patient Identity' })).toBeVisible();
  await page.getByRole('button', { name: 'Identity Verified · Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Step 2: Confirm Recorded Consent' })).toBeVisible();
  await page.locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: 'Consent Confirmed · Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Step 3: Verify Collection Assignment' })).toBeVisible();
  await page.locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: 'Lock Verification & Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Step 4: Record Collection Date & Time' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Step 5: Record Sample Details & Condition' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Step 6: Generate Unique Sample ID' })).toBeVisible();
  await page.getByRole('button', { name: 'Generate Unique Sample ID' }).click();
  const sampleIdText = await page.getByTestId('generated-sample-id').innerText();
  expect(sampleIdText).toMatch(/^MSC-SMP-[A-F0-9]{8}$/);
  expect(sampleIdText).not.toBe('MS-7701');
  await page.getByRole('button', { name: 'Continue to QR Label' }).click();

  await expect(page.getByRole('heading', { name: 'Step 7: Preview Non-PII QR & Barcode Label' })).toBeVisible();
  await page.getByRole('button', { name: 'Label Verified · Continue to Save' }).click();

  await expect(page.getByRole('heading', { name: 'Step 8: Save Sample Collection Record' })).toBeVisible();
  await page.getByRole('button', { name: 'Save Collection Record' }).click();

  await expect(page.getByRole('heading', { name: 'Step 9: Prepare Sample Handover to Laboratory' })).toBeVisible();
  await expect(page.getByTestId('saved-sample-qr').locator('svg')).toBeVisible();
  await expect(page.getByTestId('saved-sample-qr')).not.toContainText('Sita Kumari');

  // Verify Sample Identification view & non-PII QR
  await page.getByRole('link', { name: 'Sample Identification' }).click();
  const identCard = page.getByTestId('sample-identification-card');
  await expect(identCard).toBeVisible();
  await expect(identCard).toContainText(sampleIdText);
  await expect(identCard.locator('.col-qr-box > svg')).toBeVisible();

  // Verify Sample Transfer view & custody acknowledgement status
  await page.getByRole('link', { name: 'Sample Transfer' }).click();
  await page.getByRole('button', { name: 'Confirm Handover' }).click();
  await expect(page.getByRole('status')).toContainText('Awaiting authorized laboratory receipt acknowledgement');

  // Verify Collection History
  await page.getByRole('link', { name: 'Collection History' }).click();
  await expect(page.getByRole('heading', { name: 'Collection History' })).toBeVisible();
  await expect(page.locator('.col-table').getByText(sampleIdText)).toBeVisible();

  // Mobile responsiveness check (zero horizontal overflow)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/dashboard');
  await expect(page.locator('.col-stat')).toHaveCount(5);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
