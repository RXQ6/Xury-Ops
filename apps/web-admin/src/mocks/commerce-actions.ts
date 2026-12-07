import { inventoryAvailable, inventoryRisk, type BusinessRecord, type Resource, type Value } from '../api/commerce';
import { addRecord, BusinessError, loadData, locate, records, today } from './commerce-store';

type Data = ReturnType<typeof loadData>;
type Input = Record<string, Value>;

function requireState(condition: unknown, message: string): asserts condition {
  if (!condition) throw new BusinessError(409,message);
}

function positiveInteger(value: Value, message: string) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new BusinessError(422,message);
  return amount;
}

function inventoryFor(data: Data, shopId: string, skuId: Value) {
  const inventory = data.inventory.find(item => item.shopId === shopId && item.skuId === skuId);
  requireState(inventory,'该 SKU 尚未建立库存记录。');
  return inventory;
}

function ledger(data: Data, shopId: string, inventoryId: string, orderId: string, name: string, delta: number) {
  addRecord(data,'ledger',shopId,'L',{ name, inventoryId, orderId, delta, createdAt:today, status:name });
}

export function placeOrder(data: Data, shopId: string, input: Input) {
  const sku = locate(data,'skus',shopId,String(input.skuId));
  const product = locate(data,'products',shopId,String(sku.productId));
  requireState(product.status === '在售' && sku.status === '启用','该商品当前不可售。');
  const customer = locate(data,'customers',shopId,String(input.customerId));
  const inventory = inventoryFor(data,shopId,sku.id);
  const quantity = positiveInteger(input.quantity,'购买数量须为正整数。');
  requireState(inventoryAvailable(inventory) >= quantity,'可售库存不足。');
  const order = addRecord(data,'orders',shopId,'SO',{ name:product.name, customerId:customer.id, skuId:sku.id, quantity, amount:Number(sku.price)*quantity, status:'待支付', createdAt:today, refunded:0, refundedQuantity:0 });
  inventory.reserved = Number(inventory.reserved) + quantity;
  ledger(data,shopId,inventory.id,order.id,'订单预占',quantity);
  return order;
}

function orderAction(data: Data, shopId: string, record: BusinessRecord, action: string, input: Input) {
  const inventory = inventoryFor(data,shopId,record.skuId);
  const quantity = Number(record.quantity);
  switch (action) {
    case 'pay':
      requireState(record.status === '待支付','仅待支付订单可以确认支付。');
      requireState(Number(inventory.reserved) >= quantity,'库存预占记录不足。');
      inventory.reserved = Number(inventory.reserved)-quantity;
      inventory.onHand = Number(inventory.onHand)-quantity;
      record.status = '已支付';
      ledger(data,shopId,inventory.id,record.id,'支付扣减',-quantity);
      return record;
    case 'cancel':
      requireState(record.status === '待支付','仅待支付订单可以取消。');
      requireState(Number(inventory.reserved) >= quantity,'库存预占记录不足。');
      inventory.reserved = Number(inventory.reserved)-quantity;
      record.status = '已取消';
      ledger(data,shopId,inventory.id,record.id,'取消释放',-quantity);
      return record;
    case 'fulfill':
      requireState(record.status === '已支付','仅已支付订单可以确认履约。');
      record.status = '已履约';
      return record;
    case 'refund': {
      requireState(['已支付','已履约'].includes(String(record.status)),'该订单不可退款。');
      const returned = positiveInteger(input.quantity,'退款数量须为正整数。');
      const refundAmount = Math.round(Number(record.amount) / quantity * returned * 100) / 100;
      requireState(returned + Number(record.refundedQuantity ?? 0) <= quantity,'退款数量超过订单剩余数量。');
      record.refunded = Number(record.refunded ?? 0) + refundAmount;
      record.refundedQuantity = Number(record.refundedQuantity ?? 0)+returned;
      return addRecord(data,'refunds',shopId,'RF',{ name:record.name, skuId:record.skuId, orderId:record.id, quantity:returned, amount:refundAmount, description:String(input.description ?? ''), createdAt:today, status:record.status==='已履约'?'待验收':'无需入库' });
    }
    default: throw new BusinessError(405,'此操作暂不支持。');
  }
}

function approvalAction(data: Data, shopId: string, record: BusinessRecord, action: string) {
  if (action === 'approve' || action === 'reject') {
    requireState(record.status === '待审批' && String(record.expiresAt) >= today,'提案已处理或过期。');
    record.status = action === 'approve' ? '已批准' : '已拒绝';
    record.decidedAt = today;
    return record;
  }
  if (action === 'reconcile') {
    requireState(record.status === '待核对' && record.kind === 'budget','该提案无需核对。');
    const plan=locate(data,'ads',shopId,String(record.targetId));
    requireState(Number(plan.budget) === Number(record.before),'计划预算已变化，请人工核对实际回执。');
    record.status='已批准';
    record.description='已核对预算仍为原值，可重新发起模拟执行。';
    return record;
  }
  if (action !== 'execute') throw new BusinessError(405,'审批操作无效。');
  if (record.status === '已执行') return locate(data,'receipts',shopId,String(record.receiptId));
  requireState(record.status === '已批准','只有已批准的提案可以执行。');
  let target: BusinessRecord;
  if (record.kind === 'restock') {
    const inventory = locate(data,'inventory',shopId,String(record.targetId));
    target = addRecord(data,'purchase-tasks',shopId,'PO',{ name:inventory.name, skuId:inventory.skuId, quantity:record.after, status:'待入库', approvalId:record.id, createdAt:today });
  } else if (record.kind === 'budget') {
    target = locate(data,'ads',shopId,String(record.targetId));
    requireState(Number(target.budget) === Number(record.before),'预算已变更，请重新提交提案。');
    target.budget = record.after;
  } else throw new BusinessError(422,'未知提案类型。');
  const receipt = addRecord(data,'receipts',shopId,'OP',{ name:record.name, approvalId:record.id, targetId:target.id, kind:record.kind, status:'模拟执行完成', createdAt:today, before:record.before, after:record.after });
  record.status = '已执行';
  record.receiptId = receipt.id;
  return receipt;
}

