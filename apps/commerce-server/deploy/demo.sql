-- Only for a disposable local database. Production does not seed accounts.
\getenv pw XURY_DEMO_PASSWORD
begin;
insert into account(id,password_hash)
select id,crypt(:'pw',gen_salt('bf',11)) from unnest(array['platform','admin','reviewer','operator']) id
on conflict do nothing;
insert into tenant values('demo','Xury') on conflict do nothing;
insert into tenant_member select 'demo',id,id='platform' from account
where id in ('platform','admin','reviewer','operator') on conflict do nothing;
commit;
