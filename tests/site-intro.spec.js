import { expect, test } from '@playwright/test';

const intro = page => page.getByRole('dialog', { name: 'Manyam SickleCare AI introduction' });

test('intro video plays on the home page, then opens the site and does not repeat', async ({ page }) => {
  await page.goto('/');
  await expect(intro(page)).toBeVisible();
  await expect.poll(() => page.locator('.site-intro video').evaluate(v => v.currentTime)).toBeGreaterThan(0.5);
  await expect(intro(page)).toHaveCount(0, { timeout: 9000 });
  await page.reload();
  await expect(page.locator('#root > *').first()).toBeAttached();
  await expect(intro(page)).toHaveCount(0);
});

test('intro can be skipped with the button or Escape', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip intro' }).click();
  await expect(intro(page)).toHaveCount(0, { timeout: 1500 });
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(intro(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(intro(page)).toHaveCount(0, { timeout: 1500 });
});

test('a missing video never blocks the site', async ({ page }) => {
  await page.route('**/intro/manyam-intro.mp4', route => route.abort());
  await page.goto('/');
  await expect(page.locator('#root > *').first()).toBeAttached();
  await expect(intro(page)).toHaveCount(0, { timeout: 2000 });
});

test('intro is skipped for direct links and reduced motion', async ({ page }) => {
  await page.goto('/#/login/asha');
  await expect(page.getByLabel('Worker username')).toBeVisible();
  await expect(intro(page)).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/');
  await page.reload();
  await expect(page.locator('#root > *').first()).toBeAttached();
  await expect(intro(page)).toHaveCount(0);
});

test('home page button replays the video with sound and returns focus', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('manyam-intro-seen', '1'));
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Watch text reveal' });
  for (let i = 0; i < 2; i += 1) {
    await button.click();
    await expect(intro(page)).toBeVisible();
    await expect.poll(() => page.locator('.site-intro video').evaluate(v => v.currentTime > 0.3 && !v.muted)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(intro(page)).toHaveCount(0, { timeout: 1500 });
    await expect(button).toBeFocused();
  }
});
