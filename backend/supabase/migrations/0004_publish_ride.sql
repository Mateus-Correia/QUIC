-- =============================================================================
-- Click — motorista publica a carona (Edge Function ride-publish)
-- =============================================================================
-- * Limites escolhidos pelo motorista no grupo: desvio máximo (min) e limite de
--   paradas para buscar passageiros. O motor (backend/matching) usa os dois.
-- * Paradas intermediárias do motorista (ex.: deixar o filho na escola) ficam em
--   `driver_route_waypoints`: endereço exato, só o próprio motorista lê (igual a
--   `driver_routes`). Passageiros só veem a linha da rota pela Edge Function.
-- * Escrita atômica por `publish_driver_ride` (SECURITY DEFINER, só service_role):
--   veículo, papel, rotina, rota, paradas e grupo numa transação.
-- * Leitura pelo app: view `my_driver_ride` (security_invoker: vale a RLS de
--   groups/driver_routes/routines/vehicles), com coordenadas como números/GeoJSON.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Limites no grupo
-- -----------------------------------------------------------------------------
alter table public.groups
  add column max_detour_minutes numeric(4, 1) not null default 8
    check (max_detour_minutes between 2 and 15),
  add column max_stops smallint not null default 4
    check (max_stops between 1 and 6);
-- (Sem check max_stops <= seats_offered: grupos antigos/seed com 3 vagas ficariam
-- inválidos com o padrão 4. A Edge Function e publish_driver_ride garantem isso, e o
-- motor aplica os dois limites — o menor vale.)
comment on column public.groups.max_detour_minutes is
  'Desvio total máximo aceito pelo motorista, minutos (vs. rota direta).';
comment on column public.groups.max_stops is
  'Limite de passageiros a buscar (paradas de embarque). Atingido: o grupo não entra no match.';

-- -----------------------------------------------------------------------------
-- Paradas intermediárias do motorista (endereço exato: só o dono)
-- -----------------------------------------------------------------------------
create table public.driver_route_waypoints (
  id              uuid primary key default gen_random_uuid(),
  driver_route_id uuid not null references public.driver_routes (id) on delete cascade,
  driver_id       uuid not null references public.profiles (id) on delete cascade,
  seq             smallint not null check (seq between 1 and 3),  -- ordem no caminho
  point           extensions.geography(point, 4326) not null,
  label           text check (char_length(label) <= 120),
  unique (driver_route_id, seq)
);
comment on table public.driver_route_waypoints is
  'Paradas intermediárias da rota base do motorista. Só o motorista lê. Escrita por publish_driver_ride.';
create index driver_route_waypoints_driver_idx on public.driver_route_waypoints (driver_id);

alter table public.driver_route_waypoints enable row level security;
create policy driver_route_waypoints_owner_select on public.driver_route_waypoints for select to authenticated
  using (driver_id = (select auth.uid()));
revoke all on public.driver_route_waypoints from anon;
revoke insert, update, delete, truncate on public.driver_route_waypoints from authenticated;

-- -----------------------------------------------------------------------------
-- Carona publicada do motorista logado (leitura do app)
-- -----------------------------------------------------------------------------
create view public.my_driver_ride
with (security_invoker = on) as
select g.id                                                   as group_id,
       g.status,
       g.seats_offered                                        as seats,
       (select count(*)::int from public.group_members m
         where m.group_id = g.id and m.status in ('pending_payment', 'active', 'paused')) as seats_filled,
       g.days,
       to_char(g.arrival_time, 'HH24:MI')                     as arrival_time,
       to_char(g.planned_departure, 'HH24:MI')                as planned_departure,
       g.max_detour_minutes::float8                           as max_detour_minutes,
       g.max_stops,
       r.origin_label,
       r.destination_label,
       extensions.st_y(r.origin::extensions.geometry)         as origin_lat,
       extensions.st_x(r.origin::extensions.geometry)         as origin_lng,
       extensions.st_y(r.destination::extensions.geometry)    as destination_lat,
       extensions.st_x(r.destination::extensions.geometry)    as destination_lng,
       -- GeoJSON LineString: [[lng, lat], ...]
       (extensions.st_asgeojson(dr.path::extensions.geometry)::jsonb) -> 'coordinates' as route_line,
       coalesce((
         select jsonb_agg(jsonb_build_object(
                  'lat',   extensions.st_y(w.point::extensions.geometry),
                  'lng',   extensions.st_x(w.point::extensions.geometry),
                  'label', w.label) order by w.seq)
         from public.driver_route_waypoints w
         where w.driver_route_id = dr.id
       ), '[]'::jsonb)                                        as stops,
       dr.distance_m,
       dr.duration_s,
       jsonb_build_object(
         'id', v.id, 'make', v.make, 'model', v.model, 'color', v.color,
         'plate', v.plate, 'kmPerLiter', v.km_per_liter
       )                                                      as vehicle,
       g.updated_at
