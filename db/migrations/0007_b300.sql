-- B300 joins the GRI classes. Apply before deploying collectors that map it: an observation for a
-- class that is not listed here fails the whole save.
begin;

insert into gpu_classes (id, sku) values ('b300', 'B300') on conflict (id) do nothing;

commit;
