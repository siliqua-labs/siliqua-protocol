-- Wallets that Carat holds for hosted agents. The private key and the saved session are stored
-- encrypted with a master key that lives only in the carat service environment (carat/wallets.ts),
-- never in this database. Only the server reads or writes the table.
begin;

set local search_path to carat;

create table agent_wallets (
    -- The agent's own account: its address is the account address.
    account_id    integer primary key references accounts (id),
    owner_address text not null,
    key_enc       text not null,
    -- The owner's session grant the wallet draws funds with, encrypted. Null until it is saved.
    session_enc   text,
    created_at    timestamptz not null default now()
);

create index agent_wallets_owner_idx on agent_wallets (owner_address);

alter table agent_wallets enable row level security;

create policy server_only on agent_wallets to carat_app
    using (current_setting('carat.account', true) = 'server');

grant select, insert, update, delete on agent_wallets to carat_app;

commit;
