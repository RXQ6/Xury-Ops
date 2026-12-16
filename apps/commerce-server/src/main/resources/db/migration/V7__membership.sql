alter table shop_member add column can_approve boolean not null default false,
  add constraint scoped_approval check (not can_approve or (active and role in ('inventory','ads')));

-- A shop administrator cannot change a global account. Invalidate all JDBC
-- sessions on an administrative suspension or credential change.
create function guard_identity() returns trigger language plpgsql as $$
begin
  if old.active and not new.active then
    perform s.id from shop s join shop_member m on m.shop_id=s.id
      where m.user_id=old.id and m.active and m.role='admin'
      order by s.id for update of s;
    if exists (
      select from shop_member m where m.user_id=old.id and m.active and m.role='admin'
      and not exists (select from shop_member other join account a on a.id=other.user_id
        join tenant_member t on t.tenant_id=other.tenant_id and t.user_id=other.user_id
        where other.shop_id=m.shop_id and other.active and other.role='admin'
        and other.user_id<>old.id and a.active and not t.platform)
    ) then raise exception 'LAST_ADMIN' using errcode='23514'; end if;
  end if;
  if old.active<>new.active or old.password_hash<>new.password_hash then
    delete from spring_session where principal_name=old.id;
  end if;
  return new;
end $$;
create trigger account_access before update of active,password_hash on account
  for each row execute function guard_identity();

-- Serialize active membership grants with account and tenant changes without
-- giving the application UPDATE rights on either directory table.
create function check_member_identity() returns trigger language plpgsql security definer
  set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.active then
    perform a.id from public.account a join public.tenant_member t on t.user_id=a.id
      where a.id=new.user_id and a.active and t.tenant_id=new.tenant_id and not t.platform
      for share of a,t;
    if not found then raise exception 'INELIGIBLE_MEMBER' using errcode='23514'; end if;
  end if;
  return new;
end $$;
revoke all on function check_member_identity() from public;
create trigger eligible_member before insert or update on shop_member
  for each row execute function check_member_identity();

create function guard_platform_role() returns trigger language plpgsql as $$
begin
  if new.platform and not old.platform and exists (
    select from shop_member where tenant_id=old.tenant_id and user_id=old.user_id and active
  ) then raise exception 'ACTIVE_SHOP_MEMBER' using errcode='23514'; end if;
  return new;
end $$;
create trigger platform_role before update of platform on tenant_member
  for each row execute function guard_platform_role();
