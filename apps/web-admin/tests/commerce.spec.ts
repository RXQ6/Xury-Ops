import { choose } from './choose';
import { expect, test } from '@playwright/test';

const shop = '/shops/flagship';
const listRoutes = [
  ['products','商品管理'],['catalog/skus','SKU 规格'],['catalog/categories','商品分类'],
  ['orders','订单管理'],['refunds','退款记录'],['inventory','库存管理'],['inventory/risks','缺货风险'],
  ['inventory/ledger','库存流水'],['inventory/purchase-tasks','补货任务'],
  ['marketing/promotions','促销活动'],['marketing/ads','广告计划'],['marketing/ad-days','广告日统计'],
  ['analytics/sales','销售分析'],['analytics/profit','利润分析'],['analytics/inventory','库存风险分析'],
  ['analytics/ads','广告经营分析'],['analytics/imports','数据导入'],['customers','客户管理'],
  ['agent','经营助手'],['agent/reports','调查报告'],['approvals','审批中心'],
  ['governance/runs','运行审计'],['governance/audit','操作审计'],['governance/evaluations','评测摘要'],
  ['governance/inspections','定时巡检'],['governance/notices','站内通知'],
  ['settings/shop','店铺设置'],['settings/members','成员管理'],['settings/roles','角色与权限'],
];

test('opens every admin module under the real application shell', async ({page},testInfo)=>{
  test.setTimeout(75_000);
  for (const [path,title] of listRoutes) {
    await page.goto(shop+'/'+path);
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
    await expect(page.locator('select:visible:not([aria-hidden="true"])')).toHaveCount(0);
    if (['orders','inventory','marketing/ads','agent','approvals','governance/inspections'].includes(path)) {
      await page.screenshot({path:testInfo.outputPath(path.replaceAll('/','-')+'.png'),animations:'disabled'});
    }
  }
  await page.goto(shop+'/products');
  await expect(page.getByRole('link',{name:'冷萃咖啡',exact:true})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('products-light.png'),animations:'disabled'});
  await page.getByRole('button',{name:'切换到深色主题'}).click();
  await expect(page.locator('html')).toHaveClass('dark');
  await page.screenshot({path:testInfo.outputPath('products-dark.png'),animations:'disabled'});
});

test('cancels an active investigation and retains the cancelled run after reload',async({page})=>{
  await page.goto(shop+'/agent');
  await page.getByLabel('调查问题').fill('核对利润');
  await page.getByRole('button',{name:'发送'}).click();
  await page.getByRole('button',{name:'取消任务'}).click();
  await expect(page.getByRole('log').getByText('已取消',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('log').getByText('已取消',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'查看报告'})).toHaveCount(0);
});

test('expired approvals stay read-only and uncertain changes require reconciliation',async({page})=>{
  await page.goto(shop+'/approvals/AP-013');
  await expect(page.getByText('已过期',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'批准提案'})).toHaveCount(0);
  await page.goto(shop+'/approvals/AP-015');
  await page.getByRole('button',{name:'核对执行结果',exact:true}).click();
  await page.getByRole('button',{name:'确认核对执行结果'}).click();
  await expect(page.getByText('已批准',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'执行已批准提案'})).toBeVisible();
});

test('creates and filters products, and paginates the catalog',async({page})=>{
  await page.goto(shop+'/products');
  await page.getByRole('button',{name:'下一页'}).click();
  await expect(page.getByText(/第 2 页/)).toBeVisible();
  await page.getByRole('link',{name:'新建商品'}).click();
  await page.getByLabel('商品名称').fill('季节限定咖啡');
  await choose(page,'分类','coffee');
  await page.getByLabel('参考售价').fill('98');
  await choose(page,'商品状态','在售');
  await page.getByRole('button',{name:'保存'}).click();
  await expect(page.getByRole('heading',{name:'季节限定咖啡'})).toBeVisible();
  await page.getByRole('link',{name:'返回列表'}).click();
  await page.getByRole('searchbox',{name:'搜索商品管理'}).fill('季节限定');
  await page.getByRole('button',{name:'查询',exact:true}).click();
  await expect(page.getByText(/共 1 条/)).toBeVisible();
});

