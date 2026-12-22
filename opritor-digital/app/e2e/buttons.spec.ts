import { test, expect, type Page } from '@playwright/test';

/**
 * Button / control audit: on every main screen, in Romanian and English, every visible
 * button-like control must show its whole label (no overflow / clipping), lie fully inside
 * the viewport horizontally, and not overlap any other control.
 */
const VIEWPORTS = [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];
const LANGS = ['ro', 'en'] as const;

interface Problem {
  screen: string;
  kind: string;
  el: string;
  detail: string;
}

async function audit(page: Page, screen: string): Promise<Problem[]> {
  // compare controls in their resting layout (content scrolled under the sticky top bar is fine)
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  return page.evaluate((screenName) => {
    const out: { screen: string; kind: string; el: string; detail: string }[] = [];
    const sel = 'button, [role=button], [role=radio], [role=tab], a.btn';
    const vw = document.documentElement.clientWidth;
    const all = Array.from(document.querySelectorAll<HTMLElement>(sel)).filter((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    });
    const name = (el: HTMLElement) => `${el.tagName.toLowerCase()}.${(el.className || '').toString().trim().replace(/\s+/g, '.')} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)}"`;
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth + 1) out.push({ screen: screenName, kind: 'overflow-x', el: name(el), detail: `${el.scrollWidth} > ${el.clientWidth}` });
      if (el.scrollHeight > el.clientHeight + 1) out.push({ screen: screenName, kind: 'overflow-y', el: name(el), detail: `${el.scrollHeight} > ${el.clientHeight}` });
      // children (label spans) clipped by the button box
      for (const c of Array.from(el.querySelectorAll<HTMLElement>('span, b, small, svg'))) {
        const cr = c.getBoundingClientRect();
        if (cr.width === 0 || cr.height === 0) continue;
        if (cr.left < r.left - 1 || cr.right > r.right + 1 || cr.top < r.top - 1 || cr.bottom > r.bottom + 1) {
          out.push({ screen: screenName, kind: 'child-outside', el: name(el), detail: `${c.tagName} ${Math.round(cr.left)}..${Math.round(cr.right)} in ${Math.round(r.left)}..${Math.round(r.right)}` });
          break;
        }
      }
      if (r.left < -0.5 || r.right > vw + 0.5) out.push({ screen: screenName, kind: 'off-screen', el: name(el), detail: `${Math.round(r.left)}..${Math.round(r.right)} / ${vw}` });
    }
    // text (titluri, paragrafe) care nu e în buton nu are voie să fie acoperit de un buton
    const texts = Array.from(document.querySelectorAll<HTMLElement>('p, b, h1, h2, h3, h4, label, .small')).filter((t) => {
      if (t.closest(sel)) return false;
      const r = t.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (t.textContent || '').trim().length > 0;
    });
    for (const t of texts) {
      // zona reală a literelor (rândurile de text), nu cutia elementului
      const range = document.createRange();
      range.selectNodeContents(t);
      const lines = Array.from(range.getClientRects()).filter((q) => q.width > 0 && q.height > 0);
      for (const b of all) {
        if (b.contains(t) || t.contains(b)) continue;
        const rb = b.getBoundingClientRect();
        const hit = lines.find((rt) => Math.min(rt.right, rb.right) - Math.max(rt.left, rb.left) > 2 && Math.min(rt.bottom, rb.bottom) - Math.max(rt.top, rb.top) > 2);
        const rt = hit;
        const w = rt ? Math.min(rt.right, rb.right) - Math.max(rt.left, rb.left) : 0;
        const h = rt ? Math.min(rt.bottom, rb.bottom) - Math.max(rt.top, rb.top) : 0;
        if (hit) {
          out.push({ screen: screenName, kind: 'covers-text', el: name(b), detail: `over text "${(t.textContent || '').trim().slice(0, 30)}" (${Math.round(w)}×${Math.round(h)})` });
          break;
        }
      }
    }
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        if (a.contains(b) || b.contains(a)) continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (w > 1 && h > 1) out.push({ screen: screenName, kind: 'overlap', el: name(a), detail: `with ${name(b)} (${Math.round(w)}×${Math.round(h)})` });
      }
    }
    return out;
  }, screen);
}

