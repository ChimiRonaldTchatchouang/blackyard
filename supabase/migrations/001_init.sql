-- =====================================================================
-- Black Yard — schéma Supabase (Postgres) + règles de sécurité par rôle
-- À exécuter une fois dans Supabase > SQL Editor
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Horodatage serveur utilisé par la synchronisation ----------
create or replace function public.touch_synced_at() returns trigger
language plpgsql as $$
begin
  new.synced_at := clock_timestamp();
  return new;
end $$;

-- ---------- Profils (un par compte) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null,
  role text not null check (role in ('gerant','serveur')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  synced_at timestamptz not null default clock_timestamp()
);

create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'gerant' and active);
$$;

create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active);
$$;

-- ---------- Produits (sans prix d'achat) ----------
create table if not exists public.products (
  id uuid primary key,
  name text not null,
  category text not null,
  image text,                       -- miniature compressée (~50 Ko) en data URL
  sale_price integer not null check (sale_price >= 0),
  threshold integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default clock_timestamp()
);

-- ---------- Prix d'achat : visibles par le gérant uniquement (RG9) ----------
create table if not exists public.product_costs (
  product_id uuid primary key references public.products(id) on delete cascade,
  purchase_price integer not null check (purchase_price >= 0),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default clock_timestamp()
);

-- ---------- Mouvements de stock : le stock théorique = somme des quantités ----------
-- (aucun conflit possible entre téléphones hors ligne : on n'écrase jamais un total)
create table if not exists public.stock_movements (
  id uuid primary key,
  product_id uuid not null references public.products(id),
  qty integer not null,
  kind text not null check (kind in ('entree','vente','ajustement')),
  order_id uuid,
  user_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  synced_at timestamptz not null default clock_timestamp()
);

-- ---------- Sessions de caisse ----------
create table if not exists public.cash_sessions (
  id uuid primary key,
  user_id uuid not null references public.profiles(id),
  user_name text not null,
  status text not null check (status in ('ouverte','fermee')),
  opened_at timestamptz not null,
  open_counted_beers integer not null,
  open_expected_beers integer not null,
  closed_at timestamptz,
  close_counted_beers integer,
  close_expected_beers integer,
  counted_cash integer,
  expected_cash integer,
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default clock_timestamp()
);

-- ---------- Commandes ----------
create table if not exists public.orders (
  id uuid primary key,
  number text not null,
  session_id uuid not null references public.cash_sessions(id),
  user_id uuid not null references public.profiles(id),
  user_name text not null,
  customer_name text not null check (length(trim(customer_name)) > 0),   -- RG2
  customer_phone text,
  status text not null check (status in ('en_attente','payee','annulee')),
  payment text check (payment in ('especes','om','momo')),
  total integer not null default 0,
  cancel_reason text,
  created_at timestamptz not null,
  paid_at timestamptz,
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default clock_timestamp()
);

-- RG6 : une commande payée ou annulée est verrouillée (les renvois identiques sont ignorés)
create or replace function public.lock_closed_orders() returns trigger
language plpgsql as $$
begin
  if old.status <> 'en_attente' then
    return old;
  end if;
  return new;
end $$;

create table if not exists public.order_items (
  id uuid primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name text not null,
  qty integer not null check (qty > 0),
  unit_price integer not null,
  user_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  synced_at timestamptz not null default clock_timestamp()
);

-- Coût d'achat figé au moment de la vente, pour le calcul du bénéfice (gérant seulement)
create table if not exists public.order_item_costs (
  order_item_id uuid primary key references public.order_items(id) on delete cascade,
  unit_cost integer not null,
  synced_at timestamptz not null default clock_timestamp()
);

create or replace function public.fill_item_cost() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into order_item_costs(order_item_id, unit_cost)
  select new.id, coalesce((select purchase_price from product_costs where product_id = new.product_id), 0)
  on conflict (order_item_id) do nothing;
  return new;
end $$;

-- ---------- Alertes et journal ----------
create table if not exists public.alerts (
  id uuid primary key,
  type text not null,               -- seuil | ecart_ouverture | ecart_fermeture | annulation
  message text not null,
  data jsonb,
  user_id uuid not null references public.profiles(id),
  user_name text not null,
  read boolean not null default false,
  created_at timestamptz not null,
  synced_at timestamptz not null default clock_timestamp()
);

create table if not exists public.logs (
  id uuid primary key,
  type text not null,
  details text not null,
  user_id uuid not null references public.profiles(id),
  user_name text not null,
  created_at timestamptz not null,
  synced_at timestamptz not null default clock_timestamp()
);

create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);

-- ---------- Déclencheurs ----------
do $$
declare t text;
begin
  foreach t in array array['profiles','products','product_costs','stock_movements','cash_sessions',
                           'orders','order_items','order_item_costs','alerts','logs'] loop
    execute format('drop trigger if exists trg_synced_at on public.%I', t);
    execute format('create trigger trg_synced_at before insert or update on public.%I
                    for each row execute function public.touch_synced_at()', t);
    execute format('create index if not exists %I on public.%I(synced_at)', t || '_synced_idx', t);
  end loop;
end $$;

drop trigger if exists trg_lock_orders on public.orders;
create trigger trg_lock_orders before update on public.orders
  for each row execute function public.lock_closed_orders();

drop trigger if exists trg_item_cost on public.order_items;
create trigger trg_item_cost after insert on public.order_items
  for each row execute function public.fill_item_cost();

-- ---------- Sécurité par rôle (Row Level Security) ----------
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.product_costs enable row level security;
alter table public.stock_movements enable row level security;
alter table public.cash_sessions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_item_costs enable row level security;
alter table public.alerts enable row level security;
alter table public.logs enable row level security;
alter table public.push_subscriptions enable row level security;

-- Profils : chacun voit le sien, le gérant voit tout. Création/modification : fonction admin-users.
create policy profiles_read on public.profiles for select
  using (id = auth.uid() or public.is_manager());

-- Produits : lecture par tout compte actif, écriture par le gérant
create policy products_read on public.products for select using (public.is_active_user());
create policy products_write on public.products for insert with check (public.is_manager());
create policy products_update on public.products for update using (public.is_manager());

-- Prix d'achat : gérant uniquement (RG9)
create policy costs_all on public.product_costs for all
  using (public.is_manager()) with check (public.is_manager());

-- Mouvements : lecture par tous (stock théorique), le serveur n'inscrit que des ventes
create policy mov_read on public.stock_movements for select using (public.is_active_user());
create policy mov_insert on public.stock_movements for insert with check (
  user_id = auth.uid() and (public.is_manager() or (public.is_active_user() and kind = 'vente'))
);

-- Caisses : chacun la sienne, le gérant voit tout (RG8)
create policy cash_read on public.cash_sessions for select using (user_id = auth.uid() or public.is_manager());
create policy cash_insert on public.cash_sessions for insert with check (user_id = auth.uid() and public.is_active_user());
create policy cash_update on public.cash_sessions for update using (user_id = auth.uid() and public.is_active_user());

-- Commandes
create policy orders_read on public.orders for select using (user_id = auth.uid() or public.is_manager());
create policy orders_insert on public.orders for insert with check (user_id = auth.uid() and public.is_active_user());
create policy orders_update on public.orders for update using (user_id = auth.uid() and public.is_active_user());

create policy items_read on public.order_items for select using (user_id = auth.uid() or public.is_manager());
create policy items_insert on public.order_items for insert with check (user_id = auth.uid() and public.is_active_user());

create policy item_costs_read on public.order_item_costs for select using (public.is_manager());

-- Alertes : tout compte actif en émet, seul le gérant les lit
create policy alerts_insert on public.alerts for insert with check (user_id = auth.uid() and public.is_active_user());
create policy alerts_read on public.alerts for select using (public.is_manager());
create policy alerts_update on public.alerts for update using (public.is_manager());

-- Journal : tout compte actif écrit, seul le gérant lit (RG9)
create policy logs_insert on public.logs for insert with check (user_id = auth.uid() and public.is_active_user());
create policy logs_read on public.logs for select using (public.is_manager());

create policy push_own on public.push_subscriptions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Temps réel (le téléphone du gérant reçoit les changements en direct) ----------
do $$
declare t text;
begin
  foreach t in array array['profiles','products','product_costs','stock_movements','cash_sessions',
                           'orders','order_items','order_item_costs','alerts','logs'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
