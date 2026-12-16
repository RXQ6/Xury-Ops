\set ON_ERROR_STOP on
-- Run as the database owner in an isolated demo database, with -v shop=...
begin;
set local statement_timeout = '90s';
set local role xury_app;
select set_config('app.tenant','demo',true),set_config('app.shop',:'shop',true);
select 1 / (count(*) > 0)::int has_paid_orders from orders where paid_at is not null;
\timing on
create temporary view daily_truth as
  select moment::date d, sum(gmv) gmv, sum(revenue) revenue,
         case when bool_or(cost is null) then null else sum(cost) end cost,
         sum(spend) spend, sum(expense) expense
  from operating_facts group by 1;
-- Independent oracle: compare all measures, including nulls and days that disappeared.
create temporary view mismatch as
  with actual as (select d,gmv,revenue,cost,spend,expense from sales_day)
  (table actual except all table daily_truth)
  union all
  (table daily_truth except all table actual);

select refresh_sales();
select 1 / (not exists(select from sales_dirty) and not exists(select from mismatch))::int initial_match;
savepoint before_adjustment;
insert into operating_cost(business_date,amount) values (date '2026-12-01',12.34);
select 1 / (exists(select from sales_dirty) and exists(select from mismatch))::int late_change_detected;
select 1 / refresh_sales()::int refreshed;
select 1 / (not exists(select from mismatch))::int rebuilt_match;
rollback to before_adjustment;
select 1 / (not exists(select from sales_dirty) and not exists(select from mismatch))::int rollback_match;

-- Administrative timezone corrections invalidate every day, including dates that become empty.
reset role;
update shop set timezone=case when timezone='Pacific/Honolulu' then 'Asia/Shanghai'
                              else 'Pacific/Honolulu' end where id=:'shop' and tenant_id='demo';
set local role xury_app;
select 1 / refresh_sales()::int timezone_refreshed;
select 1 / (not exists(select from sales_dirty) and not exists(select from mismatch))::int timezone_match;
rollback;
