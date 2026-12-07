import { expect, test } from '@playwright/test';

test('platform opens a shop and only its initial administrator can enter',async({page})=>{
  await page.goto('/login');
  await page.getByLabel('演示角色').selectOption('platform');
  await page.getByRole('button',{name:'进入演示工作区'}).click();
  await page.getByRole('link',{name:'平台店铺管理'}).click();
  await page.getByRole('link',{name:'新增店铺'}).click();
  await page.getByLabel('所属租户').selectOption('qinghe');
  await page.getByLabel('店铺名称').fill('青禾新店');
  await page.getByLabel('店铺编码').fill('new-shop');
  await page.getByLabel('首任店铺管理员').selectOption('inventory');
  await page.getByLabel('所属租户').selectOption('studio');
  await expect(page.getByLabel('店铺名称')).toHaveValue('青禾新店');
  await expect(page.getByLabel('首任店铺管理员')).toHaveValue('');
  await page.getByLabel('所属租户').selectOption('qinghe');
  await page.getByLabel('首任店铺管理员').selectOption('inventory');
  await page.getByRole('button',{name:'创建店铺'}).click();
  await expect(page.getByRole('row',{name:/青禾新店.*new-shop/})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('row',{name:/青禾新店.*new-shop/})).toBeVisible();
  await page.goto('/shops');
  await expect(page.getByRole('link',{name:'青禾新店'})).toHaveCount(0);
  await page.goto('/login');
  await page.getByLabel('演示角色').selectOption('inventory');
  await page.getByRole('button',{name:'进入演示工作区'}).click();
  await page.getByRole('link',{name:'青禾新店'}).click();
  await expect(page.getByText('该店铺在所选区间没有经营数据。')).toBeVisible();
  await expect(page.getByRole('link',{name:'切换演示角色'})).toContainText('店铺管理员');
  await page.getByRole('link',{name:'设置',exact:true}).click();
  await page.getByRole('link',{name:'成员',exact:true}).click();
  await expect(page.getByRole('row',{name:/周悦.*店铺管理员/})).toBeVisible();
  await page.goto('/platform/shops/new');
  await expect(page.getByRole('alert')).toContainText('当前账号无权管理平台店铺');
  expect(await page.evaluate(async()=>(await fetch('/api/v1/platform/tenants/qinghe/shops',{method:'POST'})).status)).toBe(403);
});

test('rejects duplicate codes, foreign members and reused operation keys',async({page})=>{
  await page.goto('/login');
  await page.getByLabel('演示角色').selectOption('platform');
  await page.getByRole('button',{name:'进入演示工作区'}).click();
  await expect(page).toHaveURL(/\/shops$/);
  const result=await page.evaluate(async()=>{
    const request=async (tenant:string,key:string,code:string,member:string)=>{
      const response=await fetch('/api/v1/platform/tenants/'+tenant+'/shops',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({name:'验证门店',code,initialAdminUserId:member})});
      return {...await response.json(),httpStatus:response.status};
    };
    const first=await request('qinghe','a','shared-code','operator');
    const retry=await request('qinghe','a','shared-code','operator');
    const conflict=await request('qinghe','b','SHARED-CODE','operator');
    const reused=await request('qinghe','a','other-code','operator');
    const foreign=await request('studio','c','shared-code','operator');
    const independent=await request('studio','d','shared-code','finance');
    return {first,retry,conflict,reused,foreign,independent};
  });
  expect(result.first.httpStatus).toBe(201);
  expect(result.retry.id).toBe(result.first.id);
  expect(result.conflict.code).toBe('SHOP_CODE_EXISTS');
  expect(result.reused.code).toBe('IDEMPOTENCY_KEY_REUSED');
  expect(result.foreign.code).toBe('INITIAL_ADMIN_INVALID');
  expect(result.independent.httpStatus).toBe(201);
});

test('validates duplicate code and restores field focus in the dark mobile form',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({colorScheme:'dark'});
  await page.goto('/login');
  await page.getByLabel('演示角色').selectOption('platform');
  await page.getByRole('button',{name:'进入演示工作区'}).click();
  await expect(page).toHaveURL(/\/shops$/);
  await page.goto('/platform/shops/new?tenantId=qinghe');
  await expect(page.locator('html')).toHaveClass('dark');
  await page.getByLabel('店铺名称').fill('测试重复店铺');
  await page.getByLabel('店铺编码').fill('FLAGSHIP');
  await page.getByLabel('首任店铺管理员').selectOption('admin');
  await page.getByRole('button',{name:'创建店铺'}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('该租户已存在此店铺编码。');
  await expect(page.getByLabel('店铺编码')).toBeFocused();
  await expect(page.getByLabel('店铺名称')).toHaveValue('测试重复店铺');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
