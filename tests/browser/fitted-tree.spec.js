import { test, expect } from '@playwright/test';

test('C59 keeps its canvas and fits the tree again after zoom and branch changes', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const workspace = {
    version: 2,
    spaces: [
      {
        id: 'fit',
        title: 'Дерево прибыли',
        widgets: [{ instanceId: 'c59', chartId: 'C59', x: 0, y: 0, w: 12, h: 12 }],
      },
    ],
  };
  await page.route('https://raw.githubusercontent.com/**/workspace.json?*', (route) =>
    route.fulfill({ json: workspace }),
  );
  await page.addInitScript(
    (w) => localStorage.setItem('zetflix.shared-workspace.v1', JSON.stringify(w)),
    workspace,
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./');
  const canvas = page.locator('.analytics-plot canvas').first();
  await expect(canvas).toBeVisible();
  const original = await canvas.elementHandle();
  const view = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('zetflix.view-state.v1'))?.['fit/c59']);
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  await press('Раскрыть всё');
  await expect.poll(view).toEqual({ treeDepth: 20 });
  await press('Свернуть всё');
  await expect.poll(view).toEqual({ treeDepth: 0 });
  await canvas.hover();
  await page.mouse.wheel(0, -250);
  await expect.poll(async () => (await view()).zoom?.zoom).toBeGreaterThan(1);
  // A collapsed tree has one card at the center, even after zooming there.
  await canvas.click();
  await expect.poll(view).toEqual({ treeDepth: 0, expanded: ['profit'] });
  await canvas.hover();
  await page.mouse.wheel(0, 200);
  await expect.poll(async () => (await view()).zoom?.zoom).toBeLessThan(1);
  await press('Вписать дерево');
  await expect.poll(view).toEqual({ treeDepth: 0, expanded: ['profit'] });
  expect(await original.evaluate((el) => el.isConnected)).toBe(true);
  await page.locator('.widget-table').click();
  await expect(page.locator('tbody tr')).toHaveCount(35);
  expect(errors).toEqual([]);
});
