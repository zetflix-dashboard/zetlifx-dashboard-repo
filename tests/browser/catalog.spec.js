import { test, expect } from '@playwright/test';
import { readdirSync } from 'node:fs';

test('all registered project charts query real Parquet and satisfy renderer contracts', async ({
  page,
}) => {
  test.setTimeout(240000);
  page.on('console', (message) => {
    if (message.text().startsWith('[catalog-smoke]')) console.log(message.text());
  });
  await page.goto('tests/fixtures/analytics.html');
  await page.waitForFunction(() => typeof window.checkProjectCatalog === 'function');
  const results = await page.evaluate(() => window.checkProjectCatalog());
  const count = readdirSync('src/charts', { withFileTypes: true }).filter((entry) =>
    entry.isDirectory(),
  ).length;
  expect(results).toHaveLength(count);
  expect(
    results.filter((result) => result.error),
    JSON.stringify(results.filter((r) => r.error)),
  ).toEqual([]);
});
