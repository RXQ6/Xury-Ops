\set ON_ERROR_STOP on
-- Run only against a disposable migrated database with the demo tenant.
-- Opt in ONLY on a disposable demo database with -v persist_http_fixture=1.
-- Default rollback preserves business rows, but ANALYZE, WAL and allocated space persist.
begin;
\if :{?sku_count}
select 1 / (:'sku_count'::int between 2 and 1000)::int valid_sku_count;
\if :{?persist_http_fixture}
\echo Multi-SKU fixtures require rollback mode
select 1/0;
\endif
\else
\set sku_count 1
\endif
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
insert into inventory(warehouse_id,sku_id,on_hand,reserved) values (:'wh',:'sku',20,0) returning id as stock \gset
insert into skus(name,product_id,code,price,cost)
select 'Test',:'prod','TEST-'||g,5,2 from generate_series(1,:sku_count-1) g;
insert into inventory(warehouse_id,sku_id,on_hand,reserved)
select :'wh',id,20,0 from skus where product_id=:'prod' and id<>:'sku';
create temp table fixture as
select row_number() over(order by s.code)-1 slot,s.id sku,i.id stock,s.code
from skus s join inventory i on i.sku_id=s.id where s.product_id=:'prod';
analyze fixture;
update inventory i set on_hand=20+x.qty,reserved=x.qty from (
 select f.stock,count(*) qty from generate_series(100,:n,100) g
 join fixture f on f.slot=((g+g/100)%:sku_count) group by f.stock
) x where i.id=x.stock;
insert into customers(id,name) select scoped_shop()||'-client-'||g,'Test' from generate_series(0,999) g;
\timing on
select format($batch$
insert into orders(id,customer_id,created_at,status,paid_at,expires_at,original_amount,payable_amount,discount_amount,merchant_discount)
select scoped_shop()||'-order-'||lpad(g::text,8,'0'),scoped_shop()||'-client-'||(g%%1000),
  moment,case when pending then 'PENDING_PAYMENT' else 'PAID' end,
  case when not pending then moment end,moment+interval '30 minutes',5,5,0,0
from (select g,g%%100=0 pending, now()-case when g%%100=0 then 0 else g%%90 end * interval '1 day'
      -case when g%%100=0 or %s=1 then 0 else (g*71)%%86400 end * interval '1 second' moment
      from generate_series(%s,%s) g) x;
$batch$,:sku_count,lo,least(lo+49999,:n)) from generate_series(1,:n,50000) lo \gexec
-- Refresh parent statistics before child FK lookups. Prefer indexes for fixture loading
-- only, then restore the planner defaults before any EXPLAIN or reconciliation.
analyze orders;
set local enable_seqscan=off;
select format($batch$
insert into order_item(order_id,sku_id,inventory_id,name,code,quantity,price,cost,amount)
select scoped_shop()||'-order-'||lpad(g::text,8,'0'),f.sku,f.stock,'Test',f.code,1,5,2,5 from generate_series(%s,%s) g
join fixture f on f.slot=((g+g/100)%%%s);
$batch$,lo,least(lo+49999,:n),:sku_count) from generate_series(1,:n,50000) lo \gexec
set local enable_seqscan=default;
analyze order_item;
\if :{?persist_http_fixture}
\if :persist_http_fixture
-- Historical sample is synthetic. Establish an opening balance before exercising live writes.
insert into shop_member(tenant_id,shop_id,user_id,role) values ('demo',:'sid','admin','admin');
insert into ledger(inventory_id,source_id,kind,on_hand_delta,reserved_delta)
values (:'stock',:'sid','IMPORT',:n/100+20,0);
insert into ledger(inventory_id,order_id,source_id,kind,on_hand_delta,reserved_delta)
select :'stock',id,id,'RESERVE',0,1 from orders where shop_id=:'sid' and status='PENDING_PAYMENT';
update orders set expires_at=now()+interval '7 days' where shop_id=:'sid' and status='PENDING_PAYMENT';
set local role xury_app;
select 1 / refresh_sales()::int refreshed;
select 1 / (sum(revenue)=:n*0.99*5 and sum(cost)=:n*0.99*2)::int correct_profit from sales_day;
commit;
\echo HTTP_FIXTURE :sid
\quit
\endif
\endif
set local role xury_app;
-- Make incorrect sums fail the run instead of silently timing a wrong query.
select 1 / (sum(revenue)=:n*0.99*5 and sum(cost)=:n*0.99*2)::int correct_profit from operating_facts;
select 1 / (sum(payable_amount)=:n*0.99*5)::int correct_customer_total from orders where paid_at is not null;
with truth as (
 select i.inventory_id,count(*) units from order_item i join orders o on o.id=i.order_id
 where o.paid_at between now()-interval '14 days' and now() group by i.inventory_id
)
select 1 / (count(*)=:sku_count and bool_and(r.units=coalesce(t.units,0) and r.available=20))::int correct_inventory
from inventory_risk r left join truth t on t.inventory_id=r.id;
\echo old_pending
explain (analyze,buffers,timing off) select count(*) filter(where status='PENDING_PAYMENT') from orders;
\echo scoped_pending
explain (analyze,buffers,timing off) select count(*) from orders where status='PENDING_PAYMENT';
\echo recent_sales
explain (analyze,buffers,timing off) select moment::date,sum(revenue),sum(cost) from operating_facts
where moment >= (now() at time zone 'Asia/Shanghai')::date-13 group by 1;
-- Time the actual persistent path, including ticket consumption and an exact comparison.
\echo refresh_sales
select 1 / refresh_sales()::int refreshed;
select 1 / (not exists(select from sales_dirty))::int clean;
create temporary view daily_truth as select * from sales_truth('-infinity','infinity');
create temporary view difference as
  with actual as (select d,gmv,revenue,cost,spend,expense from sales_day)
  (table actual except table daily_truth) union all (table daily_truth except table actual);
select 1 / (not exists(select from difference))::int all_days_match;
\echo cached_sales
explain (analyze,buffers,timing off) select exists(select from sales_dirty);
explain (analyze,buffers,timing off) select d,sum(revenue),sum(cost) from sales_day
where d >= (now() at time zone 'Asia/Shanghai')::date-13 group by 1;
insert into operating_cost(business_date,amount) values ((now() at time zone 'Asia/Shanghai')::date-7,10);
select 1 / (exists(select from sales_dirty) and exists(select from difference))::int stale_detected;
\echo late_correction
select 1 / refresh_sales()::int refreshed;
select 1 / (not exists(select from difference))::int correction_matches;
rollback;
