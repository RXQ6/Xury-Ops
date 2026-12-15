create view inventory_risk with (security_invoker=true) as
with sold as (
    select i.inventory_id,sum(i.quantity-i.refunded) units
    from order_item i join orders o on o.id=i.order_id
    where o.paid_at>=now()-interval '14 days' and o.paid_at<=now()
    group by i.inventory_id
)
select i.id,i.sku_id,i.available,coalesce(s.units,0) units,
       round(i.available::numeric*14/nullif(s.units,0),4) coverage
from inventory i left join sold s on i.id=s.inventory_id;

-- Sales, successful refunds and returned cost have different accounting dates.
create view operating_facts with (security_invoker=true) as
select o.paid_at at time zone s.timezone as moment,o.original_amount gmv,
       o.original_amount-o.merchant_discount revenue,l.cost,0::numeric spend,0::numeric expense
from orders o join shop s on s.id=o.shop_id
cross join lateral (
    select case when count(i.cost)=count(*) then sum(i.cost*i.quantity) end cost
    from order_item i where i.order_id=o.id
) l where o.paid_at is not null
union all
select r.created_at at time zone s.timezone,0,-r.amount,0,0,0
from refunds r join shop s on s.id=r.shop_id
union all
select r.received_at at time zone s.timezone,0,0,-r.saleable*i.cost,0,0
from refunds r join shop s on s.id=r.shop_id join order_item i on i.id=r.item_id where r.saleable>0
union all select business_date::timestamp,0,0,0,spend,0 from ad_days
union all select business_date::timestamp,0,0,0,0,amount from operating_cost;

grant select on operating_facts,inventory_risk to xury_app;
