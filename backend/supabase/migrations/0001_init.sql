-- =============================================================================
-- Click — migração inicial (Supabase: Postgres 15+ com PostGIS)
-- =============================================================================
-- Decisões gerais
--  * Geografia em `geography(…, 4326)`: distâncias em metros direto (ST_DWithin,
--    ST_Distance) sem projeção manual. Índices GIST em todas as colunas espaciais.
--  * Row Level Security LIGADA em todas as tabelas. Sem política = sem acesso.
--  * Escritas críticas (assinatura, pagamento, viagem do dia, PIN, repasse) só por
--    Edge Function com service_role (que ignora RLS). O cliente só escreve o que é
--    dele e de baixo risco: perfil, rotina, veículo, avaliação, denúncia.
--  * Funções auxiliares de RLS são SECURITY DEFINER + `search_path = ''` para
--    (1) não entrar em recursão de políticas entre groups ↔ group_members e
--    (2) não serem sequestráveis por objetos com o mesmo nome em outro schema.
--  * Preço = rateio (docs/seguranca/regulatorio.md): cota ÷ (passageiros + 1), teto
--    público de R$ 0,90/km (check em subscriptions.cost_per_km), taxa da plataforma
--    separada, cota liberada por viagem confirmada pelo PIN (ride_shares).
--  * Privacidade (LGPD, ver docs/seguranca): dados de identificação ficam em
--    `profile_private` (só o dono). O endereço exato do passageiro fica em
--    `member_pickups`, visível ao motorista só com assinatura ativa. Antes disso o
--    motorista vê apenas `group_members.pickup_area` (ponto arredondado ~150 m).
--  * Dias da semana como text[] com os mesmos códigos do motor de matching
--    ('mon'..'sun'), para não haver tradução entre banco e TypeScript.
-- =============================================================================

create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.user_role as enum ('passenger', 'driver', 'both');
create type public.verification_status as enum ('pending', 'verified', 'rejected');
create type public.group_status as enum ('open', 'full', 'paused', 'closed');
create type public.member_status as enum ('pending_payment', 'active', 'paused', 'left', 'removed');
create type public.subscription_status as enum ('pending', 'active', 'past_due', 'canceled', 'expired', 'refunded');
create type public.trip_status as enum ('scheduled', 'in_progress', 'completed', 'canceled');
create type public.trip_event_type as enum (
  'driver_started',     -- motorista saiu
  'approaching',        -- "seu Click passa em 10 min" (gerado pelo servidor)
  'check_in',           -- passageiro embarcou (PIN validado)
  'pin_failed',         -- PIN errado (antifraude: 3 falhas bloqueiam o check-in)
  'absence_notice',     -- passageiro avisou que não vai
  'no_show',            -- passageiro não apareceu sem avisar
  'dropoff',            -- passageiro desembarcou
  'driver_canceled',    -- motorista cancelou o dia
  'completed',          -- viagem encerrada
  'sos'                 -- botão de emergência
);
create type public.report_category as enum (
  'harassment', 'unsafe_driving', 'no_show', 'payment', 'fraud', 'vehicle_mismatch', 'other'
);
create type public.report_status as enum ('open', 'reviewing', 'resolved', 'dismissed');

-- Validação dos dias da semana (mesmos códigos de backend/matching/types.ts).
create or replace function public.valid_weekdays(days text[])
returns boolean
language sql immutable
set search_path = ''
as $$
  select days is not null
     and cardinality(days) between 1 and 7
     and days <@ array['mon','tue','wed','thu','fri','sat','sun']::text[];
$$;

-- Trigger genérico de updated_at.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Perfis
-- -----------------------------------------------------------------------------
-- Cartão público (dentro do grupo): só o necessário para reconhecer a pessoa.
create table public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  display_name        text not null check (char_length(display_name) between 2 and 40), -- "Ana R."
  avatar_url          text,
  role                public.user_role not null default 'passenger',
  verification_status public.verification_status not null default 'pending',
  rating_avg          numeric(3, 2) check (rating_avg between 1 and 5),
  rating_count        integer not null default 0 check (rating_count >= 0),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
comment on table public.profiles is
  'Cartão público do usuário. Visível ao próprio e a quem divide grupo com ele. Sem dados sensíveis.';

