import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { signInAs } from './session-helper';

function makePngBuffer(width = 800, height = 600) {
  // Minimal synthetic smear-like PNG generated inside browser canvas
  return { width, height };
}

async function uploadCanvasImage(page, width = 800, height = 600, name = 'test-smear.png') {
  const dataUrl = await page.evaluate(([w, h]) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#efe7ee';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#a87096';
    ctx.beginPath();
    ctx.arc(w * 0.375, h * 0.375, 45, 0, Math.PI * 2);
    ctx.fill();
    return c.toDataURL('image/png');
  }, [width, height]);
  await page.getByLabel('Upload blood smear image').setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: Buffer.from(dataUrl.split(',')[1], 'base64'),
  });
}

function buildAnalysisPayload({
  width = 800,
  height = 600,
  detections = [],
  detectionStatus = 'provisional_localizer_fallback',
  detectorErrors = [],
} = {}) {
  return {
    analysis_id: 'phase22-test-analysis-001',
    analysis_status: 'NEGATIVE',
    prediction_status: 'NEGATIVE',
    final_result: 'NEGATIVE',
    screening_result: 'Negative (Whole-image CNN 4.0% < 15% threshold; 0 provisional Elongated / 2 classified)',
    cnn_prediction: [],
    cnn_probabilities: [],
    image_cnn_prediction: {
      prediction: 'Negative',
      positive_probability: 0.04,
      negative_probability: 0.96,
      positive_threshold: 0.15,
      model: { artifact: 'whole_image.tflite' },
      status: 'COMPLETED',
    },
    normal_rbc_count: detections.length,
    sickle_rbc_count: 0,
    total_rbc_count: detections.length,
    detected_candidates: detections.length,
    classified_candidates: detections.length,
    unclassified_candidates: 0,
    morphology_counts: { Circular: detections.length, Elongated: 0, Other: 0 },
    warnings: ['Experimental research screening output; qualified doctor consultation is required for clinical confirmation.'],
    decision_policy: { status: 'ACTIVE', source: 'hybrid_cnn_policy', rule: 'Test fixture policy' },
    candidates: [],
    detections,
    detection_count: detections.length,
    detection_status: detectionStatus,
    detector_version: 'RBC Localizer V2 (provisional boxes)',
    detector_warnings: detections.length ? [] : ['No individual RBC bounding boxes were detected in this image.'],
    detector_errors: detectorErrors,
    image: 'test-smear.png',
    image_width: width,
    image_height: height,
    image_dimensions: { width, height },
    processing_time_ms: 42.5,
    research_only: true,
    clinical_diagnosis: false,
    expert_review_required: true,
    classifier_mapping_verified: true,
  };
}

test('live backend blood smear analysis renders aligned SVG RBC bounding boxes, zoom/pan, and toggle', async ({ page }) => {
  await page.goto('/#/login/lab');
  await page.getByLabel('Laboratory username').fill('laboratory@ytc');
  await page.getByLabel('Password', { exact: true }).fill('Laboratoy@ytc');
  await page.getByRole('button', { name: 'Sign in as laboratory technician' }).click();
  await expect(page.getByRole('heading', { name: 'Laboratory dashboard' })).toBeVisible();

  await page.goto('/#/analysis?sample=LAB-2401');
  const smearPath = path.resolve(process.cwd(), 'backend/research_test_images/38.jpg');
  const buffer = fs.readFileSync(smearPath);
  await page.getByLabel('Upload blood smear image').setInputFiles({
    name: '38.jpg',
    mimeType: 'image/jpeg',
    buffer,
  });
  await page.getByRole('button', { name: 'Run research analysis' }).click();

  const viewer = page.getByTestId('rbc-detection-viewer');
  await expect(viewer).toBeVisible({ timeout: 30000 });
  const countText = await page.getByTestId('rbc-detection-count').innerText();
  expect(Number(countText)).toBeGreaterThan(10);

  const svg = page.getByTestId('rbc-bbox-svg');
  await expect(svg).toBeVisible();
  await expect(svg.locator('.rbc-bbox-rect').first()).toBeVisible();

  // Select second detected RBC and verify inspector shows RBC class + box coordinates
  await page.getByTestId('rbc-bbox-2').click({ force: true });
  await expect(page.getByTestId('rbc-selected-inspector')).toContainText('#2 · RBC');
  await expect(page.getByTestId('rbc-selected-inspector')).toContainText('Confidence:');

  // Show/hide bounding boxes toggle
  await page.getByTestId('toggle-bboxes-btn').click();
  await expect(svg).toHaveCount(0);
  await page.getByTestId('toggle-bboxes-btn').click();
  await expect(svg).toBeVisible();

  // Zoom in and reset
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByTestId('rbc-zoom-level')).toHaveText('150%');
  await page.getByRole('button', { name: 'Reset view' }).click();
  await expect(page.getByTestId('rbc-zoom-level')).toHaveText('100%');
});

