-- V14: Persistent AI Agent investigation workbench (deterministic evidence engine + LLM slot)
-- and safe retention helper for operational growth tables.

create table agent_session (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(),
    shop_id text not null default scoped_shop(),
    owner_id text not null,
    title text not null default '新对话',
    archived boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique(tenant_id, shop_id, id),
    foreign key(tenant_id, shop_id) references shop(tenant_id, id)
);
create index agent_session_owner on agent_session(tenant_id, shop_id, owner_id, updated_at desc);

create table agent_run (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(),
    shop_id text not null default scoped_shop(),
    session_id text not null,
    owner_id text not null,
    client_turn_id text not null,
    turn_fingerprint text not null,
    scenario text not null check (scenario in ('profit', 'inventory', 'ads', 'combined')),
    title text not null,
    question text not null,
    target text not null default '',
    period text not null default 'week' check (period in ('week', 'fortnight')),
    status text not null check (status in ('运行中', '已完成', '已取消', '失败')),
    report_json jsonb,
    events_json jsonb not null default '[]'::jsonb,
    error_text text,
    started_at timestamptz not null default now(),
    unique(tenant_id, shop_id, session_id, client_turn_id),
    foreign key(tenant_id, shop_id, session_id) references agent_session(tenant_id, shop_id, id)
);
create index agent_run_session on agent_run(tenant_id, shop_id, session_id, started_at desc);

create table agent_message (
    id text primary key default uuidv7()::text,
    tenant_id text not null default scoped_tenant(),
    shop_id text not null default scoped_shop(),
    session_id text not null,
    owner_id text not null,
    client_turn_id text not null,
    turn_fingerprint text not null,
    question text not null,
    answer text not null,
    created_at timestamptz not null default now(),
    unique(tenant_id, shop_id, session_id, client_turn_id),
    foreign key(tenant_id, shop_id, session_id) references agent_session(tenant_id, shop_id, id)
);
create index agent_message_session on agent_message(tenant_id, shop_id, session_id, created_at asc);

do $$
declare t text;
begin
    foreach t in array array['agent_session', 'agent_run', 'agent_message'] loop
        execute format('alter table %I enable row level security', t);
        execute format(
            'create policy shop_boundary on %I to xury_app using (tenant_id = scoped_tenant() and shop_id = scoped_shop()) with check (tenant_id = scoped_tenant() and shop_id = scoped_shop())',
            t
        );
        execute format('grant select, insert, update, delete on %I to xury_app', t);
    end loop;
end $$;

-- Bounded cleanup helper for high-growth operational tables (run via scheduled maintenance / DBA).
create or replace function prune_expired_ops(retention_age interval default interval '90 days')
returns table(table_name text, deleted_rows bigint)
language plpgsql as $$
declare
    n bigint;
begin
    delete from risk_tick where paid_at < now() - greatest(retention_age, interval '30 days');
    get diagnostics n = row_count;
    table_name := 'risk_tick'; deleted_rows := n; return next;

    delete from notices where read_at is not null and read_at < now() - retention_age;
    get diagnostics n = row_count;
    table_name := 'notices'; deleted_rows := n; return next;

    delete from operation where created_at < now() - retention_age;
    get diagnostics n = row_count;
    table_name := 'operation'; deleted_rows := n; return next;
end $$;
revoke execute on function prune_expired_ops(interval) from public;
