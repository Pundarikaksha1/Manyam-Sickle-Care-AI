import { expect, test } from '@playwright/test';

test.describe('Sickle Cell Awareness & Education Centre', () => {
  test('accessible from main navigation without login and interactive on desktop', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/#/', { waitUntil: 'networkidle' });

    const navLink = page.locator('.launch-nav a', { hasText: 'Awareness' });
    await expect(navLink).toBeVisible();
    await navLink.click();

    await expect(page).toHaveURL(/#\/awareness$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Know Sickle Cell. Protect Your Future.');

    // Verify zero horizontal overflow on desktop
    const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(desktopOverflow).toBeLessThanOrEqual(2);

    // Scroll through page so lazy images & GSAP ScrollTrigger sections load and reveal cleanly
    await page.evaluate(async () => {
      for (const y of [0.2, 0.45, 0.7, 0.95]) {
        window.scrollTo(0, document.body.scrollHeight * y);
        await new Promise((r) => setTimeout(r, 120));
      }
      window.scrollTo(0, 0);
    });

    // Verify all visible awareness & community images loaded with real dimensions
    const brokenImages = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('.aw-root img'));
      return imgs
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.getAttribute('src'));
    });
    expect(brokenImages).toEqual([]);

    // 1. Hero video/audio guide modal
    await page.getByRole('button', { name: 'Watch Awareness Video' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).first().click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // 2. Trait vs Disease inheritance presets
    await page.getByRole('button', { name: 'One parent has Trait, one does not (HbAS + HbAA)' }).click();
    await expect(page.locator('.aw-outcomes-grid')).toContainText('50%');

    // 3. Screening expand button & AI disclaimer
    await page.getByRole('button', { name: 'Learn About Screening' }).click();
    await expect(page.locator('#early-screening')).toContainText('experimental screening support aid only');

    // 4. Myth vs Fact toggle
    const firstMyth = page.getByRole('button', { name: /Sickle cell disease is contagious/i });
    await firstMyth.click();
    await expect(firstMyth).toHaveAttribute('aria-expanded', 'true');
    await expect(firstMyth).toContainText('It is an inherited genetic condition.');

    // 5. FAQ accordion
    const secondFaq = page.getByRole('button', { name: 'Is sickle cell disease hereditary?' });
    await secondFaq.click();
    await expect(secondFaq).toHaveAttribute('aria-expanded', 'true');

    // 6. Resource Center real PDF check (no fake links)
    const pdfHref = await page.getByRole('link', { name: 'View Sample Lab Report Format (PDF)' }).getAttribute('href');
    const pdfResp = await page.request.get(pdfHref);
    expect(pdfResp.status()).toBe(200);

    // 7. English <-> Telugu switching
    await page.locator('.aw-top-actions select').selectOption('te');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('సికిల్ సెల్ గురించి తెలుసుకోండి');
    await page.locator('.aw-top-actions select').selectOption('en');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Know Sickle Cell. Protect Your Future.');

    expect(errors).toEqual([]);
  });

  test('responsive layout on mobile without overflow', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/awareness', { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Know Sickle Cell. Protect Your Future.');

    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(mobileOverflow).toBeLessThanOrEqual(2);

    // Verify Language selector works cleanly on mobile header too
    await page.locator('.aw-top-actions select').selectOption('te');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('సికిల్ సెల్ గురించి తెలుసుకోండి');

    expect(errors).toEqual([]);
  });
});
