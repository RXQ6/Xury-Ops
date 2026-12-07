import { expect, test } from '@playwright/test';

test('shop overview and themes use the real browser', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '经营概览' })).toBeVisible();
  await expect(page.getByText('¥120,000', { exact: true })).toBeVisible();
  await expect(page.getByRole('figure').locator('canvas')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('overview-light.png'), animations: 'disabled' });
  await page.getByRole('button', { name: '切换到深色主题' }).click();
  await expect(page.locator('html')).toHaveClass('dark');
  await expect(page.getByRole('figure').locator('canvas')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('overview-dark.png'), animations: 'disabled' });
  await page.getByLabel('当前店铺').selectOption('studio');
  await expect(page.getByText('¥68,000', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveClass('dark');
  await expect(page.getByLabel('当前店铺')).toHaveValue('studio');
});

test('a real EventSource connection produces a simulated report', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.goto('/shops/flagship/investigation');
  await page.getByRole('button', { name: '运行模拟调查' }).click();
  await expect(page.getByText('经营贡献利润下降 ¥5,000')).toBeVisible();
  await expect(page.getByText('报告已就绪', { exact: true })).toBeVisible();
  await page.getByText('净销售收入', { exact: true }).click();
  await expect(page.getByText('¥100,000 → ¥120,000 · 经营口径 v1')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('investigation.png'), animations: 'disabled' });
});

test('empty, unavailable and narrow viewport states', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/shops/outlet/overview');
  await expect(page.getByText('该店铺在所选区间没有经营数据。')).toBeVisible();
  await page.goto('/shops/flagship/overview?scenario=unavailable');
  await expect(page.getByRole('alert')).toHaveText('经营指标暂时不可用。');
  await page.getByRole('button', { name: '重新加载' }).click();
  await expect(page.getByRole('alert')).toHaveText('经营指标暂时不可用。');
  await page.goto('/shops/flagship/overview');
  await page.getByRole('button', { name: /净销售收入/ }).click();
  await expect(page.getByRole('figure', { name: '净销售收入两期对比' })).toBeVisible();
  await page.getByLabel('查看日期').selectOption('2026-12-05');
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(page.getByRole('cell', { name: '2026-12-05' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('changing period loads its aligned daily records and clears an invalid day scope', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('查看日期').selectOption('2026-12-05');
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByLabel('统计区间').selectOption('fortnight');
  await expect(page.getByText('11/22–12/05 对比 11/08–11/21')).toBeVisible();
  await expect(page.getByRole('cell', { name: '2026-12-05' })).toBeVisible();
  await page.getByLabel('查看日期').selectOption('2026-11-22');
  await page.getByLabel('统计区间').selectOption('week');
  await expect(page.getByRole('row')).toHaveCount(8);
});

test('an unknown shop cannot display a cached overview', async ({ page }) => {
  await page.goto('/shops/forbidden/overview');
  await expect(page.getByRole('heading', { name: '无法访问该店铺' })).toBeVisible();
});
