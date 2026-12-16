-- Keep exact instants for partial hours. No order/line join is required on a risk read.
lock table orders,order_item in share row exclusive mode;
create table risk_tick(
    tenant_id text not null, shop_id text not null, inventory_id text not null,
    paid_at timestamptz not null, units bigint not null,
    primary key(shop_id,paid_at,inventory_id),
    foreign key(tenant_id,shop_id,inventory_id) references inventory(tenant_id,shop_id,id)
);
alter table risk_tick enable row level security;
create policy shop_boundary on risk_tick to xury_app using
    (tenant_id=scoped_tenant() and shop_id=scoped_shop());
grant select,insert,update on risk_tick to xury_app;

-- V11 already contains the hour totals. Attach the delta trigger only after backfill.
insert into risk_tick
select o.tenant_id,o.shop_id,i.inventory_id,o.paid_at,sum(i.quantity-i.refunded)
from orders o join order_item i on i.order_id=o.id where o.paid_at is not null group by 1,2,3,4;

create function roll_up_tick() returns trigger language plpgsql as $$
declare
    delta bigint := new.units - case when tg_op='UPDATE' then old.units else 0 end;
begin
    if delta<>0 then
        insert into risk_hour values
            (new.tenant_id,new.shop_id,new.inventory_id,date_trunc('hour',new.paid_at,'UTC'),delta)
        on conflict(shop_id,bucket,inventory_id) do update set units=risk_hour.units+excluded.units;
    end if;
    return null;
end $$;
create trigger tick_changed after insert or update on risk_tick
    for each row execute function roll_up_tick();

create or replace function project_payment() returns trigger language plpgsql as $$
begin
    if new.paid_at is not distinct from old.paid_at then return null; end if;
    insert into risk_tick
    select i.tenant_id,i.shop_id,i.inventory_id,x.paid,
           sum((i.quantity-i.refunded)*x.sign)
    from order_item i cross join lateral (values(old.paid_at,-1),(new.paid_at,1)) x(paid,sign)
    where i.order_id=new.id and x.paid is not null
    group by 1,2,3,4 order by 4,3
    on conflict(shop_id,paid_at,inventory_id) do update set units=risk_tick.units+excluded.units;
    return null;
end $$;


create or replace function project_lines() returns trigger language plpgsql as $$
begin
    insert into risk_tick
    select i.tenant_id,i.shop_id,i.inventory_id,o.paid_at,
           sum(i.quantity-i.refunded)*tg_argv[0]::integer
    from changed i join orders o on o.id=i.order_id where o.paid_at is not null
    group by 1,2,3,4 order by 2,4,3
    on conflict(shop_id,paid_at,inventory_id) do update set units=risk_tick.units+excluded.units;
    return null;
end $$;
-- Partial hours keep both endpoints inclusive. The middle interval is half-open.
create or replace view inventory_risk with (security_invoker=true) as
with bounds as (
    select now()-interval '14 days' lo,
           date_trunc('hour',now()-interval '14 days','UTC')+interval '1 hour' first_full,
           date_trunc('hour',now(),'UTC') last_full
), pieces as (
    select inventory_id,units from risk_hour,bounds
    where bucket>=first_full and bucket<last_full
    union all
    select inventory_id,units from risk_tick,bounds where paid_at>=lo and paid_at<first_full
    union all
    select inventory_id,units from risk_tick,bounds where paid_at>=last_full and paid_at<=now()
), sold as (
    select inventory_id,sum(units)::bigint units from pieces group by 1
)
select i.id,i.sku_id,i.available,coalesce(s.units,0) units,
       round(i.available::numeric*14/nullif(s.units,0),4) coverage
from inventory i left join sold s on i.id=s.inventory_id;
