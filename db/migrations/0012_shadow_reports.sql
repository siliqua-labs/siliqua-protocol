-- Signed reports from partner nodes in shadow mode (docs/brief/node, N1). A separate table from
-- oracle_reports on purpose: the relayer reads only oracle_reports, so a shadow report can never
-- reach the chain.
begin;

create table shadow_reports (
    id                  bigint generated always as identity primary key,
    index_id            text not null check (index_id ~ '^0x[0-9a-f]{64}$'),
    slot_ts             bigint not null check (slot_ts > 0),
    operator            text not null check (operator ~ '^0x[0-9a-f]{40}$'),
    value               numeric(39, 0) not null
        check (value > 0 and value < 340282366920938463463374607431768211456),
    sources             smallint not null check (sources between 0 and 255),
    methodology_version bigint not null check (methodology_version between 0 and 4294967295),
    nonce               numeric(78, 0) not null check (nonce >= 0),
    signature           text not null check (signature ~ '^0x[0-9a-f]{130}$'),
    received_at         timestamptz not null default now(),
    unique (operator, index_id, slot_ts),
    unique (operator, nonce)
);

alter table shadow_reports enable row level security;

commit;
