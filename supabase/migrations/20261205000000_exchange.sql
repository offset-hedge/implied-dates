-- Implied Dates paper exchange (Supabase, Postgres 15+).
--
-- Paper money only: no deposits, no withdrawals, no prizes. Each account starts
-- with $10,000 of paper cash.
--
-- Contract: a timing future on one event, quoted as a date. It settles at
-- S = min(event date, cap), clamped to [L, U] = [listed_on, cap]. Fully
-- collateralized, like a scalar contract: a buy at date P costs (P - L) dollars
-- per contract (at $1 per day) and pays (S - L); a sell costs (U - P) and pays
-- (U - S). Buying back a short or selling a long returns cash, so no one can
-- lose more than they put up.
--
-- Security: clients (anon / authenticated) can only read, through RLS and the
-- public views. Every write goes through the SECURITY DEFINER functions below,
-- which check auth.uid(). daily_sync is callable by the service role only (the
-- daily GitHub Action).

-- Constants ------------------------------------------------------------------

create function public._dollars_per_day() returns numeric language sql immutable as $$ select 1::numeric $$;
create function public._starting_cash() returns numeric language sql immutable as $$ select 10000::numeric $$;
create function public._max_order_qty() returns int language sql immutable as $$ select 1000 $$;
create function public._max_open_orders() returns int language sql immutable as $$ select 50 $$;

-- Tables ---------------------------------------------------------------------

create table public.contracts (
  symbol text primary key,
  event_id text not null,
  event_name text not null,
  listed_on date not null,  -- L
  cap date not null,        -- U
  status text not null default 'open' check (status in ('open', 'settled')),
  tradeable boolean not null default false,
  mark date,
  house_bid date,  -- the house buys here (you can sell, bet earlier)
  house_ask date,  -- the house sells here (you can buy, bet later)
  marked_on date,
  settlement_date date,
  settled_on date,
  settlement_reason text,
  updated_at timestamptz not null default now(),
  check (cap > listed_on)
);

create table public.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (display_name ~ '^[A-Za-z0-9_-]{3,20}$'),
  cash numeric(14, 2) not null default 10000,
  created_at timestamptz not null default now()
);
create unique index accounts_display_name_key on public.accounts (lower(display_name));

create table public.positions (
  user_id uuid not null references public.accounts (user_id) on delete cascade,
  symbol text not null references public.contracts (symbol),
  qty int not null default 0,                  -- + long (later), - short (earlier)
  cost numeric(14, 2) not null default 0,      -- collateral paid for the open qty
  realized numeric(14, 2) not null default 0,  -- closed and settled P&L
  primary key (user_id, symbol)
);

create table public.orders (
  id bigint generated always as identity primary key,
  user_id uuid references public.accounts (user_id) on delete cascade,  -- null = house
  symbol text not null references public.contracts (symbol),
  side text not null check (side in ('buy', 'sell')),
  price date not null,
  qty int not null check (qty > 0),
  remaining int not null check (remaining >= 0),
  reserved numeric(14, 2) not null default 0,  -- cash held for the opening part
  tif text not null default 'gtc' check (tif in ('gtc', 'ioc')),
  status text not null default 'open' check (status in ('open', 'filled', 'cancelled')),
  created_at timestamptz not null default clock_timestamp()
);
create index orders_book_idx on public.orders (symbol, side, price, created_at) where status = 'open';
create index orders_user_idx on public.orders (user_id) where status = 'open';

