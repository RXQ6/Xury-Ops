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
create temporary table day_trial on commit drop as select * from daily_truth;
create temporary view mismatch as
  (select * from day_trial except all select * from daily_truth)
  union all
  (select * from daily_truth except all select * from day_trial);
select 1 / (count(*)=0)::int initial_match from mismatch;
insert into operating_cost(business_date,amount) values (date '2026-12-01',12.34);
select 1 / (count(*)>0)::int late_change_detected from mismatch;
delete from day_trial where d=date '2026-12-01';
insert into day_trial select * from daily_truth where d=date '2026-12-01';
select 1 / (count(*)=0)::int rebuilt_match from mismatch;
explain (analyze,buffers,timing off) select * from daily_truth order by d;
explain (analyze,buffers,timing off) select * from day_trial order by d;
rollback;
