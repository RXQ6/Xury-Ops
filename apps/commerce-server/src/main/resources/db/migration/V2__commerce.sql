-- A shop identifier is globally unique. All business references also include the tenant and shop.
create function scoped_shop() returns text language sql stable as
$$select nullif(current_setting('app.shop',true),'')$$;
create function scoped_tenant() returns text language sql stable as
$$select nullif(current_setting('app.tenant',true),'')$$;

create table warehouse (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    name text not null, unique(shop_id)
);

create table categories (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    name text not null, description text, status text not null default 'ACTIVE', unique(shop_id,name)
);

create table products (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    name text not null, category text not null, price numeric(19,2) check(price>=0), description text, status text not null default 'ACTIVE', foreign key(tenant_id,shop_id,category) references categories(tenant_id,shop_id,id)
);

create table skus (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    name text not null, product_id text not null, code text not null, price numeric(19,2) not null check(price>=0), cost numeric(19,4) check(cost>=0), status text not null default 'ACTIVE', unique(shop_id,code), foreign key(tenant_id,shop_id,product_id) references products(tenant_id,shop_id,id)
);

create table customers (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    name text not null, contact text, status text not null default 'ACTIVE'
);

create table inventory (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    warehouse_id text not null, sku_id text not null, on_hand bigint not null default 0, reserved bigint not null default 0,
    available bigint generated always as (on_hand-reserved) stored, check (on_hand>=reserved and reserved>=0),
    unique(shop_id,sku_id,warehouse_id), foreign key(tenant_id,shop_id,sku_id) references skus(tenant_id,shop_id,id), foreign key(tenant_id,shop_id,warehouse_id) references warehouse(tenant_id,shop_id,id)
);

create table promotions (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    name text not null, funding text not null check(funding in ('MERCHANT','PLATFORM')), discount numeric(19,2) check(discount>0) not null,
    starts date not null, ends date not null, check(ends>=starts), status text not null default 'ACTIVE'
);

create table orders (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    customer_id text not null, status text not null default 'PENDING_PAYMENT', expires_at timestamptz not null,
    paid_at timestamptz, promotion_id text, original_amount numeric(19,2) not null, payable_amount numeric(19,2) not null,
    discount_amount numeric(19,2) not null, merchant_discount numeric(19,2) not null, currency text not null default 'CNY',
    check(original_amount=payable_amount+discount_amount and payable_amount>=0 and merchant_discount between 0 and discount_amount),
    foreign key(tenant_id,shop_id,customer_id) references customers(tenant_id,shop_id,id), foreign key(tenant_id,shop_id,promotion_id) references promotions(tenant_id,shop_id,id)
);

create table order_item (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    order_id text not null, sku_id text not null, inventory_id text not null, name text not null, code text not null,
    quantity int not null check(quantity>0), refunded int not null default 0 check(refunded between 0 and quantity),
    price numeric(19,2) not null, cost numeric(19,4), amount numeric(19,2) not null,
    unique(shop_id,order_id,sku_id), foreign key(tenant_id,shop_id,order_id) references orders(tenant_id,shop_id,id), foreign key(tenant_id,shop_id,sku_id) references skus(tenant_id,shop_id,id), foreign key(tenant_id,shop_id,inventory_id) references inventory(tenant_id,shop_id,id)
);

create table refunds (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    order_id text not null, item_id text not null, quantity int not null check(quantity>0), amount numeric(19,2) not null check(amount>=0),
    status text not null, description text, received_at timestamptz, saleable int check(saleable between 0 and quantity), foreign key(tenant_id,shop_id,order_id) references orders(tenant_id,shop_id,id), foreign key(tenant_id,shop_id,item_id) references order_item(tenant_id,shop_id,id)
);

create table ledger (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    inventory_id text not null, order_id text, source_id text not null, kind text not null, on_hand_delta bigint not null, reserved_delta bigint not null,
    unique(shop_id,source_id,kind,inventory_id), foreign key(tenant_id,shop_id,inventory_id) references inventory(tenant_id,shop_id,id), foreign key(tenant_id,shop_id,order_id) references orders(tenant_id,shop_id,id)
);

create table imports (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    name text not null, rows int not null check(rows between 1 and 200)
);

create table ads (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    name text not null, budget numeric(19,2) not null default 0 check(budget>=0), status text not null default 'ACTIVE'
);

create table ad_days (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    campaign_id text not null, business_date date not null, spend numeric(19,2) not null, revenue numeric(19,2) not null,
    impressions bigint not null, clicks bigint not null, conversions bigint not null,
    check(least(spend,revenue,impressions,clicks,conversions)>=0), unique(shop_id,campaign_id,business_date), foreign key(tenant_id,shop_id,campaign_id) references ads(tenant_id,shop_id,id)
);

create table operating_cost (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    business_date date not null, amount numeric(19,2) not null check(amount>=0)
);

create table approvals (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    kind text not null check(kind in ('restock','budget')), target_id text not null, target_version bigint not null,
    proposed numeric(19,2) not null check(proposed>0), previous numeric(19,2) not null, proposer text not null references account,
    reviewer text references account, check(reviewer<>proposer), description text, expires_at timestamptz not null, status text not null default 'PENDING'
);

create table purchase_tasks (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    approval_id text not null unique, inventory_id text not null, quantity int not null check(quantity>0), status text not null default 'PENDING', foreign key(tenant_id,shop_id,approval_id) references approvals(tenant_id,shop_id,id), foreign key(tenant_id,shop_id,inventory_id) references inventory(tenant_id,shop_id,id)
);

create table receipts (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    approval_id text not null unique, actor text not null, target_id text not null, kind text not null, foreign key(tenant_id,shop_id,approval_id) references approvals(tenant_id,shop_id,id)
);

create table notices (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    recipient text not null references account, name text not null, read_at timestamptz
);

create table audit (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    actor text not null, action text not null, target_id text not null, request_key text not null
);

create table inspections (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(), shop_id text not null default scoped_shop(),
    created_at timestamptz not null default now(), version bigint not null default 1,
    unique(tenant_id,shop_id,id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    name text not null, threshold int not null check(threshold>0), status text not null default 'ACTIVE'
);

do $$
declare t text;
begin
  foreach t in array array['warehouse',
      'categories',
      'products',
      'skus',
      'customers',
      'inventory',
      'promotions',
      'orders',
      'order_item',
      'refunds',
      'ledger',
      'imports',
      'ads',
      'ad_days',
      'operating_cost',
      'approvals',
      'purchase_tasks',
      'receipts',
      'notices',
      'audit',
      'inspections'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy shop_boundary on %I to xury_app using
       (tenant_id=scoped_tenant() and shop_id=scoped_shop())
       with check (tenant_id=scoped_tenant() and shop_id=scoped_shop())', t);
    execute format('grant select,insert on %I to xury_app',t);
  end loop;
end $$;

grant update on categories,products,skus,inventory,promotions,orders,order_item,refunds,ads,
    approvals,purchase_tasks,notices,inspections to xury_app;
create index order_list on orders(tenant_id,shop_id,created_at desc,id desc);
create index payment_days on orders(shop_id,paid_at);
create index order_deadlines on orders(shop_id,expires_at,id) where status='PENDING_PAYMENT';
create index ledger_history on ledger(shop_id,inventory_id,created_at desc);
create index order_lines on order_item(shop_id,order_id);
create index refunds_by_order on refunds(shop_id,order_id);
create index inbox on notices(shop_id,recipient,created_at desc);
create policy inbox_owner on notices as restrictive for select to xury_app
    using(recipient=current_setting('app.actor',true));