export function propose(data: Data, shopId: string, input: Input) {
  const kind = String(input.kind);
  if (kind !== 'restock' && kind !== 'budget') throw new BusinessError(422,'请选择有效的提案类型。');
  const target = locate(data,kind==='restock'?'inventory':'ads',shopId,String(input.targetId));
  const after = positiveInteger(input.after,kind==='restock'?'补货数量须为正整数。':'模拟预算须为正整数。');
  const description = String(input.description ?? '').trim();
  if (!description) throw new BusinessError(422,'请填写提案理由。');
  return addRecord(data,'approvals',shopId,'AP',{ name:target.name+(kind==='restock'?'补货':'预算变更'), kind, targetId:target.id, before:kind==='restock'?0:target.budget, after, description, status:'待审批', createdAt:today, expiresAt:'2026-12-07' });
}

export function command(data: Data, shopId: string, resource: Resource, id: string, action: string, input: Input) {
  const record = locate(data,resource,shopId,id);
  if (resource === 'orders') return orderAction(data,shopId,record,action,input);
  if (resource === 'approvals') return approvalAction(data,shopId,record,action);
  if (resource === 'refunds' && action === 'receive') {
    requireState(record.status === '待验收','仅待验收的退货可入库。');
    const inventory = inventoryFor(data,shopId,record.skuId);
    inventory.onHand = Number(inventory.onHand) + Number(record.quantity);
    ledger(data,shopId,inventory.id,String(record.orderId),'退货入库',Number(record.quantity));
    record.status = '已验收';
    return record;
  }
  if (resource === 'purchase-tasks' && action === 'receive') {
    requireState(record.status === '待入库','补货任务已处理。');
    const inventory = inventoryFor(data,shopId,record.skuId);
    inventory.onHand = Number(inventory.onHand) + Number(record.quantity);
    ledger(data,shopId,inventory.id,'','补货入库',Number(record.quantity));
    record.status = '已入库';
    return record;
  }
  if (resource === 'inspections' && action === 'run') {
    requireState(record.status === '已启用','请先启用巡检规则。');
    const risky = records(data,'inventory',shopId).filter(item => {
      const sales = Number(item.dailySales);
      return sales > 0 && inventoryAvailable(item) / sales < Number(record.threshold);
    });
    record.lastResult = risky.length + ' 项库存预警';
    record.lastRun = today;
    return addRecord(data,'notices',shopId,'NT',{ name:record.name, description:'发现 '+risky.length+' 项库存预警。', status:'未读', createdAt:today });
  }
  if (resource === 'notices' && action === 'read') {
    record.status = '已读';
    return record;
  }
  throw new BusinessError(405,'此操作暂不支持。');
}

export function importInventory(data: Data, shopId: string, csv: string) {
  const [header,...rows] = csv.trim().split(/\r?\n/);
  if (header?.trim() !== 'skuId,onHand' || !rows.length || rows.length > 200) throw new BusinessError(422,'请使用 skuId,onHand 表头并填写 1–200 行。');
  const updates = rows.map((line,index) => {
    const parts = line.split(',').map(part => part.trim());
    const inventory = data.inventory.find(record => record.shopId === shopId && record.skuId === parts[0]);
    if (parts.length !== 2 || !inventory || !/^\d+$/.test(parts[1]) || !Number.isSafeInteger(Number(parts[1])) || Number(parts[1]) < Number(inventory.reserved)) throw new BusinessError(422,'第 '+String(index+2)+' 行 SKU 或数量无效，现货不得低于预占。');
    return { inventory, next:Number(parts[1]) };
  });
  if (new Set(updates.map(update => update.inventory.id)).size !== updates.length) throw new BusinessError(422,'导入文件存在重复 SKU。');
  for (const { inventory,next } of updates) {
    ledger(data,shopId,inventory.id,'','导入调整',next-Number(inventory.onHand));
    inventory.onHand = next;
  }
  return addRecord(data,'imports',shopId,'IM',{ name:'库存数量导入', status:'已完成', rows:rows.length, createdAt:today });
}

export function riskSuggestion(stock: BusinessRecord) {
  const average = Number(stock.dailySales);
  return { status:inventoryRisk(stock), coverDays:average ? inventoryAvailable(stock)/average : null, suggestion:Math.max(0,Math.ceil(average*(Number(stock.leadDays)+2)-inventoryAvailable(stock))) };
}
