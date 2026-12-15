import { test, expect } from '@playwright/test';

for (const chartId of ['C59'])
  test(chartId + ' keeps its canvas and fits after zoom and branch changes', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const workspace = {
      version: 2,
      spaces: [
        {
          id: 'fit',
          title: 'Дерево прибыли',
          widgets: [{ instanceId: 'c59', chartId, x: 0, y: 0, w: 12, h: 12 }],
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
    const rootId = await page.getByLabel('Ветка дерева', { exact: true }).inputValue();
    const nodeCount = Number(
      (await page.locator('.analytics-controls output').textContent()).match(/из (\d+)/)[1],
    );
    const view = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('zetflix.view-state.v1'))?.['fit/c59']);
    const press = (name) => page.getByRole('button', { name, exact: true }).click();
    await press('Раскрыть всё');
    await expect.poll(view).toEqual({ treeDepth: 20 });
    await press('Свернуть всё');
    await expect.poll(view).toEqual({ treeDepth: 0 });
    await canvas.hover();
    await page.mouse.wheel(0, -250);
    expect((await view()).zoom).toBeUndefined();
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -250);
    await page.keyboard.up('Control');
    await expect.poll(async () => (await view()).zoom?.zoom).toBeGreaterThan(1);
    // A collapsed tree has one card at the center, even after zooming there.
    await canvas.click();
    await expect.poll(view).toEqual({ treeDepth: 0, expanded: [rootId] });
    await canvas.hover();
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, 200);
    await page.keyboard.up('Control');
    await expect.poll(async () => (await view()).zoom?.zoom).toBeLessThan(1);
    await press('Вписать дерево');
    await expect.poll(view).toEqual({ treeDepth: 0, expanded: [rootId] });
    await page.getByLabel('Ветка дерева', { exact: true }).selectOption(rootId);
    await press('Свернуть выбранную ветку');
    await expect.poll(view).toEqual({ treeDepth: 0, expanded: [] });
    await press('Увеличить');
    await expect.poll(async () => (await view()).zoom?.zoom).toBe(1.25);
    await press('Вписать дерево');
    expect(await original.evaluate((el) => el.isConnected)).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(canvas).toBeVisible();
    await press('Свернуть всё');
    await expect(page.locator('.analytics-controls output')).toHaveText(/Видно 1 из/);
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
    await press('Раскрыть выбранную ветку');
    await expect(page.locator('.analytics-controls output')).not.toHaveText(/Видно 1 из/);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await press('Свернуть всё');
    await canvas.hover();
    await page.locator('.widget-table').click();
    // Let a delayed tooltip callback surface after disposal (the former delay was 320 ms).
    await page.waitForTimeout(400);
    await expect(page.locator('tbody tr')).toHaveCount(nodeCount);
    const profitRow = page.locator('tbody tr').filter({ hasText: 'Operating Profit' });
    const baseline = await profitRow.textContent();
    await page.locator('#period-trigger').click();
    await page.locator('[data-period-preset="2024"]').click();
    await page.locator('#period-apply').click();
    await expect(profitRow).not.toHaveText(baseline);
    await expect(page.locator('tbody tr')).toHaveCount(nodeCount);
    await page.locator('#period-trigger').click();
    await page.locator('[data-period-preset="all"]').click();
    await page.locator('#period-apply').click();
    await expect(profitRow).toHaveText(baseline);
    await page.locator('.widget-table').click();
    await expect(canvas).toBeVisible();
    await press('Свернуть всё');
    await press('Увеличить');
    await expect.poll(async () => (await view()).zoom?.zoom).toBe(1.25);
    expect(errors).toEqual([]);
  });