from public.groups g
join public.driver_routes dr on dr.id = g.driver_route_id
join public.routines r       on r.id = dr.routine_id
join public.vehicles v       on v.id = g.vehicle_id
where g.driver_id = (select auth.uid())
  and g.status in ('open', 'full', 'paused')
order by g.created_at desc
limit 1;

comment on view public.my_driver_ride is 'Carona vigente do motorista logado, com coordenadas legíveis.';
revoke all on public.my_driver_ride from anon;
grant select on public.my_driver_ride to authenticated;

-- -----------------------------------------------------------------------------
-- Publicar / editar a carona (atômico). Só service_role (Edge Function ride-publish).
-- -----------------------------------------------------------------------------
-- Regras:
--  * a carona vigente SEM passageiros é encerrada (status 'closed') e substituída;
--    COM passageiros, recusa ('has_members'): mudar o trajeto exige refazer o match
--    de quem já assinou (fluxo de suporte por enquanto);
--  * veículo: mesma placa → atualiza; placa nova → desativa o anterior e cria outro;
--    placa ativa em outra conta → 'plate_taken';
--  * papel: 'passenger' vira 'driver'; 'both' continua 'both'.
create or replace function public.publish_driver_ride(
  p_driver            uuid,
  p_origin            extensions.geography,
  p_origin_label      text,
  p_destination       extensions.geography,
  p_destination_label text,
  p_waypoints         jsonb,
  p_path              extensions.geography,
  p_distance_m        integer,
  p_duration_s        integer,
  p_days              text[],
  p_arrival           time,
  p_seats             smallint,
  p_max_stops         smallint,
  p_max_detour        numeric,
  p_vehicle           jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plate   text := upper(regexp_replace(coalesce(p_vehicle ->> 'plate', ''), '[^A-Za-z0-9]', '', 'g'));
  v_kml     numeric := nullif(p_vehicle ->> 'kmPerLiter', '')::numeric;
  v_vehicle uuid;
  v_routine uuid;
  v_route   uuid;
  v_group   uuid;
  v_wp      jsonb;
  v_seq     smallint := 0;
begin
  if p_max_stops is null or p_seats is null or p_max_stops > p_seats then
    raise exception 'max_stops_gt_seats';
  end if;
  if jsonb_typeof(coalesce(p_waypoints, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_waypoints, '[]'::jsonb)) > 3 then
    raise exception 'too_many_stops';
  end if;

  -- Serializa publicações do mesmo motorista (duplo toque, duas abas).
  perform 1 from public.profiles where id = p_driver for update;
  if not found then
    raise exception 'profile_not_found';
  end if;

  -- Carona vigente com passageiros não é trocada por aqui.
  if exists (
    select 1 from public.groups g
    join public.group_members m on m.group_id = g.id
    where g.driver_id = p_driver
      and g.status in ('open', 'full', 'paused')
      and m.status in ('pending_payment', 'active', 'paused')
  ) then
    raise exception 'has_members';
  end if;

  update public.groups set status = 'closed'
   where driver_id = p_driver and status in ('open', 'full', 'paused');
  update public.routines set active = false
   where user_id = p_driver and role = 'driver' and active;

  -- Veículo (fase 1: um carro ativo por motorista).
  if exists (select 1 from public.vehicles where plate = v_plate and active and owner_id <> p_driver) then
    raise exception 'plate_taken';
  end if;
  select id into v_vehicle from public.vehicles
   where owner_id = p_driver and active and plate = v_plate
   limit 1;
  if v_vehicle is null then
    update public.vehicles set active = false where owner_id = p_driver and active;
    insert into public.vehicles (owner_id, make, model, color, plate, passenger_seats, km_per_liter)
    values (p_driver, p_vehicle ->> 'make', p_vehicle ->> 'model', p_vehicle ->> 'color', v_plate, p_seats, v_kml)
    returning id into v_vehicle;
  else
    update public.vehicles
       set make = p_vehicle ->> 'make',
           model = p_vehicle ->> 'model',
           color = p_vehicle ->> 'color',
           km_per_liter = v_kml,
           passenger_seats = greatest(passenger_seats, p_seats)
     where id = v_vehicle;
  end if;

  update public.profiles set role = 'driver' where id = p_driver and role = 'passenger';

  -- Chegada fixa: a janela da rotina do motorista é o próprio horário.
  insert into public.routines (user_id, role, origin, destination, origin_label, destination_label,
                               days, arrival_earliest, arrival_latest)
  values (p_driver, 'driver', p_origin, p_destination, p_origin_label, p_destination_label,
          p_days, p_arrival, p_arrival)
  returning id into v_routine;

  insert into public.driver_routes (driver_id, routine_id, path, distance_m, duration_s, source)
  values (p_driver, v_routine, p_path, p_distance_m, p_duration_s, 'haversine')
  returning id into v_route;

  for v_wp in select value from jsonb_array_elements(coalesce(p_waypoints, '[]'::jsonb)) loop
    v_seq := v_seq + 1;
    insert into public.driver_route_waypoints (driver_route_id, driver_id, seq, point, label)
    values (
      v_route, p_driver, v_seq,
      extensions.st_setsrid(
        extensions.st_makepoint((v_wp ->> 'lng')::float8, (v_wp ->> 'lat')::float8), 4326
      )::extensions.geography,
      nullif(v_wp ->> 'label', '')
    );
  end loop;

  insert into public.groups (driver_id, vehicle_id, driver_route_id, seats_offered, days, arrival_time,
                             planned_departure, detour_minutes, status, max_detour_minutes, max_stops)
  values (p_driver, v_vehicle, v_route, p_seats, p_days, p_arrival,
          p_arrival - make_interval(secs => p_duration_s), 0, 'open', p_max_detour, p_max_stops)
  returning id into v_group;

  return v_group;
end;
$$;

comment on function public.publish_driver_ride is
  'Publica/substitui a carona do motorista numa transação. Só service_role (Edge Function ride-publish).';
revoke execute on function public.publish_driver_ride(uuid, extensions.geography, text, extensions.geography, text, jsonb,
  extensions.geography, integer, integer, text[], time, smallint, smallint, numeric, jsonb)
  from public, anon, authenticated;
grant execute on function public.publish_driver_ride(uuid, extensions.geography, text, extensions.geography, text, jsonb,
  extensions.geography, integer, integer, text[], time, smallint, smallint, numeric, jsonb)
  to service_role;

-- Pausar / retomar a carona vigente. Pausada não aparece no match (match_candidates
-- só olha 'open'); quem já está no grupo continua. Devolve o id do grupo (null = sem carona).
create or replace function public.set_driver_ride_paused(p_driver uuid, p_paused boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid;
begin
  update public.groups g
     set status = case
           when p_paused then 'paused'::public.group_status
           when (select count(*) from public.group_members m
                  where m.group_id = g.id and m.status in ('pending_payment', 'active', 'paused'))
                >= least(g.seats_offered, g.max_stops) then 'full'::public.group_status
           else 'open'::public.group_status
         end
   where g.id = (
     select id from public.groups
      where driver_id = p_driver and status in ('open', 'full', 'paused')
      order by created_at desc
      limit 1
   )
  returning g.id into v_group;
  return v_group;
end;
$$;

comment on function public.set_driver_ride_paused(uuid, boolean) is
  'Pausa/retoma a carona vigente do motorista. Só service_role (Edge Function ride-publish).';
revoke execute on function public.set_driver_ride_paused(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_driver_ride_paused(uuid, boolean) to service_role;

-- -----------------------------------------------------------------------------
-- Pré-filtro do match: respeita também o limite de paradas do motorista.
-- (Mesma assinatura de 0001: grants/revokes continuam valendo.)
-- -----------------------------------------------------------------------------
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
    and g.max_stops > coalesce(m.n, 0)
    and extensions.st_dwithin(r.path, p_origin, p_corridor_m)        -- usa driver_routes_path_gix
    and extensions.st_dwithin(r.path, p_destination, p_corridor_m)
    and extensions.st_linelocatepoint(r.path::extensions.geometry, p_origin::extensions.geometry)
      < extensions.st_linelocatepoint(r.path::extensions.geometry, p_destination::extensions.geometry)
  order by extensions.st_distance(r.path, p_origin) + extensions.st_distance(r.path, p_destination)
  limit p_limit;
$$;

-- -----------------------------------------------------------------------------
-- Detalhes para o motor: + limites do motorista (maxDetourMinutes, maxStops).
-- (Mesma assinatura de 0003: grants/revokes continuam valendo.)
-- -----------------------------------------------------------------------------
create or replace function public.match_group_details(p_groups uuid[])
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(g_json), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'groupId',          g.id,
      'seats',            g.seats_offered,
      'days',             to_jsonb(g.days),
      'arrivalTime',      to_char(g.arrival_time, 'HH24:MI'),
      'maxDetourMinutes', g.max_detour_minutes,
      'maxStops',         g.max_stops,
      'driver', jsonb_build_object(
        'id',          p.id,
        'displayName', p.display_name,
        'avatarUrl',   p.avatar_url,
        'rating',      p.rating_avg,
        'ratingCount', p.rating_count,
        'verified',    p.verification_status = 'verified'
      ),
      'vehicle', jsonb_build_object(
        'make', v.make, 'model', v.model, 'color', v.color, 'kmPerLiter', v.km_per_liter
      ),
      'origin',      jsonb_build_object('lat', extensions.st_y(dr_r.origin::extensions.geometry),
                                        'lng', extensions.st_x(dr_r.origin::extensions.geometry)),
      'destination', jsonb_build_object('lat', extensions.st_y(dr_r.destination::extensions.geometry),
                                        'lng', extensions.st_x(dr_r.destination::extensions.geometry)),
      -- GeoJSON LineString: [[lng, lat], ...]
      'routeLine',   (extensions.st_asgeojson(r.path::extensions.geometry)::jsonb) -> 'coordinates',
      'members', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'memberId',     m.id,
                 'passengerId',  m.passenger_id,
                 'pickupOrder',  m.pickup_order,
                 'dropoffOrder', m.dropoff_order,
                 'pickup',  jsonb_build_object('lat', extensions.st_y(mp.pickup_point::extensions.geometry),
                                               'lng', extensions.st_x(mp.pickup_point::extensions.geometry)),
                 'dropoff', jsonb_build_object('lat', extensions.st_y(mp.dropoff_point::extensions.geometry),
                                               'lng', extensions.st_x(mp.dropoff_point::extensions.geometry)),
                 'window', case when mr.id is null then null else jsonb_build_object(
                             'earliest', to_char(mr.arrival_earliest, 'HH24:MI'),
                             'latest',   to_char(mr.arrival_latest, 'HH24:MI')) end
               ) order by m.pickup_order)
        from public.group_members m
        join public.member_pickups mp on mp.member_id = m.id
        left join public.routines mr on mr.id = m.routine_id
        where m.group_id = g.id and m.status in ('pending_payment', 'active', 'paused')
      ), '[]'::jsonb)
    ) as g_json
    from public.groups g
    join public.profiles p        on p.id = g.driver_id
    join public.vehicles v        on v.id = g.vehicle_id
    join public.driver_routes r   on r.id = g.driver_route_id
    join public.routines dr_r     on dr_r.id = r.routine_id
    where g.id = any (p_groups)
  ) s;
$$;
