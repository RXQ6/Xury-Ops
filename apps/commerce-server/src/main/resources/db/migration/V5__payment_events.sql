-- Only a routing key leaves the database. Never expose the queue as a shop API.
create table payment_event (
 id text primary key default uuidv7()::text,
 tenant_id text not null default scoped_tenant(),
 shop_id text not null default scoped_shop(),
 order_id text not null unique,
 recipient text not null default current_setting('app.actor'),
 lease_version integer not null default 0,
 ready_at timestamptz not null default now(),
 sent_at timestamptz,
 foreign key(tenant_id,shop_id,order_id) references orders(tenant_id,shop_id,id)
);
create index pending_payment_events on payment_event(ready_at,id)
  where sent_at is null and lease_version<10;
create table consumed_payment (
 event_id text primary key references payment_event,
 consumed_at timestamptz not null default now()
);
grant select,insert,update on payment_event to xury_app;
grant select,insert on consumed_payment to xury_app;
