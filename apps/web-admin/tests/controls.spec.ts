import {test,expect} from '@playwright/test';

for (const [route,label,selected] of [
  ['/shops/flagship/overview','当前店铺','青禾旗舰店'],
  ['/login','演示角色','店铺管理员'],
  ['/shops/flagship/settings/members','按状态筛选','全部状态'],
]) {
  test('styled picker '+label,async({page},info)=>{
    await page.goto(route);
    const trigger=page.getByRole('combobox',{name:label,exact:true});
    const menu=page.getByRole('listbox');
    if(label==='当前店铺')await expect(page.getByRole('figure').locator('canvas')).toBeVisible();
    if(label==='按状态筛选')await expect(page.getByRole('table')).toBeVisible();
    await expect(trigger).toBeVisible();
    const a=(await trigger.boundingBox())!;
    await trigger.click();
    await expect(menu).toBeVisible({timeout:2500});
    await expect(menu.getByRole('option',{name:selected,exact:true})).toHaveAttribute('data-state','checked');
    const b=(await menu.boundingBox())!;
    const clip={x:Math.max(0,Math.min(a.x,b.x)-24),y:Math.max(0,Math.min(a.y,b.y)-40),
      width:Math.max(a.width,b.width)+48,height:a.height+b.height+78};
    await page.screenshot({path:info.outputPath('control.png'),clip,animations:'disabled'});
    await page.keyboard.press('ArrowDown');
    await page.screenshot({path:info.outputPath('menu-light.png'),animations:'disabled'});
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(trigger).toContainText(selected);
    await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
    await page.setViewportSize({width:390,height:740});
    await page.reload();
    if(label==='当前店铺')await expect(page.getByRole('figure').locator('canvas')).toBeVisible();
    if(label==='按状态筛选')await expect(page.getByRole('table')).toBeVisible();
    await trigger.click();
    await expect(menu).toBeVisible();
    const box=await menu.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x+box!.width).toBeLessThanOrEqual(390);
    await page.screenshot({path:info.outputPath('menu-dark.png'),animations:'disabled'});
    await page.mouse.click(3,3);
    await expect(menu).toBeHidden();
  });
}

test('status filter submits only on commit and resets',async({page})=>{
  await page.goto('/shops/flagship/settings/members');
  const picker=page.getByRole('combobox',{name:'按状态筛选'});
  await picker.press('ArrowDown');
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.getByRole('option',{name:'全部状态'})).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('option',{name:'已停用'})).toBeFocused();
  await expect(page).not.toHaveURL(/status=/);
  await page.keyboard.press('Enter');
  await expect(picker).toContainText('已停用');
  await expect(page).toHaveURL(/status=/);
  await page.getByRole('button',{name:'清除筛选'}).click();
  await expect(picker).toContainText('全部状态');
});

test('searchable lookup supports required fields and row selection',async({page},info)=>{
  await page.goto('/shops/flagship/orders/new');
  await page.getByRole('button',{name:'保存'}).click();
  const trigger=page.getByRole('combobox',{name:'商品 SKU',exact:true});
  await expect(trigger).toHaveAttribute('aria-invalid','true');
  await trigger.click();
  const search=page.getByRole('combobox',{name:'搜索商品 SKU'});
  await search.fill('CF-006');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.screenshot({path:info.outputPath('lookup.png'),animations:'disabled'});
  await search.press('Enter');
  await expect(trigger).toHaveAttribute('data-value','CF-006');
  await expect(trigger).not.toHaveAttribute('aria-invalid','true');
});

test('mixed checkbox and pagination stay scoped to the page',async({page})=>{
  await page.goto('/shops/flagship/products');
  await page.getByRole('checkbox',{name:'选择 冷萃咖啡'}).check();
  await expect(page.getByRole('checkbox',{name:'全选当前页'})).toBeChecked({indeterminate:true});
  await page.getByRole('button',{name:'第 2 页'}).click();
  await expect(page.getByRole('checkbox',{name:'全选当前页'})).not.toBeChecked();
});

test('calendar moves across months and restores focus',async({page},info)=>{
  await page.goto('/shops/flagship/marketing/promotions/new');
  const date=page.getByRole('button',{name:'开始日期',exact:true});
  await date.click();
  const calendar=page.getByRole('dialog',{name:'选择开始日期'});
  await calendar.getByRole('button',{name:'下个月'}).click();
  await page.screenshot({path:info.outputPath('calendar.png'),animations:'disabled'});
  await calendar.getByRole('button',{name:/^\d{4}-\d\d-01$/}).press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(date).toContainText(/-02$/);
  await expect(date).toBeFocused();
});

test('nested select stays inside assistant dialog',async({page})=>{
  await page.goto('/shops/flagship/agent');
  await page.getByRole('button',{name:'关联对象'}).click();
  const dialog=page.getByRole('dialog',{name:'关联业务对象'});
  const picker=dialog.getByRole('combobox',{name:'对象类型'});
  await picker.click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await picker.click();
  await page.getByRole('option',{name:'广告计划'}).click();
  await expect(picker).toContainText('广告计划');
});

test('date options avoid the viewport edge and scroll to the final day',async({page})=>{
  await page.setViewportSize({width:1152,height:740});
  await page.goto('/shops/flagship/overview?window=fortnight');
  await expect(page.getByRole('figure').locator('canvas')).toBeVisible();
  const trigger=page.getByRole('combobox',{name:'查看日期'});
  await trigger.click();
  const menu=page.getByRole('listbox');
  await expect(menu).toBeVisible();
  await page.keyboard.press('End');
  const box=(await menu.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y+box.height).toBeLessThanOrEqual(740);
  await expect(page.getByRole('option',{name:'2026-12-05'})).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(trigger).toContainText('2026-12-05');
});

test('lookup search handles empty results and escape without submitting',async({page})=>{
  await page.goto('/shops/flagship/orders/new');
  const picker=page.getByRole('combobox',{name:'客户',exact:true});
  await picker.click();
  const input=page.getByRole('combobox',{name:'搜索客户'});
  await input.fill('不存在的客户编号');
  await input.press('Enter');
  await expect(page.getByText('没有匹配的客户')).toBeVisible();
  await input.press('Escape');
  await expect(picker).toBeFocused();
  await expect(picker).toHaveAttribute('data-value','');
  await expect(page).toHaveURL(/orders\/new$/);
});
