import { test, expect } from '@playwright/test';

test('real C59 scenarios preserve facts, shares and cross-branch effects across all period grains', async ({
  page,
}) => {
  test.setTimeout(240000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('tests/fixtures/analytics.html');
  const periods = await page.evaluate(() => window.checkProfitSensitivity());
  expect(
    periods.every((p) => p.issues.length === 0),
    JSON.stringify(periods),
  ).toBe(true);
  const card = page.locator('#sensitivity');
  await expect(card.locator('tbody tr')).toHaveCount(periods.at(-1).count);
  expect(await card.locator('thead th').allTextContents()).toEqual([
    'Метрика',
    'Эффект, ₽',
    'Эффект, %',
    'Сценарий метрики',
    'Факт метрики',
    'Изменение метрики, %',
  ]);
  expect(await card.locator('tbody tr td:first-child').allTextContents()).toEqual(
    periods.at(-1).labels,
  );
  await expect(card.locator('.hierarchy-toggle')).toHaveCount(0);
  await expect(card.locator('tfoot')).toHaveCount(0);
  await expect(card.locator('tbody td[data-sign="positive"]').first()).toBeVisible();
  await expect(card.locator('tbody td.cell-bar').first()).toBeVisible();
  const original = await card.locator('tbody tr').allTextContents();
  const field = card.getByRole('button', { name: 'Эффект, ₽', exact: true });
  await field.click();
  await expect(card.locator('th[aria-sort="ascending"]')).toContainText('Эффект, ₽');
  const ascending = await card.locator('tbody tr td:first-child').allTextContents();
  expect(ascending).not.toEqual(periods.at(-1).labels);
  await field.click();
  await expect(card.locator('th[aria-sort="descending"]')).toContainText('Эффект, ₽');
  expect(await card.locator('tbody tr td:first-child').allTextContents()).toEqual(
    periods.at(-1).labels,
  );
  await card.getByRole('searchbox').fill('Monthly Paid Month Share within PL2');
  await expect(card.locator('tbody tr')).toHaveCount(1);
  await expect(card.locator('tbody tr')).toContainText('Monthly Paid Month Share within PL2');
  await card.getByRole('searchbox').fill('');
  await card.getByText('Столбцы', { exact: true }).click();
  await card.getByLabel('Статус', { exact: true }).check();
  await expect(card.locator('thead th')).toHaveCount(7);
  await card.getByText('Столбцы', { exact: true }).click();
  await page.evaluate(() =>
    window.sensitivity.filters.set({ periodFrom: '2025-01', periodTo: '2025-03' }),
  );
  await expect.poll(() => card.locator('tbody tr').allTextContents()).not.toEqual(original);
  const count = periods[1].count;
  await expect(card.locator('tbody tr')).toHaveCount(count);
  await expect
    .poll(() =>
      page.evaluate(
        () => window.sensitivity.manager.sessions.get('sensitivity').rows?.[0].baseline_profit,
      ),
    )
    .toBe(periods[1].profit);
  await page.screenshot({ path: 'test-results/sensitivity-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await expect(card.locator('table')).toBeVisible();
  await expect(card.locator('thead th').first()).toHaveClass(/pinned/);
  expect(
    await card.locator('.analytics-scroll').evaluate((el) => el.scrollWidth > el.clientWidth),
  ).toBe(true);
  await page.screenshot({ path: 'test-results/sensitivity-mobile.png' });
  expect(errors).toEqual([]);
});
