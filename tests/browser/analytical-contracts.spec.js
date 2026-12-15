import { test, expect } from '@playwright/test';
async function ready(page) {
  await page.goto('./tests/fixtures/analytics.html');
  await expect(page.locator('.widget-overlay:visible')).toHaveCount(0);
  await expect(page.locator('#stack canvas')).toHaveCount(1);
  await expect(page.locator('#table tbody tr')).toHaveCount(50);
}
test('all new renderers: modes, source table, hierarchy, pivot, zoom and persisted preferences use cached rows', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
  const count = await page.evaluate(() => analytics.requests.length);
  await page.locator('#stack').getByRole('button', { name: 'Проценты', exact: true }).click();
  await expect(
    page.locator('#stack').getByRole('button', { name: 'Проценты', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  const stack = await page.evaluate(
    () => analytics.manager.sessions.get('stack').chart.getOption().series,
  );
  expect(stack).toHaveLength(8);
  expect(stack.reduce((sum, s) => sum + s.data[0].value, 0)).toBeCloseTo(100);
  await page.evaluate(() =>
    analytics.manager.sessions
      .get('stack')
      .chart.dispatchAction({ type: 'legendUnSelect', name: 'Сегмент 0' }),
  );
  expect(
    await page.evaluate(
      () => analytics.manager.sessions.get('stack').chart.getOption().series[0].data[0].total,
    ),
  ).toBe(36);
  await page.evaluate(() => analytics.manager.toggleTable('stack'));
  await expect(page.locator('#stack tbody tr')).toHaveCount(9);
  await page.evaluate(() => analytics.manager.toggleTable('stack'));
  await page.locator('#hierarchy').getByRole('button', { name: 'Раскрыть всё' }).click();
  await expect(page.locator('#hierarchy tbody tr')).toHaveCount(4);
  await expect(page.locator('#hierarchy tfoot')).toContainText('30');
  await page.locator('#pivot').getByRole('button', { name: 'Раскрыть всё' }).click();
  await expect(page.locator('#pivot tbody tr')).toHaveCount(5);
  await page.locator('#pivot select').selectOption('grand');
  await expect(page.locator('#pivot tfoot')).toContainText('100%');
  const tree = page.locator('#tree');
  const canvas = tree.locator('canvas');
  const status = tree.locator('.analytics-controls output');
  const controls = tree.locator('.analytics-controls');
  await expect(controls.getByRole('button')).toHaveText([
    'Свернуть всё',
    'Вписать дерево',
    '+',
    '--',
  ]);
  await expect(controls.locator('select')).toHaveCount(0);
  const { width, height } = await canvas.boundingBox();
  const openText = 'Видно 3 из 3 показателей';
  const closedText = 'Видно 1 из 3 показателей';
  const expanded = (await status.textContent()) === openText;
  const scale = Math.min(1.16, (width - 40) / 560, (height - 24) / 304);
  await canvas.click({
    position: { x: width / 2, y: height / 2 - (expanded ? 100 * scale : 0) },
  });
  await expect(status).toHaveText(expanded ? closedText : openText);
  await page.waitForTimeout(350);
  await canvas.click({
    position: { x: width / 2, y: height / 2 - (expanded ? 0 : 100 * scale) },
  });
  await expect(status).toHaveText(expanded ? openText : closedText);
  await page.evaluate(() =>
    analytics.manager.sessions
      .get('bubble')
      .chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, start: 20, end: 80 }),
  );
  await page.locator('#bubble').getByRole('button', { name: 'Сбросить масштаб' }).click();
  expect(
    await page.evaluate(
      () => analytics.manager.sessions.get('bubble').chart.getOption().dataZoom[0].start,
    ),
  ).toBe(0);
  expect(await page.evaluate(() => analytics.requests.length)).toBe(count);
  await page.reload();
  await expect(
    page.locator('#stack').getByRole('button', { name: 'Проценты', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#pivot tbody tr')).toHaveCount(5);
  await expect(page.locator('#pivot select')).toHaveValue('grand');
  expect(errors).toEqual([]);
});
test('20000-row table searches and sorts globally, limits DOM, pins columns and preserves source totals', async ({
  page,
}) => {
  await ready(page);
  await page.locator('#table').getByRole('button', { name: 'Сумма', exact: true }).click();
  await page.locator('#table').getByRole('button', { name: 'Сумма', exact: true }).click();
  await expect(page.locator('#table tbody tr').first()).toContainText('19999');
  await page.locator('#table').getByRole('button', { name: 'Следующая страница' }).click();
  await expect(page.locator('#table tbody tr').first()).toContainText('19949');
  await expect(page.locator('#table tfoot')).toContainText('199');
  await page.locator('#table').getByRole('searchbox').fill('19999');
  await expect(page.locator('#table tbody tr')).toHaveCount(1);
  await expect(page.locator('#table output')).toHaveText('Объектов: 1');
  await expect(page.locator('#table tfoot')).toContainText('19');
  await page.locator('#table summary').click();
  await page
    .locator('#table details label')
    .filter({ hasText: 'Размер' })
    .getByRole('checkbox')
    .click();
  await expect(page.locator('#table th')).toHaveCount(31);
  await expect(page.locator('#table th').first()).toHaveCSS('position', 'sticky');
  await page.reload();
  await expect(page.locator('#table').getByRole('searchbox')).toHaveValue('19999');
  await expect(page.locator('#table th')).toHaveCount(31);
});
test('global/local filters refresh through the shared query path and one invalid card stays isolated', async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => analytics.manager.setLocalFilters('stack', { subset: 'first' }));
  await expect
    .poll(() => page.evaluate(() => analytics.manager.sessions.get('stack').rows?.length))
    .toBe(1);
  await page.evaluate(() => analytics.filters.set({ periodFrom: '2025-01', periodTo: '2025-12' }));
  await expect
    .poll(() => page.evaluate(() => analytics.manager.sessions.get('stack').rows?.[0]?.value))
    .toBe(0);
  await page.evaluate(() => {
    analytics.data.stack.push({ ...analytics.data.stack.at(-1), value: -1 });
    analytics.manager.setLocalFilters('stack', {});
  });
  await expect(page.locator('#stack .widget-overlay')).toContainText('Не удалось');
  await expect(page.locator('#table tbody tr')).toHaveCount(50);
});
test('light/dark desktop/mobile render without page overflow and cards resize', async ({
  page,
}) => {
  await ready(page);
  for (const dark of [false, true]) {
    await page.evaluate((dark) => {
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      analytics.manager.applyTheme();
    }, dark);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        .toBe(true);
      await expect(page.locator('#bubble canvas')).toBeVisible();
      await page.screenshot({
        path: `test-results/analytics-${dark ? 'dark' : 'light'}-${width}.png`,
        fullPage: true,
      });
    }
  }
  await page.locator('#pivot').getByRole('button', { name: 'Раскрыть всё' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#pivot tbody tr')).toHaveCount(5);
});

test('nonadditive source totals remain independent of pages and missing values stay missing', async ({
  page,
}) => {
  await ready(page);
  await expect(page.locator('#sourceTable tbody tr')).toHaveCount(25);
  await expect(page.locator('#sourceTable tfoot')).toContainText('7');
  await page.locator('#sourceTable').getByRole('button', { name: 'Следующая страница' }).click();
  await expect(page.locator('#sourceTable tfoot')).toContainText('7');
  await page.locator('#pivot').getByRole('button', { name: 'Раскрыть всё' }).click();
  await expect(page.locator('#pivot tbody')).toContainText('—');
  const count = await page.evaluate(() => analytics.requests.length);
  await page
    .locator('#stack')
    .getByRole('combobox', { name: 'Выделить категорию' })
    .selectOption('Сегмент 2');
  expect(await page.evaluate(() => analytics.requests.length)).toBe(count);
});
