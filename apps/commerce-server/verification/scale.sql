\set ON_ERROR_STOP on
-- Run only against a disposable migrated database with the demo tenant.
-- Rollback preserves business rows, but ANALYZE, WAL and allocated space persist.
begin;
set local statement_timeout='300s';
set local lock_timeout='5s';
select 1 / (:'n'::int in (1000,10000,100000,1000000))::int valid_size;
insert into shop(tenant_id,name,code,timezone,currency)
values ('demo','SQL scale test','scale-'||uuidv7(),'Asia/Shanghai','CNY') returning id as sid \gset
select set_config('app.tenant','demo',true),set_config('app.shop',:'sid',true);
insert into warehouse(name) values ('Test') returning id as wh \gset
insert into categories(name) values ('Test') returning id as cat \gset
insert into products(category,name) values (:'cat','Test') returning id as prod \gset
insert into skus(name,product_id,code,price,cost) values ('Test',:'prod','TEST',5,2) returning id as sku \gset
insert into inventory(warehouse_id,sku_id,on_hand,reserved) values (:'wh',:'sku',:n/100+20,:n/100) returning id as stock \gset
insert into customers(id,name) select 'client-'||g,'Test' from generate_series(0,999) g;
\timing on
select format($batch$
insert into orders(id,customer_id,created_at,status,paid_at,expires_at,original_amount,payable_amount,discount_amount,merchant_discount)
select 'test-'||lpad(g::text,8,'0'),'client-'||(g%%1000),
  moment,case when pending then 'PENDING_PAYMENT' else 'PAID' end,
  case when not pending then moment end,moment+interval '30 minutes',5,5,0,0
from (select g,g%%100=0 pending, now()-case when g%%100=0 then 0 else g%%90 end * interval '1 day' moment
      from generate_series(%s,%s) g) x;
$batch$,lo,least(lo+49999,:n)) from generate_series(1,:n,50000) lo \gexec
-- Refresh parent statistics before child FK lookups. Prefer indexes for fixture loading
-- only, then restore the planner defaults before any EXPLAIN or reconciliation.
analyze orders;
set local enable_seqscan=off;
select format($batch$
insert into order_item(order_id,sku_id,inventory_id,name,code,quantity,price,cost,amount)
select 'test-'||lpad(g::text,8,'0'),%L,%L,'Test','TEST',1,5,2,5 from generate_series(%s,%s) g;
$batch$,:'sku',:'stock',lo,least(lo+49999,:n)) from generate_series(1,:n,50000) lo \gexec
set local enable_seqscan=default;
analyze order_item;
set local role xury_app;
-- Make incorrect sums fail the run instead of silently timing a wrong query.
select 1 / (sum(revenue)=:n*0.99*5 and sum(cost)=:n*0.99*2)::int correct_profit from operating_facts;
select 1 / (sum(payable_amount)=:n*0.99*5)::int correct_customer_total from orders where paid_at is not null;
select 1 / (units=(select count(*) from generate_series(1,:n) g where g%90<=14 and g%100<>0)
          and available=20)::int correct_inventory from inventory_risk where id=:'stock';
\echo old_pending
explain (analyze,buffers,timing off) select count(*) filter(where status='PENDING_PAYMENT') from orders;
\echo scoped_pending
explain (analyze,buffers,timing off) select count(*) from orders where status='PENDING_PAYMENT';
\echo recent_sales
explain (analyze,buffers,timing off) select moment::date,sum(revenue),sum(cost) from operating_facts
where moment >= (now() at time zone 'Asia/Shanghai')::date-13 group by 1;
-- Compare a transaction-local daily aggregate and late adjustment on the same fixture.
create temporary view daily_truth as
  select moment::date d,sum(gmv) gmv,sum(revenue) revenue,
    case when bool_or(cost is null) then null else sum(cost) end cost,
    sum(spend) spend, sum(expense) expense from operating_facts group by 1;
create temporary table day_trial on commit drop as select * from daily_truth;
select 1 / (sum(revenue)=:n*0.99*5 and sum(cost)=:n*0.99*2)::int correct_rollup from day_trial;
explain (analyze,buffers,timing off) select d,revenue,cost from day_trial where d >= (now() at time zone 'Asia/Shanghai')::date-13;
rollback;
