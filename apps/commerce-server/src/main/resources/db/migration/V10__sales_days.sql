-- Cache only nonempty days. An absent day is zero only when the shop has no dirty rows.
create table sales_day (
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    d date not null, gmv numeric not null, revenue numeric not null, cost numeric,
    spend numeric not null, expense numeric not null,
    primary key(shop_id,d), foreign key(tenant_id,shop_id) references shop(tenant_id,id)
);

-- Independent tickets avoid a shared hot row on every payment. An empty payload means rebuild.
create table sales_dirty (
    tenant_id text not null, shop_id text not null, instant timestamptz, business_date date,
    order_id text, item_id text,
    foreign key(tenant_id,shop_id) references shop(tenant_id,id)
);
create index dirty_by_shop on sales_dirty(shop_id);
create index returned_item on refunds(shop_id,item_id) where saleable>0;

do $$
declare t text;
begin
    foreach t in array array['sales_dirty','sales_day'] loop
        execute format('alter table %I enable row level security',t);
        execute format('create policy shop_boundary on %I to xury_app using
            (tenant_id=scoped_tenant() and shop_id=scoped_shop())',t);
        execute format('grant select,insert,delete on %I to xury_app',t);
    end loop;
end $$;

create function mark_sales() returns trigger language plpgsql as $$
begin
    if tg_table_name='orders' then
        insert into sales_dirty(tenant_id,shop_id,instant)
            select distinct tenant_id,shop_id,paid_at from changed where paid_at is not null;
    elsif tg_table_name='order_item' then
        -- Resolve links during refresh so payment and receipt may commit concurrently.
        insert into sales_dirty(tenant_id,shop_id,order_id,item_id)
            select tenant_id,shop_id,order_id,id from changed;
    elsif tg_table_name='refunds' then
        insert into sales_dirty(tenant_id,shop_id,instant)
            select tenant_id,shop_id,created_at from changed
            union select tenant_id,shop_id,received_at from changed where received_at is not null;
    elsif tg_table_name='shop' then
        insert into sales_dirty(tenant_id,shop_id) values(new.tenant_id,new.id);
    else
        insert into sales_dirty(tenant_id,shop_id,business_date)
            select distinct tenant_id,shop_id,business_date from changed;
    end if;
    return null;
end $$;

do $$
declare t text;
begin
    foreach t in array array['orders','order_item','refunds','ad_days','operating_cost'] loop
        execute format('create trigger sales_insert after insert on %I
            referencing new table as changed for each statement execute function mark_sales()',t);
        execute format('create trigger sales_delete after delete on %I
            referencing old table as changed for each statement execute function mark_sales()',t);
        execute format('create trigger sales_before_update after update on %I
            referencing old table as changed for each statement execute function mark_sales()',t);
        execute format('create trigger sales_after_update after update on %I
            referencing new table as changed for each statement execute function mark_sales()',t);
    end loop;
end $$;
create trigger sales_zone after update of timezone on shop
    for each row when (old.timezone is distinct from new.timezone) execute function mark_sales();

insert into sales_dirty(tenant_id,shop_id) select tenant_id,id from shop;

create function sales_truth(lo date, hi date)
returns table(d date,gmv numeric,revenue numeric,cost numeric,spend numeric,expense numeric)
language sql stable as $$
    select moment::date,sum(gmv),sum(revenue),
           case when not bool_or(cost is null) then sum(cost) end,sum(spend),sum(expense)
    from operating_facts where moment>=lo and moment<hi group by 1
$$;

-- Run as the scoped application role. Serialize refreshers only, never block new tickets.
create function refresh_sales() returns boolean language plpgsql as $$
declare
    lo date;
    hi date;
    rebuild boolean;
begin
    if current_user <> 'xury_app' or scoped_shop() is null or scoped_tenant() is null then
        raise exception 'Scoped application role required';
    end if;
    if not pg_try_advisory_xact_lock(hashtextextended(scoped_shop(), 106)) then
        return false;
    end if;
    if not exists (select from sales_dirty) then return false; end if;

    -- Only visible tickets are consumed. Later commits always leave their own tickets.
    with batch as (
        delete from sales_dirty returning *
    ), affected as (
        select b.business_date, b.instant, b.order_id, o.paid_at, r.received_at
        from batch b
        left join orders o on o.id=b.order_id
        left join refunds r on r.item_id=b.item_id and r.saleable>0
    ), dates as (
        select business_date is null and instant is null and order_id is null as reset_all,
               coalesce(business_date,(stamp at time zone s.timezone)::date) as d
        from affected cross join shop s
        cross join lateral (values (instant),(paid_at),(received_at)) times(stamp)
        where s.id=scoped_shop()
    )
    select bool_or(reset_all), min(d), max(d)+1 into rebuild,lo,hi from dates;

    if rebuild then
        lo := '-infinity';
        hi := 'infinity';
    end if;
    if lo is not null then
        delete from sales_day where d>=lo and d<hi;
        insert into sales_day(d,gmv,revenue,cost,spend,expense)
            select * from sales_truth(lo,hi);
    end if;
    return true;
end $$;
revoke execute on function refresh_sales() from public;
grant execute on function refresh_sales() to xury_app;
