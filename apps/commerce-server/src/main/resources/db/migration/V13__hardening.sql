-- V13: Hardening indexes, RLS on payment outbox tables, and discrete-date sales refresh.

drop index if exists order_list;
drop index if exists pending_payment_events;

create index if not exists orders_customer_paid
    on orders(shop_id, customer_id, paid_at)
    include (payable_amount)
    where paid_at is not null;

-- Enforce tenant/shop isolation at the PostgreSQL layer for outbox tables as well.
-- Background relay/scrape routines explicitly opt in via transaction-local app.relay='true'.
alter table payment_event enable row level security;
drop policy if exists relay_or_shop on payment_event;
create policy relay_or_shop on payment_event to xury_app
    using (
        current_setting('app.relay', true) = 'true'
        or (tenant_id = scoped_tenant() and shop_id = scoped_shop())
    )
    with check (
        current_setting('app.relay', true) = 'true'
        or (tenant_id = scoped_tenant() and shop_id = scoped_shop())
    );

alter table consumed_payment enable row level security;
drop policy if exists relay_or_shop on consumed_payment;
create policy relay_or_shop on consumed_payment to xury_app
    using (
        current_setting('app.relay', true) = 'true'
        or exists (
            select 1 from payment_event e
            where e.id = consumed_payment.event_id
              and e.tenant_id = scoped_tenant()
              and e.shop_id = scoped_shop()
        )
    )
    with check (current_setting('app.relay', true) = 'true');

-- Avoid full-year deletes/rewrites when two distant dates are dirty in the same batch.
create or replace function refresh_sales() returns boolean language plpgsql as $$
declare
    affected_dates date[];
    target_date date;
    rebuild boolean;
begin
    if current_user <> 'xury_app' or scoped_shop() is null or scoped_tenant() is null then
        raise exception 'Scoped application role required';
    end if;
    if not pg_try_advisory_xact_lock(hashtextextended(scoped_shop(), 106)) then
        return false;
    end if;
    if not exists (select from sales_dirty) then return false; end if;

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
    select coalesce(bool_or(reset_all), false),
           array_agg(distinct d) filter (where d is not null)
      into rebuild, affected_dates
      from dates;

    if rebuild then
        delete from sales_day;
        insert into sales_day(d,gmv,revenue,cost,spend,expense)
            select * from sales_truth('-infinity'::date,'infinity'::date);
    elsif affected_dates is not null and array_length(affected_dates, 1) > 0 then
        delete from sales_day where d = any(affected_dates);
        if array_length(affected_dates, 1) <= 32 then
            foreach target_date in array affected_dates loop
                insert into sales_day(d,gmv,revenue,cost,spend,expense)
                    select * from sales_truth(target_date, target_date + 1);
            end loop;
        else
            insert into sales_day(d,gmv,revenue,cost,spend,expense)
                select f.d,f.gmv,f.revenue,f.cost,f.spend,f.expense
                from sales_truth(
                    (select min(x) from unnest(affected_dates) x),
                    (select max(x)+1 from unnest(affected_dates) x)
                ) f
                where f.d = any(affected_dates);
        end if;
    end if;
    return true;
end $$;
revoke execute on function refresh_sales() from public;
grant execute on function refresh_sales() to xury_app;