test('SVG bounding box overlay aligns accurately with resized image across desktop and mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs(page, 'lab');
  await page.route('**/api/v1/health', route => route.fulfill({ json: { ok: true, models_ready: true, models_state: 'ready' } }));
  await page.route('**/api/v1/models', route => route.fulfill({ json: { ready: true, state: 'ready', models: [] } }));
  await page.route('**/api/v1/analyze-smear', route => route.fulfill({
    json: buildAnalysisPayload({
      width: 800,
      height: 600,
      detections: [
        { cell_id: 1, class_label: 'RBC', bbox_xyxy: [200, 150, 400, 300], confidence: 0.94 },
        { cell_id: 2, class_label: 'RBC', bbox_xyxy: [500, 300, 620, 420], confidence: 0.88, overlapping_cell: true },
      ],
    }),
  }));

  await page.goto('/#/analysis?sample=LAB-2401');
  await uploadCanvasImage(page, 800, 600);
  await page.getByRole('button', { name: 'Run research analysis' }).click();
  await expect(page.getByTestId('rbc-bbox-svg')).toBeVisible();

  async function verifyCoordinateParity() {
    const metrics = await page.evaluate(() => {
      const img = document.querySelector('[data-testid="rbc-original-image"]');
      const rect = document.querySelector('[data-testid="rbc-bbox-1"] rect');
      const imgBox = img.getBoundingClientRect();
      const rectBox = rect.getBoundingClientRect();
      return {
        imgLeft: imgBox.left,
        imgTop: imgBox.top,
        imgWidth: imgBox.width,
        imgHeight: imgBox.height,
        rectLeft: rectBox.left,
        rectTop: rectBox.top,
        rectWidth: rectBox.width,
        rectHeight: rectBox.height,
      };
    });
    // Expected [200, 150, 400, 300] inside 800x600 => x=0.25w, y=0.25h, w=0.25w, h=0.25h
    expect(Math.abs((metrics.rectLeft - metrics.imgLeft) - metrics.imgWidth * 0.25)).toBeLessThan(2.5);
    expect(Math.abs((metrics.rectTop - metrics.imgTop) - metrics.imgHeight * 0.25)).toBeLessThan(2.5);
    expect(Math.abs(metrics.rectWidth - metrics.imgWidth * 0.25)).toBeLessThan(2.5);
    expect(Math.abs(metrics.rectHeight - metrics.imgHeight * 0.25)).toBeLessThan(2.5);
  }

  await verifyCoordinateParity();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(120);
  await verifyCoordinateParity();
});

test('empty detection, detector error, and backend unavailable states never fabricate boxes', async ({ page }) => {
  await signInAs(page, 'lab');
  await page.route('**/api/v1/health', route => route.fulfill({ json: { ok: true, models_ready: true, models_state: 'ready' } }));
  await page.route('**/api/v1/models', route => route.fulfill({ json: { ready: true, state: 'ready', models: [] } }));

  // 1. Empty detection response
  await page.route('**/api/v1/analyze-smear', route => route.fulfill({
    json: buildAnalysisPayload({ detections: [], detectionStatus: 'no_detections' }),
  }), { times: 1 });
  await page.goto('/#/analysis?sample=LAB-2401');
  await uploadCanvasImage(page, 800, 600);
  await page.getByRole('button', { name: 'Run research analysis' }).click();
  await expect(page.getByTestId('rbc-empty-state')).toBeVisible();
  await expect(page.locator('.rbc-bbox-rect')).toHaveCount(0);

  // 2. Detector error payload
  await page.route('**/api/v1/analyze-smear', route => route.fulfill({
    json: buildAnalysisPayload({
      detections: [],
      detectionStatus: 'failed',
      detectorErrors: ['YOLOv8n weights unavailable on server.'],
    }),
  }), { times: 1 });
  await page.getByRole('button', { name: 'Run research analysis' }).click();
  await expect(page.getByTestId('rbc-detector-error')).toContainText('YOLOv8n weights unavailable');
  await expect(page.locator('.rbc-bbox-rect')).toHaveCount(0);

  // 3. Backend HTTP 503 unavailable
  await page.route('**/api/v1/analyze-smear', route => route.fulfill({
    status: 503,
    contentType: 'application/json',
    body: JSON.stringify({ detail: 'AI engine unavailable for inference.' }),
  }));
  await page.getByRole('button', { name: 'Run research analysis' }).click();
  await expect(page.getByText('AI engine unavailable for inference.')).toBeVisible();
});
