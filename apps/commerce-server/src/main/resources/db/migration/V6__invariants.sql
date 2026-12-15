-- Enforce transition outcomes even when the write path is changed.
alter table orders add constraint valid_settlement check (
    (status in ('PENDING_PAYMENT','CANCELLED','CLOSED') and paid_at is null)
    or (status in ('PAID','FULFILLED') and paid_at is not null)
);
alter table order_item add constraint valid_line check (
    amount between 0 and quantity*price and (cost is null or cost>=0)
);
alter table approvals add constraint valid_decision check (
    (status='PENDING' and reviewer is null)
    or (status in ('APPROVED','REJECTED','EXECUTED') and reviewer is not null)
);
alter table refunds add constraint valid_receipt check (
    (status='RECEIVED' and received_at is not null and saleable is not null)
    or (status in ('WAREHOUSE_CHECK','AWAITING_RETURN') and received_at is null and saleable is null)
);
alter table ledger add constraint valid_movement check (
    (kind='RESERVE' and reserved_delta>0 and on_hand_delta=0)
    or (kind='PAID' and reserved_delta<0 and on_hand_delta=reserved_delta)
    or (kind in ('CLOSED','CANCELLED') and reserved_delta<0 and on_hand_delta=0)
    or (kind in ('RESTOCK','RETURN') and on_hand_delta>0 and reserved_delta=0)
    or (kind='IMPORT' and reserved_delta=0)
);
create index orders_customer on orders(shop_id,customer_id);
create index approvals_status on approvals(shop_id,status,id);
create index refund_dates on refunds(shop_id,created_at);
create index ad_days_dates on ad_days(shop_id,business_date);