for (const vp of VIEWPORTS) {
  for (const lang of LANGS) {
    test(`controls fit at ${vp.width}px (${lang})`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: vp });
      const page = await ctx.newPage();
      const problems: Problem[] = [];
      const check = async (s: string) => problems.push(...(await audit(page, s)));

      await page.goto('/?demo#/settings');
      if (lang === 'en') await page.getByRole('radio', { name: 'English' }).click();
      await check('settings');
      const L = (ro: string, en: string) => (lang === 'ro' ? ro : en);

      await page.goto('/?demo#/projects');
      await check('projects-empty');
      await page.getByRole('button', { name: L('Încarcă exemplu', 'Load sample') }).click();
      await expect(page.getByRole('heading', { name: 'Corp bucătărie 60' })).toBeVisible();
      await page.waitForURL(/\/project\//);
      const projectUrl = page.url();
      await expect(page.locator('.toast')).toHaveCount(0, { timeout: 6000 });
      await check('project-parts');
      await page.getByRole('tab', { name: L('Optimizare', 'Optimize') }).click();
      await check('project-optimize');
      await page.getByRole('tab', { name: L('Detalii', 'Details') }).click();
      await check('project-details');
      await page.goto('/?demo#/projects');
      await check('projects');

      await page.goto('/?demo#/device');
      await check('device-unhomed');
      await page.getByRole('button', { name: L('Referențiere', 'Home'), exact: true }).first().click();
      await expect(page.locator('.state-chip')).toHaveText(L('Pregătit', 'Ready'), { timeout: 20_000 });
      await check('device');

      await page.goto(projectUrl.replace('/project/', '/execute/'));
      await expect(page.getByTestId('target')).toBeVisible();
      await check('execute-ready');
      await page.getByRole('button', { name: lang === 'ro' ? /^MUTĂ/ : /^MOVE/ }).click();
      await expect(page.locator('.confirm-box')).toBeVisible();
      await check('execute-confirm');
      await page.locator('.exec-actions .btn-warn').click();
      await expect(page.locator('.arrived-box')).toBeVisible({ timeout: 15_000 });
      await check('execute-arrived');

      await page.goto('/?demo#/manual');
      await expect(page.getByTestId('manual-pos')).toBeVisible();
      await check('manual');
      // starea „Apăsați CONFIRM” pe ecranul Manual (mutare spre o cotă favorită)
      await page.locator('.fav-btn').nth(1).click();
      await expect(page.locator('.confirm-box')).toBeVisible();
      await check('manual-confirm');
      await page.locator('.confirm-box .btn').last().click();
      await expect(page.locator('.confirm-box')).toHaveCount(0, { timeout: 5000 });
      await page.getByRole('button', { name: L('Editează', 'Edit'), exact: true }).click();
      await check('manual-edit-favourites');

      await page.goto('/?demo#/device/calibrate');
      await check('calibrate-mount');
      await page.getByRole('button', { name: L('Aplică și continuă', 'Apply and continue') }).click();
      await check('calibrate-direction');
      await page.goto('/?demo#/device/config');
      await check('config');
      await page.goto('/?demo#/device/license');
      await check('license');
      await page.goto('/?demo#/settings/blades');
      await check('blades');
      await page.goto('/?demo#/settings/saws');
      await check('saws');
      await page.goto('/?demo#/stats');
      await check('stats');

      const report = problems.map((p) => `[${p.screen}] ${p.kind}: ${p.el} — ${p.detail}`).join('\n');
      expect(report, report).toBe('');
      await ctx.close();
    });
  }
}
