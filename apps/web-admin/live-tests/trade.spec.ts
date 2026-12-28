import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
class Shop {
  constructor(readonly page: Page) {}
  button(name: string) {
    return this.page.getByRole('button', { name, exact: true });
  }
  field(name: string) {
    return this.page.getByLabel(name, { exact: true });
  }
  async login(user: string) {
    await this.field('账号').fill(user);
    await this.field('密码').fill(process.env.XURY_DEMO_PASSWORD!);
    await this.button('登录').click();
    await expect(this.button('退出')).toBeVisible();
  }
  async save(fields: Record<string, string>) {
    for (const [key, value] of Object.entries(fields)) await this.field(key).fill(value);
    await this.button('提交').click();
    await expect(this.button('提交')).toHaveCount(0);
  }
  async create(menu: string, fields: Record<string, string>) {
    await this.button(menu).click();
    await this.button('新增').click();
    await this.save(fields);
  }
}
test('真实店铺交易、补货审批和售后', async ({ page }) => {
  const ui = new Shop(page),
    name = '茶铺' + randomUUID().slice(0, 8);
  const errors: string[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/api/') && (r.status() >= 400 || r.fromServiceWorker())) errors.push(r.url());
  });
  await page.goto('/');
  page.setDefaultTimeout(8500);
  await ui.login('platform');
  await ui.button('开设店铺').click();
  await ui.field('首任店长').selectOption('admin');
  await ui.save({ 店铺名称: name, 店铺编码: name.slice(2) });
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await ui.button('退出').click();
  await ui.login('admin');
  await ui.field('当前店铺').selectOption({ label: name });
  await ui.create('商品分类', { 分类名称: '茶叶' });
  await ui.create('商品管理', { 商品名称: '白茶' });
  await ui.create('SKU 规格', { 规格名称: '茶包', 'SKU 编码': 'TEA', 售价: '4.35', 成本: '1.25' });
  await ui.create('客户管理', { 客户名称: '顾客' });
  await ui.create('库存导入', { 期初库存: '20' });
  await ui.button('订单管理').click();
  await ui.button('新增').click();
  await ui.button('添加商品').click();
  await ui.save({ 购买数量: '3', '购买数量 2': '1' });
  await ui.button('详情').click();
  await expect(page.getByRole('dialog').getByText('应付金额', { exact: true })).toBeVisible();
  await ui.button('关闭').click();
  await ui.button('模拟支付').click();
  await ui.save({});
  await expect(page.getByText('已支付', { exact: true })).toBeVisible();
  await page.reload();
  await expect(ui.field('当前店铺').locator('option:checked')).toHaveText(name);
  await ui.button('经营概览').click();
  await expect(page.getByRole('region', { name: '销售趋势' }).locator('canvas')).toBeVisible();
  await ui.field('统计区间').selectOption('fortnight');
  await expect(page.locator('tr[id^="sales-"]')).toHaveCount(28);
  await ui.field('统计区间').selectOption('week');
  await expect(page.locator('tr[id^="sales-"]')).toHaveCount(14);
  await expect(page.getByText('¥12.40', { exact: true })).toBeVisible();
  await ui.button('库存管理').click();
  await expect(page.getByRole('cell', { name: '16', exact: true })).toHaveCount(2);
  await ui.button('申请补货').click();
  await ui.save({ 补货数量: '3' });
  await ui.button('成员管理').click();
  await ui.button('新增').click();
  await ui.field('岗位').selectOption('admin');
  await ui.save({ '用户 ID': 'reviewer' });
  await ui.button('退出').click();
  await ui.login('reviewer');
  await ui.field('当前店铺').selectOption({ label: name });
  await ui.button('审批中心').click();
  await ui.button('通过').click();
  await ui.save({});
  await ui.button('执行').click();
  await ui.save({});
  await ui.button('补货任务').click();
  await ui.button('确认入库').click();
  await ui.save({});
  await ui.button('订单管理').click();
  await ui.button('履约').click();
  await ui.save({});
  await ui.button('退款').click();
  await ui.save({ 退款数量: '1' });
  await ui.button('退款记录').click();
  await ui.button('验收').click();
  await ui.save({});
  await ui.button('经营概览').click();
  await expect(page.getByRole('region', { name: '销售趋势' }).locator('canvas')).toBeVisible();
  await ui.field('统计区间').selectOption('fortnight');
  await expect(page.locator('tr[id^="sales-"]')).toHaveCount(28);
  await ui.field('统计区间').selectOption('week');
  await expect(page.locator('tr[id^="sales-"]')).toHaveCount(14);
  await expect(page.getByText('¥9.30', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
test('促销、预算委托审批及撤权', async ({ page }) => {
  const ui = new Shop(page),
    name = '营销' + randomUUID().slice(0, 8);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  await page.goto('/');
  page.setDefaultTimeout(12000);
  await ui.login('platform');
  await ui.button('开设店铺').click();
  await ui.field('首任店长').selectOption('admin');
  await ui.save({ 店铺名称: name, 店铺编码: name.slice(2) });
  await ui.button('退出').click();
  await ui.login('admin');
  await ui.field('当前店铺').selectOption({ label: name });
  await ui.create('促销活动', {
    活动名称: '双周优惠',
    优惠金额: '1.25',
    开始日期: '2020-01-01',
    结束日期: '2099-01-01',
  });
  await ui.create('广告计划', { 计划名称: '茶叶推广' });
  await ui.button('调整预算').click();
  await ui.save({ 新预算: '100' });
  await ui.button('成员管理').click();
  await ui.button('新增').click();
  await ui.field('岗位').selectOption('ads');
  await ui.field('授予审批权').selectOption('true');
  await ui.save({ '用户 ID': 'operator' });
  await ui.create('定时巡检', { 规则名称: '库存检查', 风险阈值: '5' });
  await ui.button('巡检').click();
  await ui.save({});
  await ui.button('站内通知').click();
  await ui.button('标记已读').click();
  await ui.save({});
  for (const name of [
    '角色与权限',
    '操作审计',
    '投递异常',
    '执行回执',
    '广告表现',
    '广告日统计',
    '库存风险',
    '库存流水',
  ]) {
    await ui.button(name).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(page.getByText('加载中…', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
  await ui.button('退出').click();
  await ui.login('operator');
  await ui.field('当前店铺').selectOption({ label: name });
  await expect(ui.button('客户管理')).toHaveCount(0);
  await ui.button('审批中心').click();
  await ui.button('通过').click();
  await ui.save({});
  await expect(ui.button('执行')).toHaveCount(0);
  await ui.button('退出').click();
  await ui.login('admin');
  await ui.field('当前店铺').selectOption({ label: name });
  await ui.button('审批中心').click();
  await ui.button('执行').click();
  await ui.save({});
  await ui.button('核对回执').click();
  await ui.save({});
  await ui.button('广告计划').click();
  await expect(page.getByRole('cell', { name: /^100(\.00)?$/ })).toBeVisible();
  await ui.button('调整预算').click();
  await ui.save({ 新预算: '200' });
  await ui.button('成员管理').click();
  await page
    .getByRole('row')
    .filter({ hasText: 'operator' })
    .getByRole('button', { name: '编辑' })
    .click();
  await ui.field('授予审批权').selectOption('false');
  await ui.save({});
  await ui.button('退出').click();
  await ui.login('operator');
  await ui.field('当前店铺').selectOption({ label: name });
  await ui.button('审批中心').click();
  await expect(page.getByText('待处理', { exact: true })).toBeVisible();
  await expect(ui.button('通过')).toHaveCount(0);
  expect(errors).toEqual([]);
});