create table public.fills (
  id bigint generated always as identity primary key,
  symbol text not null references public.contracts (symbol),
  price date not null,
  qty int not null check (qty > 0),
  taker_side text not null check (taker_side in ('buy', 'sell')),
  buy_order bigint,
  sell_order bigint,
  buyer uuid references public.accounts (user_id) on delete set null,
  seller uuid references public.accounts (user_id) on delete set null,
  buyer_house boolean not null default false,
  seller_house boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create index fills_symbol_idx on public.fills (symbol, created_at desc);
create index fills_buyer_idx on public.fills (buyer);
create index fills_seller_idx on public.fills (seller);

create table public.settlements (
  user_id uuid not null references public.accounts (user_id) on delete cascade,
  symbol text not null references public.contracts (symbol),
  qty int not null,
  cost numeric(14, 2) not null,
  payout numeric(14, 2) not null,
  settlement_date date not null,
  primary key (user_id, symbol)
);

create table public.equity_snapshots (
  day date not null,
  user_id uuid not null references public.accounts (user_id) on delete cascade,
  equity numeric(14, 2) not null,
  primary key (day, user_id)
);

-- Equity: cash + cash held for open orders + positions valued at the daily mark
-- (the venue-derived implied date, not the last trade, so it can't be pushed
-- around with a few self-serving fills). A position with no mark is at cost.
create view public.account_equity as
select a.user_id, a.cash, r.reserved, v.positions_value, a.cash + r.reserved + v.positions_value as equity
from public.accounts a
cross join lateral (
  select coalesce(sum(o.reserved), 0) as reserved from public.orders o where o.user_id = a.user_id and o.status = 'open'
) r
cross join lateral (
  select coalesce(sum(case
    when c.mark is null then p.cost
    when p.qty > 0 then p.qty * (c.mark - c.listed_on) * public._dollars_per_day()
    else -p.qty * (c.cap - c.mark) * public._dollars_per_day()
  end), 0) as positions_value
  from public.positions p join public.contracts c using (symbol)
  where p.user_id = a.user_id and p.qty <> 0
) v;

-- Public, aggregated views (no user ids, no emails) ----------------------------

create view public.order_book as
select symbol, side, price, sum(remaining)::int as qty, bool_or(user_id is null) as house
from public.orders where status = 'open' group by symbol, side, price;

create view public.recent_fills as
select id, symbol, price, qty, taker_side, created_at from public.fills;

create view public.leaderboard as
select rank() over (order by e.equity desc) as rank, a.display_name, e.equity,
       e.equity - public._starting_cash() as pnl, f.n_fills
from public.account_equity e
join public.accounts a using (user_id)
cross join lateral (
  select count(*)::int as n_fills from public.fills where buyer = a.user_id or seller = a.user_id
) f
where f.n_fills > 0;

-- Accounts -------------------------------------------------------------------

create function public._on_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into accounts (user_id, display_name)
  values (new.id, 'trader-' || substr(replace(new.id::text, '-', ''), 1, 12))
  on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public._on_new_user();

create function public.set_display_name(p_name text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_name !~ '^[A-Za-z0-9_-]{3,20}$' then
    raise exception 'Names are 3 to 20 letters, numbers, - or _';
  end if;
  if exists (select 1 from accounts where lower(display_name) = lower(p_name) and user_id <> auth.uid()) then
    raise exception 'That name is taken';
  end if;
  update accounts set display_name = p_name where user_id = auth.uid();
  return p_name;
end $$;

create function public.my_summary() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'display_name', a.display_name, 'cash', e.cash, 'reserved', e.reserved,
    'positions_value', e.positions_value, 'equity', e.equity,
    'pnl', e.equity - _starting_cash(), 'starting_cash', _starting_cash(),
    'created_at', a.created_at)
  from accounts a join account_equity e using (user_id)
  where a.user_id = auth.uid()
$$;

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  delete from auth.users where id = auth.uid();  -- cascades to the account, orders and positions
end $$;

-- Matching engine ------------------------------------------------------------

-- Cash per contract to open at `price`: a buy puts up P - L, a sell U - P.
create function public._unit(p_side text, p_price date, p_l date, p_u date) returns numeric
language sql immutable as $$
  select (case when p_side = 'buy' then p_price - p_l else p_u - p_price end)::numeric * public._dollars_per_day()
$$;

create function public._release(p_order bigint) returns void language plpgsql as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order;
  if o.user_id is not null and o.reserved > 0 then
    update public.accounts set cash = cash + o.reserved where user_id = o.user_id;
  end if;
  update public.orders set reserved = 0 where id = p_order;
end $$;

-- One side of a fill: position, cash, and the order's reservation.
create function public._apply_fill(p_user uuid, p_order bigint, p_side text, p_qty int, p_price date,
                                   p_limit date, p_symbol text, p_l date, p_u date)
returns void language plpgsql as $$
declare
  pos public.positions;
  v_closing int;
  v_opening int;
  v_share numeric := 0;
  v_back numeric := 0;
  v_rel numeric := 0;
  v_paid numeric := 0;
begin
  if p_user is null then return; end if;  -- the house has no account
  insert into public.positions (user_id, symbol) values (p_user, p_symbol) on conflict do nothing;
  select * into pos from public.positions where user_id = p_user and symbol = p_symbol for update;
  v_closing := least(p_qty, greatest(0, case when p_side = 'buy' then -pos.qty else pos.qty end));
  v_opening := p_qty - v_closing;
  if v_closing > 0 then
    -- buying v_back a short returns U - X; selling a long returns X - L
    v_share := round(pos.cost * v_closing / abs(pos.qty), 2);
    v_back := public._unit(case when p_side = 'buy' then 'sell' else 'buy' end, p_price, p_l, p_u) * v_closing;
  end if;
  if v_opening > 0 then
    select least(reserved, public._unit(p_side, p_limit, p_l, p_u) * v_opening) into v_rel
    from public.orders where id = p_order;
    update public.orders set reserved = reserved - v_rel where id = p_order;
    v_paid := public._unit(p_side, p_price, p_l, p_u) * v_opening;
  end if;
  update public.positions
     set qty = qty + case when p_side = 'buy' then p_qty else -p_qty end,
         cost = cost - v_share + v_paid,
         realized = realized + v_back - v_share
   where user_id = p_user and symbol = p_symbol;
  update public.accounts set cash = cash + v_back + v_rel - v_paid where user_id = p_user;
end $$;

-- Match an order against the book: best price first, then oldest. Fills at the
-- resting order's price. No self-trades (and the house never trades with itself).
create function public._match(p_order bigint) returns void language plpgsql as $$
declare
  t public.orders;
  m public.orders;
  c public.contracts;
  f int;
begin
  select * into t from public.orders where id = p_order for update;
  select * into c from public.contracts where symbol = t.symbol;
  while t.remaining > 0 loop
    if t.side = 'buy' then
      select * into m from public.orders
       where symbol = t.symbol and status = 'open' and side = 'sell' and price <= t.price
         and id <> t.id and user_id is distinct from t.user_id
       order by price asc, created_at asc, id asc limit 1 for update;
    else
      select * into m from public.orders
       where symbol = t.symbol and status = 'open' and side = 'buy' and price >= t.price
         and id <> t.id and user_id is distinct from t.user_id
       order by price desc, created_at asc, id asc limit 1 for update;
    end if;
    exit when not found;
    f := least(t.remaining, m.remaining);
    insert into public.fills (symbol, price, qty, taker_side, buy_order, sell_order, buyer, seller, buyer_house, seller_house)
    values (t.symbol, m.price, f, t.side,
            case when t.side = 'buy' then t.id else m.id end,
            case when t.side = 'buy' then m.id else t.id end,
            case when t.side = 'buy' then t.user_id else m.user_id end,
            case when t.side = 'buy' then m.user_id else t.user_id end,
            case when t.side = 'buy' then t.user_id is null else m.user_id is null end,
            case when t.side = 'buy' then m.user_id is null else t.user_id is null end);
    perform public._apply_fill(t.user_id, t.id, t.side, f, m.price, t.price, t.symbol, c.listed_on, c.cap);
    perform public._apply_fill(m.user_id, m.id, m.side, f, m.price, m.price, m.symbol, c.listed_on, c.cap);
    update public.orders set remaining = remaining - f,
           status = case when remaining - f = 0 then 'filled' else status end
     where id in (t.id, m.id);
    if m.remaining - f = 0 then perform public._release(m.id); end if;
    t.remaining := t.remaining - f;
  end loop;
  if t.remaining = 0 then
    perform public._release(t.id);
  elsif t.tif = 'ioc' then
    update public.orders set status = 'cancelled' where id = t.id;
    perform public._release(t.id);
  end if;
end $$;

create function public.place_order(p_symbol text, p_side text, p_price date, p_qty int, p_tif text default 'gtc')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c contracts;
  a accounts;
  v_pos int;
  v_pending int;
  v_closable int;
  v_need numeric;
  v_id bigint;
  o orders;
  v_avg numeric;
begin
  if uid is null then raise exception 'Sign in to trade'; end if;
  if p_side is null or p_side not in ('buy', 'sell') then raise exception 'Side must be buy or sell'; end if;
  if p_tif is null or p_tif not in ('gtc', 'ioc') then raise exception 'Unknown order type'; end if;
  if p_qty is null or p_qty < 1 or p_qty > _max_order_qty() then
    raise exception 'Quantity must be 1 to %', _max_order_qty();
  end if;
  select * into c from contracts where symbol = p_symbol for update;  -- one matcher per contract at a time
  if not found then raise exception 'Unknown contract %', p_symbol; end if;
  if c.status <> 'open' or not c.tradeable then raise exception 'Trading is paused for %', p_symbol; end if;
  if p_price is null or p_price < c.listed_on or p_price > c.cap then
    raise exception 'Price must be between % and %', c.listed_on, c.cap;
  end if;
  select * into a from accounts where user_id = uid for update;
  if not found then raise exception 'No account for this user'; end if;
  if (select count(*) from orders where user_id = uid and status = 'open') >= _max_open_orders() then
    raise exception 'Too many open orders (max %). Cancel some first.', _max_open_orders();
  end if;

  -- Only the part that opens or adds to a position needs cash. The part that
  -- closes an existing position (net of other open orders on the same side) is free.
  select coalesce((select qty from positions where user_id = uid and symbol = p_symbol), 0) into v_pos;
  select coalesce(sum(remaining), 0) into v_pending
    from orders where user_id = uid and symbol = p_symbol and status = 'open' and side = p_side;
  v_closable := greatest(0, (case when p_side = 'buy' then -v_pos else v_pos end) - v_pending);
  v_need := _unit(p_side, p_price, c.listed_on, c.cap) * greatest(0, p_qty - v_closable);
  if v_need > a.cash then
    raise exception 'Not enough cash: this order needs $% and you have $%', round(v_need, 2), round(a.cash, 2);
  end if;
  update accounts set cash = cash - v_need where user_id = uid;
  insert into orders (user_id, symbol, side, price, qty, remaining, reserved, tif)
  values (uid, p_symbol, p_side, p_price, p_qty, p_qty, v_need, p_tif)
  returning id into v_id;
  perform _match(v_id);

  select * into o from orders where id = v_id;
  select sum((price - c.listed_on) * qty)::numeric / nullif(sum(qty), 0) into v_avg
    from fills where buy_order = v_id or sell_order = v_id;
  return jsonb_build_object('order_id', v_id, 'status', o.status, 'filled', o.qty - o.remaining,
                            'remaining', o.remaining,
                            'avg_price', case when v_avg is null then null else c.listed_on + round(v_avg)::int end);
end $$;

create function public.cancel_order(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare sym text;
begin
  select symbol into sym from orders where id = p_id and user_id = auth.uid();
  if sym is null then raise exception 'Order not found'; end if;
  perform 1 from contracts where symbol = sym for update;  -- same lock order as matching
  if exists (select 1 from orders where id = p_id and status = 'open') then
    update orders set status = 'cancelled' where id = p_id;
    perform _release(p_id);
  end if;
end $$;

-- Daily sync (service role) -----------------------------------------------------

create function public._settle(p_symbol text, p_date date, p_reason text, p_on date) returns void language plpgsql as $$
declare
  c public.contracts;
  s date;
  o record;
  p record;
  v_payout numeric;
begin
  select * into c from public.contracts where symbol = p_symbol for update;
  s := least(greatest(p_date, c.listed_on), c.cap);
  for o in select id from public.orders where symbol = p_symbol and status = 'open' loop
    update public.orders set status = 'cancelled' where id = o.id;
    perform public._release(o.id);
  end loop;
  for p in select * from public.positions where symbol = p_symbol and qty <> 0 for update loop
    v_payout := case when p.qty > 0 then p.qty * (s - c.listed_on) else -p.qty * (c.cap - s) end * public._dollars_per_day();
    update public.accounts set cash = cash + v_payout where user_id = p.user_id;
    insert into public.settlements (user_id, symbol, qty, cost, payout, settlement_date)
    values (p.user_id, p_symbol, p.qty, p.cost, v_payout, s);
    update public.positions set qty = 0, cost = 0, realized = realized + v_payout - p.cost
     where user_id = p.user_id and symbol = p_symbol;
  end loop;
  update public.contracts set status = 'settled', tradeable = false, settlement_date = s,
         settlement_reason = p_reason, settled_on = p_on, updated_at = now()
   where symbol = p_symbol;
end $$;

-- A settlement date reviewed by hand later: pay the difference.
create function public._resettle(p_symbol text, p_date date, p_reason text) returns void language plpgsql as $$
declare
  c public.contracts;
  s date;
  r record;
  v_payout numeric;
begin
  select * into c from public.contracts where symbol = p_symbol for update;
  s := least(greatest(p_date, c.listed_on), c.cap);
  for r in select * from public.settlements where symbol = p_symbol for update loop
    v_payout := case when r.qty > 0 then r.qty * (s - c.listed_on) else -r.qty * (c.cap - s) end * public._dollars_per_day();
    update public.accounts set cash = cash + v_payout - r.payout where user_id = r.user_id;
    update public.positions set realized = realized + v_payout - r.payout where user_id = r.user_id and symbol = p_symbol;
    update public.settlements set payout = v_payout, settlement_date = s where user_id = r.user_id and symbol = p_symbol;
  end loop;
  update public.contracts set settlement_date = s, settlement_reason = p_reason, updated_at = now() where symbol = p_symbol;
end $$;

-- Replace the house quote: `size` contracts at the venue-derived bid and ask.
-- New house orders match like any other order, so resting user orders that
-- cross the new quote fill straight away.
create function public._refresh_house(p_symbol text, p_bid date, p_ask date, p_size int) returns void language plpgsql as $$
declare v_id bigint;
begin
  update public.orders set status = 'cancelled' where symbol = p_symbol and user_id is null and status = 'open';
  if p_bid is not null then
    insert into public.orders (user_id, symbol, side, price, qty, remaining)
    values (null, p_symbol, 'buy', p_bid, p_size, p_size) returning id into v_id;
    perform public._match(v_id);
  end if;
  if p_ask is not null then
    insert into public.orders (user_id, symbol, side, price, qty, remaining)
    values (null, p_symbol, 'sell', p_ask, p_size, p_size) returning id into v_id;
    perform public._match(v_id);
  end if;
end $$;

-- payload: {"today": "YYYY-MM-DD", "house_size": 50, "contracts": [<data/contracts.json entries + event_name>]}
create function public.daily_sync(payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record;
  c contracts;
  n int := 0;
  v_size int := coalesce((payload->>'house_size')::int, 50);
  v_today date := (payload->>'today')::date;
begin
  for r in select * from jsonb_to_recordset(payload->'contracts') as x(
      symbol text, event_id text, event_name text, listed_on date, cap date, status text, tradeable boolean,
      mark date, buy date, sell date, marked_on date, settlement_date date, settled_on date, settlement_reason text)
  loop
    insert into contracts (symbol, event_id, event_name, listed_on, cap)
    values (r.symbol, r.event_id, coalesce(r.event_name, r.event_id), r.listed_on, r.cap)
    on conflict (symbol) do update set event_name = excluded.event_name;
    select * into c from contracts where symbol = r.symbol for update;
    if r.status = 'settled' and r.settlement_date is not null then
      if c.status = 'open' then
        perform _settle(r.symbol, r.settlement_date, r.settlement_reason, coalesce(r.settled_on, v_today));
      elsif c.settlement_date is distinct from r.settlement_date then
        perform _resettle(r.symbol, r.settlement_date, r.settlement_reason);
      end if;
    elsif c.status = 'open' then
      update contracts set tradeable = coalesce(r.tradeable, false), mark = coalesce(r.mark, mark),
             house_bid = r.sell, house_ask = r.buy, marked_on = coalesce(r.marked_on, marked_on), updated_at = now()
       where symbol = r.symbol;
      perform _refresh_house(r.symbol, case when r.tradeable then r.sell end, case when r.tradeable then r.buy end, v_size);
    end if;
    n := n + 1;
  end loop;
  if v_today is not null then
    insert into equity_snapshots (day, user_id, equity)
    select v_today, user_id, equity from account_equity
    on conflict (day, user_id) do update set equity = excluded.equity;
  end if;
  return jsonb_build_object('contracts', n, 'accounts', (select count(*) from accounts));
end $$;

-- Row-level security -------------------------------------------------------------

alter table public.contracts enable row level security;
alter table public.accounts enable row level security;
alter table public.positions enable row level security;
alter table public.orders enable row level security;
alter table public.fills enable row level security;
alter table public.settlements enable row level security;
alter table public.equity_snapshots enable row level security;

create policy contracts_read on public.contracts for select using (true);
create policy accounts_own on public.accounts for select using (user_id = auth.uid());
create policy positions_own on public.positions for select using (user_id = auth.uid());
create policy orders_own on public.orders for select using (user_id = auth.uid());
create policy fills_own on public.fills for select using (buyer = auth.uid() or seller = auth.uid());
create policy settlements_own on public.settlements for select using (user_id = auth.uid());
create policy snapshots_own on public.equity_snapshots for select using (user_id = auth.uid());

-- Clients read only; all writes go through the functions.
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke all on public.account_equity from anon, authenticated;
grant select on public.order_book, public.recent_fills, public.leaderboard, public.contracts to anon, authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.place_order(text, text, date, int, text), public.cancel_order(bigint),
  public.set_display_name(text), public.my_summary(), public.delete_my_account() to authenticated;
-- the views compute with these (they run with the caller's privileges)
grant execute on function public._dollars_per_day(), public._starting_cash() to anon, authenticated;
grant execute on function public.daily_sync(jsonb) to service_role;
