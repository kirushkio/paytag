create schema if not exists paytag;
revoke all on schema paytag from public;

create table if not exists paytag.access (
  digest text primary key,
  scope text not null,
  kind text not null check (kind in ('challenge','session')),
  expires timestamptz not null
);
create table if not exists paytag.invoice (
  scope text not null,
  route text not null check (route ~ '^[1-9][0-9]{0,19}$'),
  ref text not null,
  label text not null,
  units bigint not null check (units > 0),
  due timestamptz not null,
  primary key (scope,route),
  unique (scope,ref)
);
create table if not exists paytag.attempt (
  scope text primary key,
  hash text not null unique check (hash ~ '^[a-f0-9]{64}$'),
  until_epoch bigint not null
);
create table if not exists paytag.receipt (
  scope text not null,
  hash text not null check (hash ~ '^[a-f0-9]{64}$'),
  intent text not null,
  ledger integer not null,
  paid_at timestamptz not null,
  batch_event text not null unique,
  total bigint not null check (total > 0),
  primary key (scope,hash),
  unique (scope,intent)
);
create table if not exists paytag.allocation (
  scope text not null,
  route text not null,
  hash text not null,
  transfer_event text not null unique,
  allocation_event text not null unique,
  units bigint not null check (units > 0),
  primary key (scope,route),
  foreign key (scope,route) references paytag.invoice(scope,route),
  foreign key (scope,hash) references paytag.receipt(scope,hash)
);
-- No API policies. Only the server's database owner can access these tables.
alter table paytag.access enable row level security;
alter table paytag.invoice enable row level security;
alter table paytag.attempt enable row level security;
alter table paytag.receipt enable row level security;
alter table paytag.allocation enable row level security;
revoke all on all tables in schema paytag from public;

create table if not exists paytag.checkpoint (
 scope text primary key, next_ledger integer not null,
 suspended boolean not null default true, checked_at timestamptz
);
create table if not exists paytag.evidence (
 scope text not null, event_id text primary key, ledger integer not null,
 hash text not null, body text not null
);
create table if not exists paytag.outflow (
 scope text not null, action text not null, hash text not null unique,
 route text not null, kind text not null check(kind in ('refunded','withdrawn')),
 units bigint not null check(units > 0), version integer not null,
 destination text not null, ledger integer not null,
 primary key(scope,action), unique(scope,route,version),
 foreign key(scope,route) references paytag.allocation(scope,route)
);
alter table paytag.checkpoint enable row level security;
alter table paytag.evidence enable row level security;
alter table paytag.outflow enable row level security;
revoke all on all tables in schema paytag from public;

-- A private draft manifest remains invisible to checkout until the exact
-- authorized registration transaction and every Registered event are verified.
create table if not exists paytag.registration (
  scope text not null, hash text not null check(hash ~ '^[a-f0-9]{64}$'),
  manifest jsonb not null, confirmed boolean not null default false,
  primary key(scope,hash)
);
alter table paytag.registration enable row level security;
revoke all on paytag.registration from public;
alter table paytag.invoice add column if not exists registration text;
