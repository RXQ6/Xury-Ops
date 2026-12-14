import { choose } from './choose';
import { expect, test, type Page } from '@playwright/test';

class Workspace {
  constructor(private page: Page) {}
  async open(path='overview') {
    await this.page.goto('/shops/flagship/' + path);
    await expect(this.page.getByRole('combobox',{name:'当前店铺',exact:true})).toHaveAttribute('data-value','flagship');
  }
  async search(text: string) {
    await this.page.keyboard.press('Control+k');
    const input = this.page.getByRole('searchbox', { name:'查找页面' });
    await expect(input).toBeFocused();
    await input.fill(text);
  }
}

test('restores the daily drilldown from the URL', async ({page}) => {
  await new Workspace(page).open();
  await choose(page,'统计区间','fortnight');
  await page.getByRole('button',{name:/净销售收入/}).click();
  await choose(page,'查看日期','2026-11-23');
  await page.reload();
  await expect(page.getByRole('combobox',{name:'查看日期',exact:true})).toHaveAttribute('data-value','2026-11-23');
  await expect(page.getByRole('figure')).toHaveAccessibleName('净销售收入两期对比');
  await choose(page,'统计区间','week');
  await expect(page.getByRole('combobox',{name:'查看日期',exact:true})).toHaveAttribute('data-value','');
  await expect(page).not.toHaveURL(/day=/);
});

test('keyboard search follows role and restores focus', async ({page}) => {
  const workspace = new Workspace(page);
  await page.goto('/login');
  await choose(page,'演示角色','inventory');
  await page.getByRole('button',{name:'进入演示工作区'}).click();
  await page.getByRole('link',{name:'青禾旗舰店'}).click();
  const search = page.getByRole('button',{name:'搜索页面'});
  await search.focus();
  await workspace.search('成员');
  await expect(page.getByText('未找到可访问的页面')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search).toBeFocused();
  await workspace.search('库存流水');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/inventory\/ledger$/);
});

test('payment queue and inventory signals update after cancelling',async ({page})=>{
  await new Workspace(page).open();
  await page.getByRole('link',{name:/待支付订单/}).click();
  await page.getByRole('link',{name:'SO-10482'}).click();
  await page.getByRole('button',{name:'取消订单',exact:true}).click();
  await page.getByRole('button',{name:'确认取消订单'}).click();
  await expect(page.getByText('已取消',{exact:true})).toBeVisible();
  await page.getByRole('link',{name:'经营概览',exact:true}).click();
  await expect(page.getByRole('link',{name:/待支付订单/})).toContainText('0 笔');
});

test('list, tabs and narrow workspace preserve context',async ({page},info)=>{
  const workspace = new Workspace(page);
  await workspace.open('products?page=2');
  await page.getByRole('link',{name:'旅行滤纸'}).click();
  await page.getByRole('link',{name:'返回列表'}).click();
  await expect(page).toHaveURL(/products\?page=2$/);
  for(const width of [390,768,1440]) {
    await page.setViewportSize({width,height:844});
    await workspace.open();
    await expect(page.getByRole('figure').locator('canvas')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({path:info.outputPath('overview-'+width+'.png'),animations:'disabled'});
  }
});

test('sales and profit analyses explain their own period totals',async({page})=>{
  await page.goto('/shops/flagship/analytics/sales?window=fortnight');
  const summary=page.getByRole('complementary',{name:'销售构成'});
  await expect(summary).toContainText('净销售收入',{timeout:4000});
  await summary.getByRole('link',{name:'查看利润构成'}).click();
  await expect(page).toHaveURL(/analytics\/profit\?window=fortnight$/);
  await expect(page.getByRole('complementary',{name:'利润构成'})).toContainText('广告及其他直接运营成本');
});

test('ad analysis carries the time range and distinguishes missing days',async({page})=>{
  await page.goto('/shops/flagship/overview?window=fortnight');
  await page.getByRole('link',{name:/本期广告 ROAS/}).click();
  await expect(page.getByRole('combobox',{name:'广告统计区间',exact:true})).toHaveAttribute('data-value','fortnight',{timeout:4000});
  await expect(page.getByText(/有记录 5 \/ 14 天/)).toBeVisible();
  await choose(page,'广告统计区间','week');
  await expect(page.getByText(/有记录 5 \/ 7 天/)).toBeVisible();
  await expect(page.getByText(/ROAS 2.50/)).toBeVisible();
});
