-- Freeze writes while installing triggers and taking a consistent initial projection.
lock table orders,order_item in share row exclusive mode;
create index orders_shop_page on orders(tenant_id,shop_id,id desc);

create table order_counts(
    tenant_id text not null, shop_id text not null, shard integer not null,
    n bigint not null check(n>=0), primary key(shop_id,shard),
    foreign key(tenant_id,shop_id) references shop(tenant_id,id)
);
create table risk_hour(
    tenant_id text not null, shop_id text not null, inventory_id text not null,
    bucket timestamptz not null, units bigint not null,
    primary key(shop_id,bucket,inventory_id),
    foreign key(tenant_id,shop_id,inventory_id) references inventory(tenant_id,shop_id,id)
);
do $$
declare t text;
begin
    foreach t in array array['order_counts','risk_hour'] loop
        execute format('alter table %I enable row level security',t);
        execute format('create policy shop_boundary on %I to xury_app using
          (tenant_id=scoped_tenant() and shop_id=scoped_shop())',t);
        execute format('grant select,insert,update on %I to xury_app',t);
    end loop;
end $$;

-- Use the first byte of a stable digest (PostgreSQL hash functions can change across upgrades).
insert into order_counts
select tenant_id,shop_id,get_byte(decode(md5(id),'hex'),0)%32,count(*)
from orders group by 1,2,3;
insert into risk_hour
select o.tenant_id,o.shop_id,i.inventory_id,date_trunc('hour',o.paid_at,'UTC'),sum(i.quantity-i.refunded)
from orders o join order_item i on i.order_id=o.id where o.paid_at is not null group by 1,2,3,4;

create function project_order_count() returns trigger language plpgsql as $$
begin
    if tg_op='INSERT' then
        insert into order_counts
        select tenant_id,shop_id,get_byte(decode(md5(id),'hex'),0)%32,count(*)
        from changed group by 1,2,3 order by 2,3
        on conflict(shop_id,shard) do update set n=order_counts.n+excluded.n;
    else
        update order_counts c set n=c.n-b.n
        from (select shop_id,get_byte(decode(md5(id),'hex'),0)%32 shard,count(*) n
              from changed group by 1,2) b where c.shop_id=b.shop_id and c.shard=b.shard;
    end if;
    return null;
end $$;
create trigger orders_count_new after insert on orders referencing new table as changed
    for each statement execute function project_order_count();
create trigger orders_count_old after delete on orders referencing old table as changed
    for each statement execute function project_order_count();

-- Orders cannot change identity or ownership. Order rows serialize payment and refund.
create function order_identity() returns trigger language plpgsql as $$
begin
    if (old.tenant_id,old.shop_id,old.id) is distinct from (new.tenant_id,new.shop_id,new.id) then
        raise exception 'immutable order identity';
    end if;
    return new;
end $$;
create trigger immutable_order before update of tenant_id,shop_id,id on orders
    for each row execute function order_identity();

create function project_payment() returns trigger language plpgsql as $$
begin
    if new.paid_at is not distinct from old.paid_at then return null; end if;
    insert into risk_hour
    select i.tenant_id,i.shop_id,i.inventory_id,date_trunc('hour',x.paid,'UTC'),
           sum((i.quantity-i.refunded)*x.sign)
    from order_item i cross join lateral (values(old.paid_at,-1),(new.paid_at,1)) x(paid,sign)
    where i.order_id=new.id and x.paid is not null
    group by 1,2,3,4 order by 4,3
    on conflict(shop_id,bucket,inventory_id) do update set units=risk_hour.units+excluded.units;
    return null;
end $$;
create trigger payment_changed after update of paid_at on orders
    for each row execute function project_payment();

create function project_lines() returns trigger language plpgsql as $$
begin
    insert into risk_hour
    select i.tenant_id,i.shop_id,i.inventory_id,date_trunc('hour',o.paid_at,'UTC'),
           sum(i.quantity-i.refunded)*tg_argv[0]::integer
    from changed i join orders o on o.id=i.order_id where o.paid_at is not null
    group by 1,2,3,4 order by 2,4,3
    on conflict(shop_id,bucket,inventory_id) do update set units=risk_hour.units+excluded.units;
    return null;
end $$;
create trigger risk_insert after insert on order_item referencing new table as changed
    for each statement execute function project_lines('1');
create trigger risk_delete after delete on order_item referencing old table as changed
    for each statement execute function project_lines('-1');
create trigger risk_old after update on order_item referencing old table as changed
    for each statement execute function project_lines('-1');
create trigger risk_new after update on order_item referencing new table as changed
    for each statement execute function project_lines('1');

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
    select i.inventory_id,i.quantity-i.refunded from orders o
    join order_item i on i.order_id=o.id cross join bounds
    where o.paid_at>=lo and o.paid_at<first_full
    union all
    select i.inventory_id,i.quantity-i.refunded from orders o
    join order_item i on i.order_id=o.id cross join bounds
    where o.paid_at>=last_full and o.paid_at<=now()
), sold as (
    select inventory_id,sum(units)::bigint units from pieces group by 1
)
select i.id,i.sku_id,i.available,coalesce(s.units,0) units,
       round(i.available::numeric*14/nullif(s.units,0),4) coverage
from inventory i left join sold s on i.id=s.inventory_id;
