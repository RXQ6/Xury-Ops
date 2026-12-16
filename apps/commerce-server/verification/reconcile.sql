\set ON_ERROR_STOP on
-- Read-only differential checks against the original order and line tables.
begin isolation level repeatable read read only;
set local role xury_app;
select set_config('app.tenant','demo',true),set_config('app.shop',:'shop',true);
with actual as (select count(*) n from orders),
     cached as (select coalesce(sum(n),0) n from order_counts)
select actual.n orders,1/(actual.n>0 and actual.n=cached.n)::int exact_count from actual,cached;
with sales as (
    select inventory_id,sum(quantity-refunded) units from order_item i join orders o on o.id=i.order_id
    where o.paid_at between now()-interval '14 days' and now() group by inventory_id
), mismatches as (
    select 1 from inventory_risk r full join sales s on s.inventory_id=r.id
    where r.id is null or r.units<>coalesce(s.units,0)
)
select 1/(not exists(table mismatches))::int exact_risk;
with balances as (
    select inventory_id,sum(on_hand_delta) stock,sum(reserved_delta) held from ledger group by inventory_id
), pending as (
    select inventory_id,sum(quantity) units from order_item i join orders o on i.order_id=o.id
    where o.status='PENDING_PAYMENT' group by inventory_id
)
select 1/bool_and(i.on_hand=coalesce(b.stock,0) and i.reserved=coalesce(b.held,0)
          and i.reserved=coalesce(p.units,0))::int exact_inventory
from inventory i left join balances b on b.inventory_id=i.id left join pending p on p.inventory_id=i.id;
rollback;
