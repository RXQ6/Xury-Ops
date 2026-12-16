-- Attempts can restart. Fencing tokens never restart.
alter table payment_event add column attempts smallint not null default 0 check (attempts between 0 and 10);
update payment_event set attempts=least(lease_version,10) where sent_at is null;
create index retryable_payment on payment_event(ready_at,id) where sent_at is null and attempts<10;
create index exhausted_payment on payment_event(shop_id,ready_at,id) where sent_at is null and attempts=10;
