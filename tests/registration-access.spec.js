import {test,expect} from '@playwright/test';

for(const roleId of ['asha','doctor','lab','phc','admin']) {
  test(`workspace registration is ASHA-only for ${roleId}`,async({page})=>{
    await page.addInitScript(roleId=>sessionStorage.setItem('manyam-demo-session',JSON.stringify({roleId,expiresAt:Date.now()+900000})),roleId);
    await page.goto('/#/dashboard');
    const allowed=roleId==='asha';
    await expect(page.locator('.sidebar a[href="#/registration"]')).toHaveCount(allowed?1:0);
    await expect(page.locator('.page a[href="#/registration"]')).toHaveCount(allowed?1:0);
    await page.goto('/');
    await expect(page.locator('a[href="#/registration"]')).toHaveCount(allowed?1:0);
    await page.goto('/#/health-card');
    await expect(page.locator('.community-page a[href="#/registration"]')).toHaveCount(allowed?1:0);
    await page.goto('/#/registration');
    if(allowed) {
      await expect(page.getByRole('button',{name:'Upload Aadhaar image',exact:true})).toBeVisible();
      await page.reload();
      await expect(page.getByRole('button',{name:'Upload Aadhaar image',exact:true})).toBeVisible();
    } else {
      await expect(page.getByRole('heading',{name:'This page isn’t available to your role.'})).toBeVisible();
      await expect(page.getByLabel('Patient name',{exact:true})).toHaveCount(0);
    }
  });
}

test('anonymous visitors have no workspace registration link and must sign in',async({page})=>{
  await page.goto('/');
  await expect(page.locator('a[href="#/registration"]')).toHaveCount(0);
  await page.goto('/#/registration');
  await expect(page).toHaveURL(/#\/login\/asha$/);
  await expect(page.getByLabel('Patient name',{exact:true})).toHaveCount(0);
});
