import { test, expect, type Page } from '@playwright/test';

async function addPart(page: Page, name: string, expr: string, qty: number) {
  await page.getByLabel('Denumire reper').fill(name);
  await page.getByRole('button', { name: 'Lungime', exact: true }).click();
  await page.getByLabel('Expresie lungime').fill(expr);
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  const qtyInput = page.getByRole('textbox', { name: 'Cantitate', exact: true });
  await qtyInput.fill(String(qty));
  await page.getByRole('button', { name: 'Adaugă', exact: true }).click();
  await expect(page.getByRole('button', { name: `Editează ${name}` }).first()).toBeVisible();
}

test('create project, add parts, connect demo device, home and execute cuts without confirmation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?demo#/projects');

  // create project
  await page.getByRole('button', { name: 'Proiect nou' }).first().click();
  await page.getByLabel('Denumire proiect').fill('Dulap test E2E');
  await page.getByLabel('Client').fill('Client E2E');
  await page.getByRole('button', { name: 'Creează' }).click();
  await expect(page.getByRole('heading', { name: 'Dulap test E2E' })).toBeVisible();

  // add parts (expression entry)
  await addPart(page, 'Raft', '600-2*18', 2);
  await addPart(page, 'Lateral', '720', 1);
  const table = page.getByRole('table', { name: 'Listă de debitare' });
  await expect(table).toContainText('564');
  await expect(table).toContainText('720');

  // device: demo connection + homing
  await page.getByRole('link', { name: 'Dispozitiv' }).click();
  await expect(page.getByText('Conectat', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Referențiere', exact: true }).first().click();
  await expect(page.locator('.state-chip')).toHaveText('Pregătit', { timeout: 20_000 });

  // execute
  await page.getByRole('link', { name: 'Proiecte' }).click();
  await page.getByRole('link', { name: 'Dulap test E2E' }).click();
  await page.getByRole('button', { name: 'Debitează' }).click();
  await expect(page.getByText('Piesa 1/2')).toBeVisible();
  // long to short: Lateral 720 first
  await expect(page.getByTestId('target')).toContainText('720');

  // MUTĂ pornește imediat (fără confirmare, implicit)
  await page.getByRole('button', { name: 'MUTĂ' }).click();
  await expect(page.getByText('Poziționat — puteți tăia')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('live-pos')).toHaveText('720');
  await page.getByRole('button', { name: 'Tăiat' }).click();

  // auto-advance to Raft 564, never moves by itself
  await expect(page.getByText('Piesa 2/2')).toBeVisible();
  await expect(page.getByTestId('target')).toContainText('564');
  await expect(page.getByTestId('live-pos')).toHaveText('720');
  await page.getByRole('button', { name: 'MUTĂ' }).click();
  await expect(page.getByText('Poziționat — puteți tăia')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('live-pos')).toHaveText('564');
  await page.getByRole('button', { name: 'Tăiat' }).click();
  await page.getByRole('button', { name: 'Tăiat' }).click();

  await expect(page.getByRole('heading', { name: 'Proiect finalizat!' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('refuses to move before homing and shows the error', async ({ page }) => {
  await page.goto('/?demo#/manual');
  await expect(page.getByText('Opritorul trebuie referențiat înainte de prima mișcare.')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'MERGI', exact: true })).toBeDisabled();
});

test('manual: keypad is on screen, GO moves straight away, next key starts a new value', async ({ page }) => {
  await page.goto('/?demo#/device');
  await expect(page.locator('.state-chip')).toHaveClass(/st-needsHoming/, { timeout: 10_000 });
  await page.getByRole('button', { name: 'Referențiere', exact: true }).first().click();
  await expect(page.locator('.state-chip')).toHaveText('Pregătit', { timeout: 20_000 });
  await page.getByRole('link', { name: 'Manual' }).click();
  const pad = page.locator('.numpad-keys');
  const key = (k: string) => pad.getByRole('button', { name: k, exact: true }).click();
  for (const k of ['7', '4', '2']) await key(k);
  await pad.getByRole('button', { name: 'virgulă zecimală' }).click();
  await key('5');
  await page.getByRole('button', { name: 'MERGI', exact: true }).click();
  await expect(page.getByTestId('manual-pos')).toHaveText(/^742,5 ?mm/, { timeout: 15_000 });
  await expect(page.locator('.confirm-box')).toHaveCount(0);
  // următoarea tastă începe o cotă nouă, fără ștergere
  for (const k of ['3', '0', '0']) await key(k);
  await expect(page.getByLabel('Expresie lungime')).toHaveValue('300');
  await page.getByRole('button', { name: 'MERGI', exact: true }).click();
  await expect(page.getByTestId('manual-pos')).toHaveText(/^300 ?mm/, { timeout: 15_000 });
});

test('english toggle switches the UI language', async ({ page }) => {
  await page.goto('/?demo#/settings');
  await page.getByRole('radio', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByRole('link', { name: 'Projects' }).click();
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
});

test('phone: every part row shows its edit and delete actions inside the screen', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto('/?demo#/projects');
  await page.getByRole('button', { name: 'Încarcă exemplu' }).click();
  await expect(page.getByRole('heading', { name: 'Corp bucătărie 60' })).toBeVisible();
  const deletes = page.getByRole('button', { name: /^Șterge / });
  const n = await deletes.count();
  expect(n).toBeGreaterThan(3);
  for (let i = 0; i < n; i++) {
    const del = await deletes.nth(i).boundingBox();
    const edit = await page.locator('.parts-table .c-act').nth(i).getByRole('button').first().boundingBox();
    expect(del && del.x >= 0 && del.x + del.width <= 390).toBe(true);
    expect(edit && edit.x + edit.width <= 390).toBe(true);
  }
  // no horizontal scrolling of the list
  const wrap = await page.locator('.table-wrap').first().evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(wrap).toBeLessThanOrEqual(1);
  await ctx.close();
});

test('plain http (no secure context): no service worker, no install button, no console errors', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(m.text()));
  await page.addInitScript(() => {
    // what a browser exposes on http://192.168.4.1
    Object.defineProperty(window, 'isSecureContext', { value: false });
    Object.defineProperty(Navigator.prototype, 'serviceWorker', { get: () => undefined, configurable: true });
  });
  await page.goto('/?demo#/settings');
  await expect(page.getByRole('heading', { name: 'Setări' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Instalează aplicația' })).toHaveCount(0);
  await expect(page.getByText(/Instalarea offline necesită HTTPS/)).toBeVisible();
  await page.waitForTimeout(500);
  expect(problems).toEqual([]);
});

test('software E-STOP (hold) is separate from STOP; reason shown; safety log readable', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?demo#/device');
  await expect(page.locator('.state-chip')).toHaveText('Necesită referențiere');
  await page.getByRole('button', { name: 'Referențiere', exact: true }).first().click();
  await expect(page.locator('.state-chip')).toHaveText('Pregătit', { timeout: 20_000 });
  // a tap is not enough
  const soft = page.getByTestId('soft-estop');
  await soft.click();
  await page.waitForTimeout(800);
  await expect(page.locator('.state-chip')).toHaveText('Pregătit');
  // press and hold
  const box = (await soft.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(900);
  await page.mouse.up();
  await expect(page.locator('.state-chip')).toHaveText('E-STOP');
  await expect(page.getByTestId('device-reason')).toHaveText('E-STOP software');
  await page.getByRole('button', { name: 'Citește jurnalul' }).click();
  await expect(page.getByTestId('safety-log')).toContainText('estop');
  await page.getByRole('button', { name: 'Resetează' }).first().click();
  await expect(page.locator('.state-chip')).toHaveText('Pregătit'); // software E-STOP while idle keeps the reference
  expect(errors).toEqual([]);
});