test('cancelling an order releases reservation and creates a ledger entry',async({page})=>{
  await page.goto(shop+'/orders/SO-10482');
  await page.getByRole('button',{name:'取消订单',exact:true}).click();
  await page.getByRole('button',{name:'确认取消订单'}).click();
  await expect(page.getByText('已取消',{exact:true})).toBeVisible();
  await page.goto(shop+'/inventory/INV-CF-006/ledger');
  await expect(page.getByRole('row',{name:/取消释放.*SO-10482.*-8/})).toBeVisible();
  await page.goto(shop+'/inventory/INV-CF-006');
  await expect(page.getByText(/可售 28 件/)).toBeVisible();
});

test('approval and execution are separate, and yield a purchase receipt',async({page},testInfo)=>{
  await page.goto(shop+'/approvals/AP-014');
  await page.getByRole('button',{name:'批准提案',exact:true}).click();
  await page.getByRole('button',{name:'确认批准提案'}).click();
  await expect(page.getByText('已批准',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'执行已批准提案',exact:true}).click();
  await page.getByRole('button',{name:'确认执行已批准提案'}).click();
  await expect(page.getByText('模拟执行完成',{exact:true})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('approval-receipt.png'),animations:'disabled'});
  await page.getByRole('link',{name:'查看执行对象'}).click();
  await expect(page.getByText('待入库',{exact:true})).toBeVisible();
});

test('investigates inventory, restores after reload and links evidence',async({page},testInfo)=>{
  await page.goto(shop+'/inventory/INV-CF-006');
  await page.getByRole('link',{name:'调查库存风险'}).click();
  await page.getByLabel('调查问题').fill('核对冷萃库存');
  await page.getByRole('button',{name:'发送'}).click();
  await expect(page.getByRole('heading',{name:'库存风险调查'})).toBeVisible();
  await page.reload();
  await page.getByRole('link',{name:'查看报告'}).click();
  await expect(page.getByRole('heading',{name:'1 个 SKU 需要关注补货'})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('agent-report.png'),animations:'disabled'});
  await page.getByRole('link',{name:/冷萃咖啡/}).click();
  await page.getByRole('link',{name:'打开业务明细'}).click();
  await expect(page.getByRole('heading',{name:'冷萃咖啡',exact:true})).toBeVisible();
});

test('inventory-role session cannot open an order or a different shop',async({page})=>{
  await page.goto('/login');
  await choose(page,'演示角色','inventory');
  const login = page.waitForResponse(response=>response.url().endsWith('/api/v1/auth/login')&&response.request().method()==='POST');
  await page.getByRole('button',{name:'进入演示工作区'}).click();
  expect((await (await login).json()).role).toBe('inventory');
  await expect(page.getByRole('heading',{name:'选择店铺'})).toBeVisible();
  await expect(page.getByRole('link',{name:'青禾生活馆'})).toHaveCount(0);
  await page.goto(shop+'/orders');
  await expect(page.getByRole('alert')).toHaveText('当前角色无权访问此模块。');
  await page.goto('/shops/studio/overview');
  await expect(page.getByRole('heading',{name:'无法访问该店铺'})).toBeVisible();
});

