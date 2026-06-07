-- ============================================================
--  ARTELA — Schema de start pentru Supabase (test cu prietenii)
-- ============================================================
--  Cum folosesti:
--  1. Intri pe supabase.com > proiectul tau > SQL Editor
--  2. Apesi "New query", lipesti tot acest fisier, apesi "Run"
--
--  Aceasta e o versiune SIMPLIFICATA a documentatiei tale de
--  backend, suficienta pentru a testa: conturi, profiluri,
--  magazine, produse si comenzi salvate intre sesiuni.
--  Supabase gestioneaza deja parolele/login-ul in tabela
--  interna "auth.users", deci nu mai stocam parole manual.
-- ============================================================

-- ---------- PROFILURI (legat de contul de autentificare) ----------
create table if not exists profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  role            text not null default 'client' check (role in ('client','shop_owner','admin')),
  name            text not null default '',
  avatar_url      text,
  location        text,
  reputation_score int default 100 check (reputation_score between 0 and 100),
  loyalty_points  int default 0,
  created_at      timestamptz default now()
);

-- ---------- MAGAZINE ----------
create table if not exists shops (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references auth.users(id) on delete cascade,
  name            text not null,
  initials        text,
  primary_color   text default '#B85C38',
  specialty       text,
  description     text,
  location_city   text,
  trust_score     int default 50,
  rating_avg      numeric(3,2) default 0,
  rating_count    int default 0,
  sales_count     int default 0,
  is_active       boolean default true,
  created_at      timestamptz default now()
);

-- ---------- PRODUSE ----------
create table if not exists products (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references shops(id) on delete cascade,
  category_key    text,
  name            text not null,
  description     text,
  price           numeric(10,2) not null default 0,
  image_url       text,
  in_stock        boolean default true,
  created_at      timestamptz default now()
);

-- ---------- COMENZI ----------
create table if not exists orders (
  id              uuid primary key default gen_random_uuid(),
  buyer_id        uuid not null references auth.users(id) on delete cascade,
  shop_id         uuid references shops(id) on delete set null,
  status          text not null default 'received'
                  check (status in ('received','working','quality','shipped','delivered','cancelled')),
  total           numeric(10,2) not null default 0,
  items           jsonb default '[]'::jsonb,
  shipping_method text,
  created_at      timestamptz default now()
);

-- ============================================================
--  ROW LEVEL SECURITY (RLS)
--  Fiecare utilizator vede/modifica doar ce are voie.
-- ============================================================
alter table profiles enable row level security;
alter table shops    enable row level security;
alter table products enable row level security;
alter table orders   enable row level security;

-- PROFILURI: oricine logat poate citi profiluri; iti editezi doar profilul tau
create policy "profiluri vizibile tuturor" on profiles
  for select using (true);
create policy "iti editezi profilul tau" on profiles
  for update using (auth.uid() = id);
create policy "iti creezi profilul tau" on profiles
  for insert with check (auth.uid() = id);

-- MAGAZINE: vizibile tuturor; le administreaza doar proprietarul
create policy "magazine vizibile tuturor" on shops
  for select using (true);
create policy "proprietarul isi gestioneaza magazinul" on shops
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- PRODUSE: vizibile tuturor; le adauga/editeaza doar proprietarul magazinului
create policy "produse vizibile tuturor" on products
  for select using (true);
create policy "proprietarul isi gestioneaza produsele" on products
  for all using (
    exists (select 1 from shops where shops.id = products.shop_id and shops.owner_id = auth.uid())
  ) with check (
    exists (select 1 from shops where shops.id = products.shop_id and shops.owner_id = auth.uid())
  );

-- COMENZI: cumparatorul isi vede comenzile; proprietarul vede comenzile catre magazinul lui
create policy "cumparatorul isi vede comenzile" on orders
  for select using (auth.uid() = buyer_id);
create policy "cumparatorul isi creeaza comenzi" on orders
  for insert with check (auth.uid() = buyer_id);
create policy "proprietarul vede comenzile magazinului" on orders
  for select using (
    exists (select 1 from shops where shops.id = orders.shop_id and shops.owner_id = auth.uid())
  );

-- ============================================================
--  TRIGGER: cand se inregistreaza un user nou, ii cream profilul
-- ============================================================
create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email,'@',1)));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();
