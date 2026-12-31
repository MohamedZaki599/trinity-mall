import { test, expect, type Page } from '@playwright/test';
import { Pool } from 'pg';
import { assertLeadTestEnvironment, leadTestAppUrl, leadTestDatabase } from '../../src/lib/lead-test-config.mjs';

// Capture the actual application's fbq calls; never contact Meta during local tests.
async function events(page: Page) {
  return page.evaluate(() => (window as unknown as { pixelCalls?: unknown[][] }).pixelCalls ?? []);
}
test.beforeEach(async ({ context }) => {
  assertLeadTestEnvironment();
  await context.addInitScript(() => localStorage.setItem('trinity-locale','en'));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.href === 'https://connect.facebook.net/en_US/fbevents.js') {
      await route.fulfill({contentType:'application/javascript',body:`window.pixelCalls = window.fbq.queue.slice(); window.fbq.callMethod = (...args) => window.pixelCalls.push(args);`});
    } else if (url.origin === leadTestAppUrl) await route.continue();
    else throw new Error('Unexpected external tracking request');
  });
});
async function allow(page: Page) {
  await page.goto('/contact');
  await page.getByRole('button',{name:'السماح بالتتبع',exact:true}).click();
  await expect.poll(() => events(page)).toContainEqual(['track','PageView']);
}
test('consent defaults off, decline stays off, consent can be withdrawn', async ({page}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/contact');
  expect(await page.evaluate(()=>typeof window.fbq)).toBe('undefined');
  expect(await page.locator('script[src*="facebook"]').count()).toBe(0);
  const banner = page.locator('.meta-consent-banner');
  await expect(banner).toBeInViewport();
  const buttons = banner.locator('.meta-consent-choice');
  await expect(buttons).toHaveCount(2);
  const widths = await buttons.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().width));
  expect(Math.abs(widths[0] - widths[1])).toBeLessThan(1);
  const overlapsWhatsApp = await page.evaluate(() => {
    const bannerRect = document.querySelector('.meta-consent-banner')!.getBoundingClientRect();
    const whatsappRect = document.querySelector('.floating-whatsapp')!.getBoundingClientRect();
    return bannerRect.left < whatsappRect.right && bannerRect.right > whatsappRect.left
      && bannerRect.top < whatsappRect.bottom && bannerRect.bottom > whatsappRect.top;
  });
  expect(overlapsWhatsApp).toBe(false);
  await page.getByRole('button',{name:'رفض التتبع',exact:true}).click();
  await page.reload();
  expect(await page.evaluate(()=>typeof window.fbq)).toBe('undefined');
  await page.getByRole('button',{name:'تفضيلات التتبع',exact:true}).click();
  await page.getByRole('button',{name:'السماح بالتتبع',exact:true}).click();
  await expect.poll(()=>events(page)).toContainEqual(['track','PageView']);
  await page.getByRole('button',{name:'تفضيلات التتبع',exact:true}).click();
  await expect(page.getByRole('button',{name:'رفض التتبع',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>typeof window.fbq)).toBe('undefined');
});
test('public page and legitimate contacts track; CRM gets a fresh tracker-free document', async ({page}) => {
  await allow(page);
  await page.evaluate(()=>{
    for(const href of ['tel:+201000000000','https://wa.me/201000000000','https://example.invalid/wa.me/123']) {
      const a=document.createElement('a'); a.href=href; a.textContent='Synthetic';
      a.addEventListener('click',event=>event.preventDefault());document.body.appendChild(a);a.click();a.remove();
    }
  });
  expect((await events(page)).filter(c=>c[0]==='track' && c[1]==='Contact')).toHaveLength(2);
  await page.getByRole('link',{name:'تواصل معنا',exact:true}).first().click();
  expect((await events(page)).filter(c=>c[0]==='track' && c[1]==='PageView')).toHaveLength(1);
  await page.getByRole('link',{name:'استكشف المساحات',exact:true}).first().click();
  await expect(page).toHaveURL(/\/units$/);
  await expect.poll(async () => (await events(page)).filter(c=>c[0]==='track' && c[1]==='PageView').length).toBe(2);
  await page.goto('/admin/login');
  expect(await page.evaluate(()=>typeof window.fbq)).toBe('undefined');
  expect(await page.locator('script[src*="facebook"]').count()).toBe(0);
  expect(await page.locator('img[src*="facebook"]').count()).toBe(0);
  await page.goto('/contact');
  await expect.poll(()=>events(page)).toContainEqual(['track','PageView']);
});
test('Lead tracks only a newly committed valid enquiry, never validation, honeypot or replay', async ({page,context}) => {
  const pool=new Pool(leadTestDatabase);
  try {
    await context.setExtraHTTPHeaders({'x-forwarded-for':'192.0.2.230'});
    await pool.query("delete from rate_limit_buckets");
    await allow(page);
    const form=page.locator('form.enquiry-form');
    await form.locator('[name="name"]').fill('Synthetic pixel lead');
    await form.locator('[name="phone"]').fill('01012345888');
    await form.locator('[name="category"]').selectOption('buy');
    await form.locator('[name="consent"]').check();
    const operation=await form.locator('[name="operation_id"]').inputValue();
    const timestamp=Number(await form.locator('[name="rendered_at"]').inputValue());
    await expect.poll(()=>Date.now()-timestamp).toBeGreaterThan(2000);
    await form.locator('[name="phone"]').fill('bad');
    await form.evaluate(f=>{(f as HTMLFormElement).noValidate=true;});
    await form.getByRole('button',{name:'أرسل الاستفسار',exact:true}).click();
    await expect(form.locator('[name="phone"]')).toHaveAttribute('aria-invalid','true');
    expect((await events(page)).filter(c=>c[1]==='Lead')).toHaveLength(0);
    await form.locator('[name="phone"]').fill('01012345888');
    await form.getByRole('button',{name:'أرسل الاستفسار',exact:true}).click();
    await expect.poll(()=>events(page)).toContainEqual(['track','Lead']);
    expect((await pool.query('select 1 from enquiries where submission_operation_id=$1',[operation])).rowCount).toBe(1);
    expect((await events(page)).filter(c=>c[1]==='Lead')).toEqual([['track','Lead']]);
    for (const honeypot of [false,true]) {
      await page.goto('/contact');
      await expect.poll(()=>events(page)).toContainEqual(['track','PageView']);
      await form.locator('[name="name"]').fill('Synthetic pixel lead');
      await form.locator('[name="phone"]').fill('01012345888');
      await form.locator('[name="category"]').selectOption('buy');
      await form.locator('[name="consent"]').check();
      await form.locator('[name="operation_id"]').evaluate((e,v)=>{(e as HTMLInputElement).value=v;},operation);
      if(honeypot) await form.locator('[name="company_website"]').evaluate(e=>{(e as HTMLInputElement).value='bot';});
      const rendered=Number(await form.locator('[name="rendered_at"]').inputValue());
      await expect.poll(()=>Date.now()-rendered).toBeGreaterThan(2000);
      await form.getByRole('button',{name:'أرسل الاستفسار',exact:true}).click();
      await expect(page.getByRole('status')).toContainText('تم استلام استفسارك');
      expect((await events(page)).filter(c=>c[1]==='Lead')).toHaveLength(0);
    }
  } finally { await pool.end(); }
});
