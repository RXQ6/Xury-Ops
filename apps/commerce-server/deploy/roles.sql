\getenv app_secret XURY_PASSWORD
\getenv owner_secret XURY_OWNER_PASSWORD
create role xury_app login password :'app_secret';
create role xury_owner login password :'owner_secret';
grant create,usage on schema public to xury_owner;
grant usage on schema public to xury_app;
create extension pg_stat_statements;
create extension pgcrypto;
