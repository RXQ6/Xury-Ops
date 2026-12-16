-- A migration baseline is a snapshot, not an invented historical edit.
grant update(name,contact,status,version) on customers to xury_app;
alter table purchase_tasks add column expected_date date;
create index pending_deliveries on purchase_tasks(shop_id,inventory_id,expected_date)
  include(quantity) where status='PENDING';

create table sku_prices (
  tenant_id text not null, shop_id text not null, sku_id text not null,
  version bigint not null, price numeric(19,2) not null, cost numeric(19,4),
  recorded_at timestamptz not null default clock_timestamp(),
  source text not null check(source in ('BASELINE','INSERT','UPDATE')),
  primary key(shop_id,sku_id,version),
  foreign key(tenant_id,shop_id,sku_id) references skus(tenant_id,shop_id,id)
);
insert into sku_prices(tenant_id,shop_id,sku_id,version,price,cost,source)
  select tenant_id,shop_id,id,version,price,cost,'BASELINE' from skus;
alter table sku_prices enable row level security;
create policy visible_prices on sku_prices for select to xury_app
  using(tenant_id=scoped_tenant() and shop_id=scoped_shop());
grant select on sku_prices to xury_app;

create function record_sku_price() returns trigger language plpgsql security definer
  set search_path=pg_catalog,public,pg_temp as $$
begin
  if tg_op='INSERT' or (old.price,old.cost) is distinct from (new.price,new.cost) then
    insert into public.sku_prices(tenant_id,shop_id,sku_id,version,price,cost,source)
      values(new.tenant_id,new.shop_id,new.id,new.version,new.price,new.cost,tg_op);
  end if;
  return new;
end $$;
revoke all on function record_sku_price() from public;
create trigger sku_price_snapshot after insert or update of price,cost on skus
  for each row execute function record_sku_price();

-- Existing replay rows may predate response masking.
update operation set result=jsonb_set(result,'{contact}','"***"')
 where action='customers/create' and result->>'contact' is not null;