test('creates an order, confirms payment and fulfillment, then receives a partial return',async({page})=>{
  await page.goto(shop+'/orders/new');
  await choose(page,'商品 SKU','CF-006');
  await choose(page,'客户','C-301');
  await page.getByLabel('购买数量').fill('2');
  await page.getByRole('button',{name:'保存'}).click();
  for (const [action,status] of [['模拟确认支付','已支付'],['确认履约','已履约']]) {
    await page.getByRole('button',{name:action,exact:true}).click();
    await page.getByRole('dialog').getByRole('button',{name:'确认'+action}).click();
    await expect(page.getByText(status,{exact:true})).toBeVisible();
  }
  await page.getByRole('button',{name:'发起退款',exact:true}).click();
  await page.getByLabel('退款数量').fill('1');
  await page.getByLabel('退款原因').fill('部分退货');
  await page.getByRole('button',{name:'确认发起退款'}).click();
  await expect(page).toHaveURL(/\/refunds\/RF-[A-Z0-9]+$/);
  await expect(page.getByRole('definition').getByText('待验收',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'验收并入库',exact:true}).click();
  await page.getByRole('button',{name:'确认验收并入库'}).click();
  await expect(page.getByRole('definition').getByText('已验收',{exact:true})).toBeVisible();
});

test('imports stock, creates an inspection notice and saves its read state',async({page})=>{
  await page.goto(shop+'/analytics/imports/new');
  await page.getByRole('button',{name:'预览'}).click();
  await page.getByRole('button',{name:'确认导入'}).click();
  await expect(page.getByRole('heading',{name:'库存数量导入'})).toBeVisible();
  await page.goto(shop+'/inventory/INV-CF-006');
  await expect(page.getByText(/可售 27 件/)).toBeVisible();
  await page.goto(shop+'/governance/inspections/INSP-01');
  await page.getByRole('button',{name:'运行巡检',exact:true}).click();
  await page.getByRole('button',{name:'确认运行巡检'}).click();
  await expect(page.getByText(/项库存预警/)).toBeVisible();
  await page.getByRole('link',{name:'查看巡检通知'}).click();
  await page.getByRole('link',{name:'库存风险巡检',exact:true}).click();
  await page.getByRole('button',{name:'标为已读',exact:true}).click();
  await page.getByRole('button',{name:'确认标为已读'}).click();
  await expect(page.getByText('已读',{exact:true})).toBeVisible();
});

test('applies a budget proposal only after approval and execution',async({page})=>{
  await page.goto('/login');
  await choose(page,'演示角色','ads');
  await page.getByRole('button',{name:'进入演示工作区'}).click();
  await expect(page).toHaveURL(/\/shops$/);
  await page.goto(shop+'/marketing/ads/AD-01');
  await page.getByRole('button',{name:'提交预算提案'}).click();
  await page.getByLabel('新预算（元）').fill('2200');
  await page.getByLabel('提案理由').fill('补足日预算');
  await page.getByRole('button',{name:'确认提交预算提案'}).click();
  await expect(page).toHaveURL(/\/approvals\/AP-[A-Z0-9]+$/);
  await expect(page.getByRole('button',{name:'批准提案',exact:true})).toHaveCount(0);
  const proposal=page.url();
  await page.goto('/login');
  await choose(page,'演示角色','admin');
  await page.getByRole('button',{name:'进入演示工作区'}).click();
  await expect(page).toHaveURL(/\/shops$/);
  await page.goto(proposal);
  await page.getByRole('button',{name:'批准提案',exact:true}).click();
  await page.getByRole('button',{name:'确认批准提案'}).click();
  await page.getByRole('button',{name:'执行已批准提案',exact:true}).click();
  await page.getByRole('button',{name:'确认执行已批准提案'}).click();
  await page.getByRole('link',{name:'查看执行对象'}).click();
  await expect(page.getByText('¥2,200',{exact:true})).toBeVisible();
});

test('shows investigation failure and allows a fresh run from the same session',async({page})=>{
  await page.goto(shop+'/agent?demo=timeout');
  await page.getByLabel('调查问题').fill('核对利润');
  await page.getByRole('button',{name:'发送'}).click();
  await expect(page.getByRole('alert')).toContainText('模拟工具查询超时');
  await page.getByRole('button',{name:'重新调查'}).click();
  await expect(page.getByRole('link',{name:'查看报告'})).toBeVisible();
});
