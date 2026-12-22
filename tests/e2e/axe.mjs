import { chromium } from 'playwright-core';
import fs from 'node:fs';
const axe = fs.readFileSync(new URL('./node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const PW = process.env.PW, BASE = 'https://p7.axcamp.com';
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true });
async function check(user, paths) {
  const ctx = await browser.newContext({ viewport: { width: Number(process.env.VW || 1360), height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  if (user) { await page.getByRole('button', { name: '로그인' }).first().click(); await page.fill('#lu', user); await page.fill('#lp', PW); await page.locator('.loginpop form button').click(); await page.waitForSelector('.userchip'); }
  for (const p of paths) {
    await page.goto(BASE + p, { waitUntil: 'networkidle' }); await page.waitForTimeout(400);
    await page.addScriptTag({ content: axe });
    const r = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, t: v.nodes[0]?.target?.join(' ') })));
    console.log(`${(user ?? 'anon').padEnd(10)} ${p.padEnd(22)} 위반 ${r.length}`, r.length ? JSON.stringify(r) : '');
  }
  await ctx.close();
}
await check(null, ['/']);
await check('learner1', ['/play', '/review/' + (process.env.RID || '1')]);
await check('instructor', ['/admin/stats', '/admin/crisis']);
await check('researcher', ['/admin/validate', '/admin/export', '/admin/scenes/review']);
await check('writer', ['/admin/scenes/write']);
await check('itadmin', ['/admin/install']);
await check('operator', ['/admin/users']);
await browser.close();
