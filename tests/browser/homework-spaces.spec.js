import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const workspace = JSON.parse(readFileSync('src/layout/workspace.json', 'utf8'));

test('published workspace composition renders all retained cards and native headings', async ({
  page,
}) => {
  test.setTimeout(300000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://raw.githubusercontent.com/**/workspace.json?*', (route) =>
    route.fulfill({ json: workspace }),
  );
  await page.addInitScript(
    (w) => localStorage.setItem('zetflix.shared-workspace.v1', JSON.stringify(w)),
    workspace,
  );
  await page.goto('./');
  for (const [index, space] of workspace.spaces.entries()) {
    if (index) await page.getByRole('tab', { name: space.title, exact: true }).click();
    const cards = space.widgets.filter((widget) => widget.chartId);
    const headings = space.widgets.filter((widget) => widget.type === 'heading');
    await expect(page.locator('.grid-stack-item:not(.grid-stack-placeholder)')).toHaveCount(
      space.widgets.length,
    );
    await expect(page.locator('.widget-overlay:visible')).toHaveCount(0, { timeout: 180000 });
    for (const heading of headings)
      await expect(page.getByText(heading.title, { exact: true })).toBeVisible();
    for (const card of cards) {
      const element = page.locator(`[data-instance-id="${card.instanceId}"]`);
      await expect(element).toBeVisible();
      await expect(element).not.toContainText('Не удалось');
    }
  }
  await expect(page.getByRole('tab')).toHaveCount(workspace.spaces.length);
  expect(errors).toEqual([]);
});
