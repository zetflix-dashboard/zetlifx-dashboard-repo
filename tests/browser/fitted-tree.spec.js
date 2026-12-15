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
          widgets: [
            { instanceId: 'c59', chartId, x: 0, y: 0, w: 12, h: 12, viewState: { treeDepth: 0 } },
          ],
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
    const rootId = 'op';
    const nodeCount = Number(
      (await page.locator('.analytics-controls output').textContent()).match(/из (\d+)/)[1],
    );
    const view = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('zetflix.view-state.v1'))?.['fit/c59']);
    const status = page.locator('.analytics-controls output');
    const controls = page.locator('.analytics-controls');
    const buttons = controls.getByRole('button');
    await expect(buttons).toHaveText(['Раскрыть всё', 'Вписать дерево', '+', '--']);
    await expect(controls.locator('select')).toHaveCount(0);
    await expect(controls).not.toContainText('Ctrl/⌘');
    await expect(status).toHaveText(/Видно 1 из/);
    await canvas.hover();
    await page.mouse.wheel(0, -250);
    expect((await view())?.zoom).toBeUndefined();
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -250);
    await page.keyboard.up('Control');
    await expect.poll(async () => (await view())?.zoom?.zoom).toBeGreaterThan(2);
    // A collapsed tree has one card at the center, even after zooming there.
    await canvas.click();
    await expect.poll(view).toEqual({ treeDepth: 0, expanded: [rootId] });
    await expect(status).toHaveText(/Видно 3 из/);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // The expanded root is centered above its two children.
    const { width, height } = await canvas.boundingBox();
    const scale = Math.min(1.16, (width - 40) / 560, (height - 24) / 304);
    await page.waitForTimeout(350);
    await canvas.click({ position: { x: width / 2, y: height / 2 - 100 * scale } });
    await expect.poll(view).toEqual({ treeDepth: 0, expanded: [] });
    await canvas.hover();
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, 200);
    await page.keyboard.up('Control');
    await expect.poll(async () => (await view()).zoom?.zoom).toBeLessThan(1);
    await canvas.click();
    await expect.poll(view).toEqual({ treeDepth: 0, expanded: [rootId] });
    expect(await original.evaluate((el) => el.isConnected)).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(canvas).toBeVisible();
    await expect(status).toHaveText(/Видно 3 из/);
    const mobile = await canvas.boundingBox();
    const mobileScale = Math.min(1.16, (mobile.width - 40) / 560, (mobile.height - 24) / 304);
    await canvas.click({
      position: { x: mobile.width / 2, y: mobile.height / 2 - 100 * mobileScale },
    });
    await expect(status).toHaveText(/Видно 1 из/);
    await canvas.click();
    await expect(status).toHaveText(/Видно 3 из/);
    await page.setViewportSize({ width: 1440, height: 1000 });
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
    await expect(status).toHaveText(/Видно 3 из/);
    await expect(buttons).toHaveText(['Раскрыть всё', 'Вписать дерево', '+', '--']);
    await expect(controls.locator('select')).toHaveCount(0);
    await controls.getByRole('button', { name: 'Раскрыть всё', exact: true }).click();
    await expect.poll(view).toEqual({ treeDepth: 20 });
    await expect(status).toHaveText(/Видно (\d+) из \1 показателей/);
    await controls.getByRole('button', { name: 'Увеличить', exact: true }).click();
    await expect.poll(async () => (await view()).zoom?.zoom).toBe(1.6);
    await controls.getByRole('button', { name: 'Уменьшить', exact: true }).click();
    await expect.poll(async () => (await view()).zoom?.zoom).toBe(1);
    await controls.getByRole('button', { name: 'Вписать дерево', exact: true }).click();
    await expect.poll(view).toEqual({ treeDepth: 20 });
    await expect(buttons).toHaveText(['Свернуть всё', 'Вписать дерево', '+', '--']);
    await controls.getByRole('button', { name: 'Свернуть всё', exact: true }).click();
    await expect.poll(view).toEqual({ treeDepth: 0 });
    await expect(status).toHaveText(/Видно 1 из/);
    await expect(buttons).toHaveText(['Раскрыть всё', 'Вписать дерево', '+', '--']);
    await expect(controls).not.toContainText('Ctrl/⌘');
    expect(errors).toEqual([]);
  });
