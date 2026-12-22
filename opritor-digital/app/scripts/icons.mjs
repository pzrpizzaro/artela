// Render public/icon.svg to PNG icons with headless Chromium (one-off).
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const svg = readFileSync(new URL('../public/icon.svg', import.meta.url), 'utf8');
const b = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
for (const s of [192, 512]) {
  const p = await b.newPage({ viewport: { width: s, height: s } });
  await p.setContent(`<html><body style="margin:0;background:#0b0e13">${svg.replace('<svg ', `<svg width="${s}" height="${s}" `).replace('rx="11"', 'rx="0"')}</body></html>`);
  await p.screenshot({ path: new URL(`../public/icon-${s}.png`, import.meta.url).pathname, omitBackground: false });
}
await b.close();
