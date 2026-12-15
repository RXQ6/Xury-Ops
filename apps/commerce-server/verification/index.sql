-- Isolated planner experiment. This table has no business rows, RLS or foreign keys.
begin;
create temporary table deadline_bench as
select i as id, timestamp '2026-01-01' + i*interval '1 second' as expires_at,
case when i%100=0 then 'PENDING_PAYMENT' else 'PAID' end as status
from generate_series(1,1000000) i;
create index deadline_all on deadline_bench(expires_at,id);
analyze deadline_bench;
explain (analyze,buffers) select id from deadline_bench where status='PENDING_PAYMENT'
and expires_at < timestamp '2026-01-10' order by expires_at,id limit 50;
create index deadline_partial on deadline_bench(expires_at,id) where status='PENDING_PAYMENT';
analyze deadline_bench;
explain (analyze,buffers) select id from deadline_bench where status='PENDING_PAYMENT'
and expires_at < timestamp '2026-01-10' order by expires_at,id limit 50;
select relname,pg_relation_size(oid) bytes from pg_class
where oid in ('deadline_all'::regclass,'deadline_partial'::regclass) order by bytes desc;
rollback;
