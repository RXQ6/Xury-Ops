import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { preview } from 'vite';
import { chromium, expect } from '@playwright/test';

const base = '/Xury-Ops/';
const port = 4299;
const shop = 'http://127.0.0.1:' + port + base + '#/shops/flagship/';
const browser = await chromium.launch({ executablePath: process.env.COMMERCE_CHROMIUM_PATH || undefined });
try {
  for (const outDir of [...process.argv.slice(2), 'dist']) {
    const server = await preview({ base, build: { outDir }, preview: { host: '127.0.0.1', port, strictPort: true } });
    try {
      const assets = outDir + '/assets/';
      const entry = readFileSync(assets + readdirSync(assets).find(file => /^index-.*\.js$/.test(file)));
      console.log(outDir, 'entry bytes', entry.length, 'gzip', gzipSync(entry).length);
      for (const route of ['products?page=2', 'overview?metric=revenue&day=2026-12-05']) {
        const page = await browser.newPage();
        page.setDefaultTimeout(12000);
        const scripts = new Set();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('response', response => {
          const url = new URL(response.url());
          if (url.pathname.startsWith(base + 'assets/') && url.pathname.endsWith('.js')) scripts.add(url.pathname.split('/').pop());
        });
        await page.goto(shop + route);
        const list = route.startsWith('products');
        const ready = list ? page.getByRole('link',{ name:'旅行滤纸' }) : page.getByRole('figure').locator('canvas');
        await ready.waitFor();
        console.log(route, 'requested JS assets', scripts.size, 'raw bytes', [...scripts].reduce((total,file) => total + readFileSync(assets + file).length, 0));
        if (outDir === 'dist') {
          if (list) {
            await ready.click();
            await page.getByRole('link', {name:'返回列表'}).click();
            await expect(page).toHaveURL(/products\?page=2$/);
          }
          await page.reload();
          await ready.waitFor();
          if (!list) {
            await expect(page.getByRole('combobox',{name:'查看日期'})).toHaveAttribute('data-value','2026-12-05');
            const trigger = page.getByRole('combobox',{name:'当前店铺'});
            await trigger.click();
            await expect(page.getByRole('option',{name:'青禾旗舰店'})).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(trigger).toBeFocused();
          }
        }
        await page.close();
        expect(errors).toEqual([]);
      }
    } finally {
      await server.close();
    }
  }
} finally {
  await browser.close();
}
