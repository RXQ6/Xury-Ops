import { test, expect } from '@playwright/test';
import { resources } from '../src/api/commerce';

test('capture authorized mock records for offline schema checks',async ({page},info)=>{
  await page.goto('/shops/flagship/overview');
  await expect(page.getByRole('figure')).toBeVisible();
  const samples=await page.evaluate(async names=>{
    const prefix='/api/v1/shops/flagship/';
    return Promise.all([...names,'metrics/sales'].map(async name=>{
      const response=await fetch(prefix+name);
      const suffix=name.split('-').map(part=>part[0].toUpperCase()+part.slice(1)).join('');
      return {operationId:name==='metrics/sales'?'getSalesMetrics':'list'+suffix,side:response.status,value:await response.json()};
    }));
  },resources);
  expect(samples.every(item=>item.side===200)).toBe(true);
  await info.attach('mock-responses',{body:JSON.stringify(samples),contentType:'application/json'});
  const {writeFile}=await import('node:fs/promises');
  await writeFile(info.outputPath('mock-responses.json'),JSON.stringify(samples));
});

test('select and preview products without losing filters',async({page})=>{
  await page.goto('/shops/flagship/products');
  await page.getByRole('button',{name:'在售',exact:true}).click();
  await page.getByRole('checkbox',{name:'选择 冷萃咖啡'}).check();
  await page.getByRole('button',{name:'预览 冷萃咖啡'}).click();
  await expect(page.getByRole('dialog')).toContainText('¥69');
  await page.keyboard.press('Escape');
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'导出所选 1 项'}).click();
  const file=await download;
  const {readFile}=await import('node:fs/promises');
  const csv=await readFile(await file.path(),'utf8');
  expect(csv).toContain('冷萃咖啡');
  expect(csv).not.toContain('燕麦拿铁');
  await page.getByRole('button',{name:'草稿',exact:true}).click();
  await expect(page.getByRole('button',{name:'导出当前页'})).toBeVisible();
});

test('notifications and command search open a scoped record',async ({page})=>{
  await page.goto('/shops/flagship/overview');
  await page.getByRole('button',{name:'查看通知'}).click();
  await expect(page.getByRole('dialog')).toContainText('暂无通知');
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'搜索页面'}).click();
  await page.getByRole('searchbox').fill('SO-10482');
  await page.getByRole('button',{name:/SO-10482/}).click();
  await expect(page).toHaveURL(/flagship\/orders\/SO-10482$/);
});
