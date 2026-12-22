import { test, expect, type Page } from '@playwright/test';

const DIR = 'docs/screenshots';
const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 1280, height: 800 },
];

async function shot(page: Page, vp: string, name: string, fullPage = false, keepScroll = false) {
  if (!keepScroll) await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${DIR}/${vp}-${name}.png`, fullPage });
}

for (const vp of VIEWPORTS) {
  test(`screenshots ${vp.name}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.name === 'phone' ? 2 : 1 });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto('/?demo#/projects');
    await expect(page.getByText('Niciun proiect încă')).toBeVisible();
    await shot(page, vp.name, '00-welcome');
    await page.getByRole('button', { name: 'Încarcă exemplu' }).click();
    await expect(page.getByRole('heading', { name: 'Corp bucătărie 60' })).toBeVisible();
    const projectUrl = page.url();
    await expect(page.locator('.toast')).toHaveCount(0, { timeout: 6000 });
    await shot(page, vp.name, '02-project-parts');
    await page.getByRole('button', { name: 'Lungime', exact: true }).click();
    await page.getByLabel('Expresie lungime').fill('600-2*18');
    await shot(page, vp.name, '03-numpad');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Editează Raft' }).first().click();
    await shot(page, vp.name, '03b-part-editor');
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Optimizare' }).click();
    await expect(page.getByText('Bare folosite')).toBeVisible();
    await shot(page, vp.name, '04-optimize');
    await page.getByRole('tab', { name: 'Detalii' }).click();
    await shot(page, vp.name, '05-details');
    await page.goto('/?demo#/projects');
    await page.getByRole('button', { name: 'Proiect nou' }).first().click();
    await page.getByLabel('Denumire proiect').fill('Bibliotecă living');
    await page.getByLabel('Client').fill('Ionescu');
    await page.getByRole('button', { name: 'Creează' }).click();
    await page.goto('/?demo#/projects');
    await shot(page, vp.name, '01-projects');

    // device + homing
    await page.goto('/?demo#/device');
    await expect(page.getByText('Conectat', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Referențiere', exact: true }).first().click();
    await expect(page.locator('.state-chip')).toHaveText('Pregătit', { timeout: 20_000 });
    await shot(page, vp.name, '09-device');

    // execution
    await page.goto(projectUrl.replace('/project/', '/execute/'));
    await expect(page.getByText('Piesa 1/6')).toBeVisible();
    await shot(page, vp.name, '06-execute-ready');
    await page.getByRole('button', { name: 'MUTĂ' }).click();
    await expect(page.getByText('Apăsați CONFIRM pe dispozitiv')).toBeVisible();
    await shot(page, vp.name, '07-execute-confirm');
    await page.getByRole('button', { name: 'Confirmă din aplicație' }).click();
    await expect(page.getByText('Poziționat — puteți tăia')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Tăiat' }).click();
    await shot(page, vp.name, '08-execute-arrived');

    // manual
    await page.goto('/?demo#/manual');
    await expect(page.getByTestId('manual-pos')).toBeVisible();
    await shot(page, vp.name, '10-manual');

    await page.goto('/?demo#/device/calibrate');
    await expect(page.getByRole('radio', { name: 'Dreapta pânzei' })).toBeVisible();
    await shot(page, vp.name, '11-calibrate');
    await page.getByRole('button', { name: 'Aplică și continuă' }).click();
    await page.getByRole('button', { name: 'Da, corect' }).click();
    await shot(page, vp.name, '11b-calibrate-direction');
    await page.goto('/?demo#/settings/saws');
    await expect(page.getByRole('heading', { name: 'Profiluri fierăstrău' })).toBeVisible();
    await shot(page, vp.name, '21-saws');
    await page.goto('/?demo#/device/config');
    await expect(page.getByRole('heading', { name: 'Mișcare' })).toBeVisible();
    await shot(page, vp.name, '12-config');
    await page.goto('/?demo#/device/license');
    await shot(page, vp.name, '13-license');
    await page.goto('/?demo#/settings');
    await shot(page, vp.name, '14-settings');
    await page.goto('/?demo#/settings/blades');
    await shot(page, vp.name, '15-blades');
    // English execution screen (longer labels)
    await page.goto('/?demo#/settings');
    await page.getByRole('radio', { name: 'English' }).click();
    await page.goto(projectUrl.replace('/project/', '/execute/'));
    await shot(page, vp.name, '22-execute-en');
    await page.goto('/?demo#/manual');
    await shot(page, vp.name, '23-manual-en');
    await page.goto('/?demo#/settings');
    await page.getByRole('radio', { name: 'Română' }).click();
    await page.goto('/?demo#/stats');
    await shot(page, vp.name, '16-stats');
    await page.goto(projectUrl.replace('/project/', '/print/'));
    await shot(page, vp.name, '17-print');
    await page.goto(projectUrl.replace('/project/', '/labels/'));
    await shot(page, vp.name, '18-labels');

    // light theme execution view
    await page.goto('/?demo#/settings');
    await page.getByRole('radio', { name: 'Luminoasă' }).click();
    await page.goto(projectUrl.replace('/project/', '/execute/'));
    await shot(page, vp.name, '19-execute-light');
    await page.goto('/?demo#/settings');
    await page.getByRole('radio', { name: 'Contrast mare' }).click();
    await page.goto(projectUrl.replace('/project/', '/execute/'));
    await shot(page, vp.name, '20-execute-contrast');
    expect(errors).toEqual([]);
    await ctx.close();
  });
}
