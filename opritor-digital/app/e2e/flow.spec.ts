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

test('create project, add parts, connect demo device, home and execute cuts with confirm', async ({ page }) => {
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

  // move -> requires confirmation; confirm with the (simulated) physical button
  await page.getByRole('button', { name: 'MUTĂ' }).click();
  await expect(page.getByText('Apăsați CONFIRM pe dispozitiv')).toBeVisible();
  await page.getByRole('link', { name: 'Dispozitiv' }).click();
  await page.getByRole('button', { name: 'Buton CONFIRM simulat' }).click();
  await page.getByRole('link', { name: 'Debitare' }).click();
  await expect(page.getByText('Poziționat — puteți tăia')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('live-pos')).toHaveText('720');
  await page.getByRole('button', { name: 'Tăiat' }).click();

  // auto-advance to Raft 564, never moves by itself
  await expect(page.getByText('Piesa 2/2')).toBeVisible();
  await expect(page.getByTestId('target')).toContainText('564');
  await expect(page.getByTestId('live-pos')).toHaveText('720');
  await page.getByRole('button', { name: 'MUTĂ' }).click();
  await expect(page.getByText('Apăsați CONFIRM pe dispozitiv')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmă din aplicație' }).click();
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
  await expect(page.getByRole('button', { name: 'Mergi la cotă', exact: true })).toBeDisabled();
});

test('english toggle switches the UI language', async ({ page }) => {
  await page.goto('/?demo#/settings');
  await page.getByRole('radio', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByRole('link', { name: 'Projects' }).click();
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
});