-- Dados pessoais: só o dono lê/escreve. Documento só como hash (verificação é feita
-- por provedor externo; guardamos o resultado, não a imagem).
create table public.profile_private (
  user_id            uuid primary key references public.profiles (id) on delete cascade,
  full_name          text not null,
  birth_date         date,
  document_hash      text,                       -- sha256(CPF + pepper), para detectar contas duplicadas
  emergency_name     text,
  emergency_phone    text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
comment on table public.profile_private is 'Dados pessoais (LGPD). Somente o titular.';

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger profile_private_touch before update on public.profile_private
  for each row execute function public.touch_updated_at();

-- Cria o perfil quando o usuário se cadastra pelo SMS (Supabase Auth).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), 'Novo usuário'))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Veículos
-- -----------------------------------------------------------------------------
create table public.vehicles (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles (id) on delete cascade,
  make            text not null,
  model           text not null,
  color           text not null,
  plate           text not null check (plate ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'), -- Mercosul ou antiga
  year            smallint check (year between 1990 and 2100),
  passenger_seats smallint not null check (passenger_seats between 1 and 6),
  km_per_liter    numeric(4, 1) check (km_per_liter > 0),  -- para custo/km próprio no pricing
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index vehicles_plate_active_uq on public.vehicles (plate) where active;
create index vehicles_owner_idx on public.vehicles (owner_id);
create trigger vehicles_touch before update on public.vehicles
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Rotinas ("Minha rotina") — endereço exato: só o dono vê.
-- -----------------------------------------------------------------------------
create table public.routines (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete cascade,
  role              text not null check (role in ('passenger', 'driver')),
  origin            extensions.geography(point, 4326) not null,
  destination       extensions.geography(point, 4326) not null,
  origin_label      text,      -- "Rua X, 123 — Trindade" (exibição para o próprio usuário)
  destination_label text,
  days              text[] not null check (public.valid_weekdays(days)),
  arrival_earliest  time not null,
  arrival_latest    time not null,
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (arrival_earliest <= arrival_latest),
  check (arrival_latest - arrival_earliest <= interval '2 hours')
);
comment on table public.routines is
  'Trajeto diário do usuário. Endereço exato: só o dono. O match roda em Edge Function (service_role).';
create index routines_user_idx on public.routines (user_id);
create index routines_origin_gix on public.routines using gist (origin) where active;
create index routines_destination_gix on public.routines using gist (destination) where active;
-- No máximo uma rotina ativa por papel (fase 1: só a ida casa → trabalho).
create unique index routines_one_active_uq on public.routines (user_id, role) where active;
create trigger routines_touch before update on public.routines
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Rota base do motorista (polilinha do OSRM)
-- -----------------------------------------------------------------------------
create table public.driver_routes (
  id           uuid primary key default gen_random_uuid(),
  driver_id    uuid not null references public.profiles (id) on delete cascade,
  routine_id   uuid not null references public.routines (id) on delete cascade,
  path         extensions.geography(linestring, 4326) not null,
  distance_m   integer not null check (distance_m > 0),
  duration_s   integer not null check (duration_s > 0),
  source       text not null default 'osrm' check (source in ('osrm', 'valhalla', 'google', 'haversine')),
  computed_at  timestamptz not null default now()
);
comment on table public.driver_routes is
  'Rota base casa → trabalho do motorista. Começa na casa dele: só o próprio motorista lê. '
  'Passageiros recebem, via Edge Function, apenas o trecho a partir do primeiro embarque.';
create unique index driver_routes_routine_uq on public.driver_routes (routine_id);
create index driver_routes_driver_idx on public.driver_routes (driver_id);
create index driver_routes_path_gix on public.driver_routes using gist (path);

-- -----------------------------------------------------------------------------
-- Grupos Click
-- -----------------------------------------------------------------------------
create table public.groups (
  id               uuid primary key default gen_random_uuid(),
  driver_id        uuid not null references public.profiles (id) on delete restrict,
  vehicle_id       uuid not null references public.vehicles (id) on delete restrict,
  driver_route_id  uuid not null references public.driver_routes (id) on delete restrict,
  seats_offered    smallint not null check (seats_offered between 1 and 6),
  days             text[] not null check (public.valid_weekdays(days)),
  arrival_time     time not null,                 -- chegada fixa no destino final
  planned_departure time,                         -- recalculada a cada mudança no grupo
  detour_minutes   numeric(4, 1) not null default 0 check (detour_minutes >= 0),
  status           public.group_status not null default 'open',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index groups_driver_idx on public.groups (driver_id);
create index groups_open_idx on public.groups (status) where status = 'open';
create trigger groups_touch before update on public.groups
  for each row execute function public.touch_updated_at();

create table public.group_members (
  id             uuid primary key default gen_random_uuid(),
  group_id       uuid not null references public.groups (id) on delete cascade,
  passenger_id   uuid not null references public.profiles (id) on delete cascade,
  routine_id     uuid references public.routines (id) on delete set null,
  status         public.member_status not null default 'pending_payment',
  pickup_order   smallint not null check (pickup_order >= 0),
  dropoff_order  smallint not null check (dropoff_order > pickup_order),
  pickup_time    time not null,
  dropoff_time   time not null,
  -- Ponto aproximado (arredondado a ~150 m) — o que o motorista vê antes da assinatura.
  pickup_area    extensions.geography(point, 4326) not null,
  walk_meters    smallint not null default 0 check (walk_meters between 0 and 400),
  joined_at      timestamptz not null default now(),
  left_at        timestamptz,
  updated_at     timestamptz not null default now()
);
create unique index group_members_one_seat_uq
  on public.group_members (group_id, passenger_id)
  where status in ('pending_payment', 'active', 'paused');
create index group_members_passenger_idx on public.group_members (passenger_id);
create index group_members_group_idx on public.group_members (group_id);
create index group_members_area_gix on public.group_members using gist (pickup_area);
create trigger group_members_touch before update on public.group_members
  for each row execute function public.touch_updated_at();

-- Endereço exato de embarque/desembarque (pode ser a porta de casa).
create table public.member_pickups (
  member_id       uuid primary key references public.group_members (id) on delete cascade,
  pickup_point    extensions.geography(point, 4326) not null,
  pickup_label    text,
  dropoff_point   extensions.geography(point, 4326) not null,
  dropoff_label   text,
  pickup_mode     text not null check (pickup_mode in ('door', 'route_point')),
  updated_at      timestamptz not null default now()
);
comment on table public.member_pickups is
  'Endereço exato do passageiro no grupo. Motorista só vê com assinatura ativa (política abaixo).';
create index member_pickups_pickup_gix on public.member_pickups using gist (pickup_point);

-- -----------------------------------------------------------------------------
-- Assinaturas (pacote de 30 dias)
-- -----------------------------------------------------------------------------
create table public.subscriptions (
  id                  uuid primary key default gen_random_uuid(),
  member_id           uuid not null references public.group_members (id) on delete restrict,
  passenger_id        uuid not null references public.profiles (id) on delete restrict,
  group_id            uuid not null references public.groups (id) on delete restrict,
  status              public.subscription_status not null default 'pending',
  period_start        date not null,
  period_end          date not null,
  -- Valores em centavos (inteiros: nada de float em dinheiro). Duas parcelas
  -- separadas (docs/seguranca/regulatorio.md, 4 e 5.4):
  --   share_cents        = cota de rateio = custo/km × km × dias ÷ (passageiros + 1);
  --                        nasce na subconta do motorista (split do PSP) e é liberada
  --                        viagem a viagem (ride_shares), nunca é receita do Click;
  --   platform_fee_cents = taxa da plataforma (15%), cobrada à parte do passageiro.
  amount_cents        integer not null check (amount_cents > 0),
  share_cents         integer not null check (share_cents >= 0),
  platform_fee_cents  integer not null check (platform_fee_cents >= 0),
  share_per_ride_cents integer not null check (share_per_ride_cents >= 0),
  cost_per_km         numeric(6, 4) not null check (cost_per_km > 0 and cost_per_km <= 0.90), -- teto público
  rides_planned       smallint not null check (rides_planned > 0),
  price_breakdown     jsonb not null,             -- snapshot do PriceBreakdown do motor (memória de cálculo)
  payment_method      text check (payment_method in ('pix', 'card')),
  payment_provider    text,                       -- 'asaas' | 'pagarme' (decisão da Fase 2)
  payment_id          text,                       -- id da cobrança no provedor
  auto_renew          boolean not null default true,
  canceled_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (period_end > period_start),
  check (share_cents + platform_fee_cents = amount_cents)
);
create unique index subscriptions_payment_uq on public.subscriptions (payment_provider, payment_id)
  where payment_id is not null;
create index subscriptions_member_idx on public.subscriptions (member_id, period_end desc);
create index subscriptions_group_idx on public.subscriptions (group_id);
create index subscriptions_renewal_idx on public.subscriptions (period_end)
  where status = 'active' and auto_renew;
-- Uma assinatura vigente por vaga.
create unique index subscriptions_one_active_uq on public.subscriptions (member_id)
  where status in ('pending', 'active', 'past_due');
create trigger subscriptions_touch before update on public.subscriptions
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Viagens do dia
-- -----------------------------------------------------------------------------
create table public.trips (
  id                uuid primary key default gen_random_uuid(),
  group_id          uuid not null references public.groups (id) on delete cascade,
  service_date      date not null,
  status            public.trip_status not null default 'scheduled',
  planned_departure timestamptz not null,
  planned_arrival   timestamptz not null,
  started_at        timestamptz,
  completed_at      timestamptz,
  created_at        timestamptz not null default now(),
  unique (group_id, service_date)
);
create index trips_date_idx on public.trips (service_date, status);

-- PIN de embarque (4 dígitos) por passageiro por viagem. Só o passageiro lê;
-- o motorista digita e a Edge Function confere. Nunca vai para o motorista.
create table public.trip_pins (
  trip_id      uuid not null references public.trips (id) on delete cascade,
  passenger_id uuid not null references public.profiles (id) on delete cascade,
  pin          char(4) not null check (pin ~ '^[0-9]{4}$'),
  failed_tries smallint not null default 0,
  verified_at  timestamptz,
  primary key (trip_id, passenger_id)
);

create table public.trip_events (
  id           bigint generated always as identity primary key,
  trip_id      uuid not null references public.trips (id) on delete cascade,
  member_id    uuid references public.group_members (id) on delete set null,
  actor_id     uuid references public.profiles (id) on delete set null,
  type         public.trip_event_type not null,
  location     extensions.geography(point, 4326),
  payload      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index trip_events_trip_idx on public.trip_events (trip_id, created_at);
create index trip_events_location_gix on public.trip_events using gist (location);
-- Um aviso de ausência por passageiro por viagem.
create unique index trip_events_one_absence_uq on public.trip_events (trip_id, member_id)
  where type = 'absence_notice';

-- Liquidação da cota por viagem. A cota do dia só é liberada ao motorista quando a
-- viagem acontece (check-in com PIN). Regras (regulatorio.md, 4 e 8.5):
--   released  → check-in com PIN confirmado;
--   due       → passageiro faltou sem aviso no prazo (no-show): o custo do motorista existiu;
--   credited  → passageiro avisou ausência no prazo, ou o motorista cancelou o dia:
--               a cota volta como crédito/estorno ao passageiro.
create table public.ride_shares (
  id              uuid primary key default gen_random_uuid(),
  trip_id         uuid not null references public.trips (id) on delete restrict,
  subscription_id uuid not null references public.subscriptions (id) on delete restrict,
  passenger_id    uuid not null references public.profiles (id) on delete restrict,
  driver_id       uuid not null references public.profiles (id) on delete restrict,
  amount_cents    integer not null check (amount_cents >= 0),
  status          text not null default 'pending'
                  check (status in ('pending', 'released', 'due', 'credited')),
  settled_at      timestamptz,
  psp_transfer_id text,                           -- liberação/estorno no PSP
  created_at      timestamptz not null default now(),
  unique (trip_id, passenger_id)
);
create index ride_shares_driver_idx on public.ride_shares (driver_id, status);
create index ride_shares_subscription_idx on public.ride_shares (subscription_id);

-- -----------------------------------------------------------------------------
-- Avaliações e denúncias
-- -----------------------------------------------------------------------------
create table public.ratings (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips (id) on delete cascade,
  rater_id   uuid not null references public.profiles (id) on delete cascade,
  ratee_id   uuid not null references public.profiles (id) on delete cascade,
  score      smallint not null check (score between 1 and 5),
  tags       text[] not null default '{}',
  comment    text check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  unique (trip_id, rater_id, ratee_id),
  check (rater_id <> ratee_id)
);
create index ratings_ratee_idx on public.ratings (ratee_id);

create table public.reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null references public.profiles (id) on delete cascade,
  reported_id  uuid references public.profiles (id) on delete set null,
  group_id     uuid references public.groups (id) on delete set null,
  trip_id      uuid references public.trips (id) on delete set null,
  category     public.report_category not null,
  description  text not null check (char_length(description) between 5 and 4000),
  status       public.report_status not null default 'open',
  resolution   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (reporter_id <> reported_id)
);
create index reports_status_idx on public.reports (status, created_at);
create index reports_reported_idx on public.reports (reported_id);
create trigger reports_touch before update on public.reports
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- Funções auxiliares de autorização (usadas nas políticas)
-- =============================================================================
create or replace function public.is_group_driver(p_group uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.groups g
    where g.id = p_group and g.driver_id = (select auth.uid())
  );
$$;

create or replace function public.is_group_member(p_group uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = p_group
      and m.passenger_id = (select auth.uid())
      and m.status in ('pending_payment', 'active', 'paused')
  );
$$;

create or replace function public.in_group(p_group uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_group_driver(p_group) or public.is_group_member(p_group);
$$;

-- O usuário logado divide algum grupo vigente com `p_other`?
create or replace function public.shares_group(p_other uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select g.id from public.groups g where g.driver_id = (select auth.uid())
    union
    select m.group_id from public.group_members m
    where m.passenger_id = (select auth.uid()) and m.status in ('pending_payment', 'active', 'paused')
  )
  select exists (
    select 1 from mine
    join public.groups g on g.id = mine.id
    where g.driver_id = p_other
       or exists (
         select 1 from public.group_members m
         where m.group_id = g.id and m.passenger_id = p_other
           and m.status in ('pending_payment', 'active', 'paused')
       )
  );
$$;

-- A vaga tem assinatura paga e vigente hoje?
create or replace function public.has_active_subscription(p_member uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions s
    where s.member_id = p_member
      and s.status = 'active'
      and current_date between s.period_start and s.period_end
  );
$$;

create or replace function public.trip_group(p_trip uuid)
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select t.group_id from public.trips t where t.id = p_trip;
$$;

-- Funções de autorização não precisam ser chamadas diretamente pelo app.
revoke execute on function public.is_group_driver(uuid), public.is_group_member(uuid), public.in_group(uuid),
  public.shares_group(uuid), public.has_active_subscription(uuid), public.trip_group(uuid)
  from public, anon;
grant execute on function public.is_group_driver(uuid), public.is_group_member(uuid), public.in_group(uuid),
  public.shares_group(uuid), public.has_active_subscription(uuid), public.trip_group(uuid)
  to authenticated;

-- =============================================================================
-- Row Level Security
-- =============================================================================
alter table public.profiles        enable row level security;
alter table public.profile_private enable row level security;
alter table public.vehicles        enable row level security;
alter table public.routines        enable row level security;
alter table public.driver_routes   enable row level security;
alter table public.groups          enable row level security;
alter table public.group_members   enable row level security;
alter table public.member_pickups  enable row level security;
alter table public.subscriptions   enable row level security;
alter table public.trips           enable row level security;
alter table public.trip_pins       enable row level security;
alter table public.trip_events     enable row level security;
alter table public.ride_shares     enable row level security;
alter table public.ratings         enable row level security;
alter table public.reports         enable row level security;

-- Anônimo não lê nada.
revoke all on all tables in schema public from anon;

-- profiles: eu + quem divide grupo comigo. Só eu edito o meu (exceto campos controlados).
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_group(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
-- verification_status e rating_* só mudam por service_role / trigger.
revoke update on public.profiles from authenticated;
grant update (display_name, avatar_url, role) on public.profiles to authenticated;

-- profile_private: só o titular.
create policy profile_private_all on public.profile_private for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- vehicles: dono gerencia; membros do grupo veem (precisam de placa/cor/modelo para embarcar).
create policy vehicles_owner_all on public.vehicles for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy vehicles_member_select on public.vehicles for select to authenticated
  using (exists (
    select 1 from public.groups g
    where g.vehicle_id = vehicles.id and public.is_group_member(g.id)
  ));

-- routines: só o dono (endereço exato de casa e trabalho).
create policy routines_owner_all on public.routines for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- driver_routes: só o motorista (a linha começa na casa dele). Escrita pela função de rota.
create policy driver_routes_owner_select on public.driver_routes for select to authenticated
  using (driver_id = (select auth.uid()));

-- groups: motorista e membros leem. Criação/alteração por Edge Function
-- (precisa recalcular sequência, horários e preços de todo o grupo).
create policy groups_select on public.groups for select to authenticated
  using (driver_id = (select auth.uid()) or public.is_group_member(id));

-- group_members: o próprio passageiro, o motorista do grupo e os colegas de grupo.
-- (pickup_area é aproximado; colegas veem a ordem de embarque e horários.)
create policy group_members_select on public.group_members for select to authenticated
  using (passenger_id = (select auth.uid()) or public.in_group(group_id));

-- member_pickups: endereço exato.
--  * passageiro: sempre o seu;
--  * motorista: só se a vaga tem assinatura ativa e vigente;
--  * colegas de grupo: nunca.
create policy member_pickups_passenger_select on public.member_pickups for select to authenticated
  using (exists (
    select 1 from public.group_members m
    where m.id = member_pickups.member_id and m.passenger_id = (select auth.uid())
  ));
create policy member_pickups_driver_select on public.member_pickups for select to authenticated
  using (
    public.has_active_subscription(member_id)
    and exists (
      select 1 from public.group_members m
      where m.id = member_pickups.member_id and public.is_group_driver(m.group_id)
    )
  );

-- subscriptions: passageiro vê as suas; motorista vê as do seu grupo (para saber o
-- repasse). Escrita só pelo webhook de pagamento (service_role).
create policy subscriptions_passenger_select on public.subscriptions for select to authenticated
  using (passenger_id = (select auth.uid()));
create policy subscriptions_driver_select on public.subscriptions for select to authenticated
  using (public.is_group_driver(group_id));

-- trips: quem está no grupo.
create policy trips_select on public.trips for select to authenticated
  using (public.in_group(group_id));

-- trip_pins: só o passageiro dono do PIN. Motorista nunca lê.
create policy trip_pins_owner_select on public.trip_pins for select to authenticated
  using (passenger_id = (select auth.uid()));

-- trip_events: quem está no grupo lê. Escrita por Edge Function (check-in, ausência,
-- SOS etc. têm regras de horário e efeitos colaterais: notificação, repasse, antifraude).
create policy trip_events_select on public.trip_events for select to authenticated
  using (public.in_group(public.trip_group(trip_id)));

-- ride_shares: passageiro vê as suas cotas; motorista vê o que recebeu (demonstrativo
-- "rateio recebido × custo do trajeto"). Escrita só por Edge Function.
create policy ride_shares_select on public.ride_shares for select to authenticated
  using (passenger_id = (select auth.uid()) or driver_id = (select auth.uid()));

-- ratings: insiro só como eu mesmo, numa viagem concluída do meu grupo, avaliando
-- alguém que também estava nela. Leio só as que eu dei (avaliado vê só a média no
-- perfil — evita retaliação).
create policy ratings_insert on public.ratings for insert to authenticated
  with check (
    rater_id = (select auth.uid())
    and exists (
      select 1 from public.trips t
      where t.id = ratings.trip_id
        and t.status = 'completed'
        and t.service_date >= current_date - 7
        and public.in_group(t.group_id)
        and (
          exists (select 1 from public.groups g where g.id = t.group_id and g.driver_id = ratings.ratee_id)
          or exists (
            select 1 from public.group_members m
            where m.group_id = t.group_id and m.passenger_id = ratings.ratee_id
          )
        )
    )
  );
create policy ratings_select_own on public.ratings for select to authenticated
  using (rater_id = (select auth.uid()));

-- reports: denuncio como eu mesmo; leio só as minhas. O denunciado não vê.
-- Moderação usa service_role (painel interno).
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()));
create policy reports_select_own on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));

-- =============================================================================
-- Média de avaliação desnormalizada no perfil
-- =============================================================================
create or replace function public.refresh_rating()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles p
     set rating_avg = sub.avg_score,
         rating_count = sub.n
    from (
      select round(avg(score)::numeric, 2) as avg_score, count(*)::int as n
      from public.ratings where ratee_id = new.ratee_id
    ) sub
   where p.id = new.ratee_id;
  return new;
end;
$$;

create trigger ratings_refresh after insert on public.ratings
  for each row execute function public.refresh_rating();

-- =============================================================================
-- Pré-filtro geoespacial do match (passo 2 do docs/01, seção "O coração")
-- =============================================================================
-- Devolve grupos abertos cuja rota passa a ≤ p_corridor_m da origem E do destino
-- do passageiro, com a origem antes do destino no sentido da rota, dias em comum
-- e lugar livre. O motor de inserção (backend/matching) roda depois, só nesses.
create or replace function public.match_candidates(
  p_origin      extensions.geography,
  p_destination extensions.geography,
  p_days        text[],
  p_corridor_m  integer default 2000,
  p_limit       integer default 50
)
returns table (
  group_id        uuid,
  driver_id       uuid,
  driver_route_id uuid,
  seats_free      integer,
  origin_dist_m   double precision,
  dest_dist_m     double precision
)
language sql stable security definer
set search_path = ''
as $$
  select g.id, g.driver_id, r.id,
         g.seats_offered - coalesce(m.n, 0) as seats_free,
         extensions.st_distance(r.path, p_origin)      as origin_dist_m,
         extensions.st_distance(r.path, p_destination) as dest_dist_m
  from public.groups g
  join public.driver_routes r on r.id = g.driver_route_id
  left join lateral (
    select count(*)::int as n from public.group_members gm
    where gm.group_id = g.id and gm.status in ('pending_payment', 'active', 'paused')
  ) m on true
  where g.status = 'open'
    and g.days && p_days
    and g.seats_offered > coalesce(m.n, 0)
    and extensions.st_dwithin(r.path, p_origin, p_corridor_m)        -- usa driver_routes_path_gix
    and extensions.st_dwithin(r.path, p_destination, p_corridor_m)
    and extensions.st_linelocatepoint(r.path::extensions.geometry, p_origin::extensions.geometry)
      < extensions.st_linelocatepoint(r.path::extensions.geometry, p_destination::extensions.geometry)
  -- (ORDER BY não aceita expressão sobre aliases da saída: repete as distâncias.)
  order by extensions.st_distance(r.path, p_origin) + extensions.st_distance(r.path, p_destination)
  limit p_limit;
$$;
comment on function public.match_candidates is
  'Pré-filtro do match. Só service_role (Edge Function match-search): expõe grupos de terceiros.';
revoke execute on function public.match_candidates(extensions.geography, extensions.geography, text[], integer, integer)
  from public, anon, authenticated;

-- =============================================================================
-- Realtime: localização ao vivo por Broadcast autorizado
-- =============================================================================
-- Canal privado `trip:<trip_id>`. Motorista publica a posição; membros do grupo
-- recebem. Nada é gravado em tabela (só o último ponto vai para trip_events quando
-- há evento). Só roda no Supabase (schema realtime).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'realtime')
     and to_regclass('realtime.messages') is not null then
    execute $p$
      create policy trip_channel_receive on realtime.messages for select to authenticated
      using (
        realtime.topic() like 'trip:%'
        and public.in_group(public.trip_group(nullif(split_part(realtime.topic(), ':', 2), '')::uuid))
      )
    $p$;
    execute $p$
      create policy trip_channel_send on realtime.messages for insert to authenticated
      with check (
        realtime.topic() like 'trip:%'
        and realtime.messages.extension = 'broadcast'
        and public.is_group_driver(public.trip_group(nullif(split_part(realtime.topic(), ':', 2), '')::uuid))
      )
    $p$;
  end if;
end;
$$;
