create table spring_session (
    primary_id char(36) primary key, session_id char(36) not null unique,
    creation_time bigint not null, last_access_time bigint not null,
    max_inactive_interval integer not null, expiry_time bigint not null,
    principal_name varchar(100)
);
create index sessions_expire on spring_session(expiry_time);
create index sessions_principal on spring_session(principal_name);
create table spring_session_attributes (
    session_primary_id char(36) references spring_session(primary_id) on delete cascade,
    attribute_name varchar(200), attribute_bytes bytea not null,
    primary key(session_primary_id,attribute_name)
);

create table account(id varchar(100) primary key, password_hash text not null, active boolean not null default true);
create table tenant(id text primary key, name text not null);
create table tenant_member(
    tenant_id text references tenant, user_id text references account,
    platform boolean not null, primary key(tenant_id,user_id)
);
create table shop(
    id text primary key default uuidv7()::text, tenant_id text not null references tenant,
    name text not null, code text not null, timezone text not null, currency text not null check(currency='CNY'),
    unique(tenant_id,code), unique(tenant_id,id)
);
create table shop_member(
    tenant_id text not null, shop_id text not null, user_id text not null,
    role text not null check(role in ('admin','operator','finance','inventory','ads')),
    active boolean not null default true, version bigint not null default 1,
    primary key(shop_id,user_id), foreign key(tenant_id,shop_id) references shop(tenant_id,id),
    foreign key(tenant_id,user_id) references tenant_member
);
create index my_shops on shop_member(user_id,shop_id) where active;
create table operation (
    scope text, actor text references account, action text, request_key varchar(128),
    digest text not null, result jsonb, created_at timestamptz not null default now(),
    primary key(scope,actor,action,request_key)
);
grant select,insert,update,delete on spring_session,spring_session_attributes to xury_app;
grant select on account,tenant,tenant_member to xury_app;
grant select,insert on shop to xury_app;
grant update(name) on shop to xury_app;
grant select,insert,update on shop_member,operation to xury_app;
