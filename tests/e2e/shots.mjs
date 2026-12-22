import { chromium } from 'playwright-core';
const PW = process.env.PW, BASE = 'https://p7.axcamp.com';
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true });
const out = [];
async function as(user, pages) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'ko-KR' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  if (user) {
    await page.getByRole('button', { name: '로그인' }).first().click();
    await page.fill('#lu', user); await page.fill('#lp', PW);
    await page.locator('.loginpop form button').click();
    await page.waitForSelector('.userchip', { timeout: 10000 });
  }
  for (const p of pages) {
    await page.goto(BASE + p, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    const name = `${user ?? 'anon'}${p.replace(/\//g, '_')}`;
    await page.screenshot({ path: `${name}.png`, fullPage: false });
    const h1 = await page.locator('h1').first().textContent().catch(() => '');
    const rows = await page.locator('.md .item, tbody tr, .card').count();
    out.push(`${name.padEnd(40)} h1="${(h1 ?? '').trim().slice(0, 40)}" items=${rows} errs=${errs.length}`);
  }
  if (errs.length) out.push('  console: ' + errs.slice(0, 3).join(' | '));
  await ctx.close();
}
await as(null, ['/']);
await as('learner1', ['/', '/play']);
await as('instructor', ['/admin/stats', '/admin/crisis']);
await as('researcher', ['/admin/validate', '/admin/export', '/admin/scenes/review']);
await as('writer', ['/admin/scenes/write']);
await as('itadmin', ['/admin/install']);
await as('operator', ['/admin/users']);
console.log(out.join('\n'));
await browser.close();
