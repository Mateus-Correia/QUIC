-- =============================================================================
-- Click — dados de demonstração para o banco LOCAL (supabase db reset).
-- Nunca rodar em produção. Quatro motoristas em Florianópolis com rota e grupo
-- aberto, espelhando app/src/data/mock.ts. Login dos motoristas pelos números de
-- teste do config.jsonc (código 123456).
-- =============================================================================

-- Motoristas (auth.users → trigger handle_new_user cria o profile)
insert into auth.users (
  instance_id, id, aud, role, phone, phone_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select '00000000-0000-0000-0000-000000000000', d.id, 'authenticated', 'authenticated', d.phone, now(),
       '{"provider":"phone","providers":["phone"]}'::jsonb,
       jsonb_build_object('display_name', d.name), now(), now(), '', '', '', ''
from (values
  ('11111111-0000-4000-8000-000000000001'::uuid, '5548990000001', 'Marina S.'),
  ('11111111-0000-4000-8000-000000000002'::uuid, '5548990000002', 'Rafael M.'),
  ('11111111-0000-4000-8000-000000000003'::uuid, '5548990000003', 'Juliana P.'),
  ('11111111-0000-4000-8000-000000000004'::uuid, '5548990000004', 'Diego A.')
) as d(id, phone, name);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'phone',
       jsonb_build_object('sub', u.id::text, 'phone', u.phone, 'phone_verified', true), now(), now(), now()
from auth.users u
where u.id::text like '11111111-0000-4000-8000-%';

update public.profiles p
   set role = 'driver',
       verification_status = v.status::public.verification_status,
       rating_avg = v.rating,
       rating_count = v.n
  from (values
    ('11111111-0000-4000-8000-000000000001'::uuid, 'verified', 4.9, 212),
    ('11111111-0000-4000-8000-000000000002'::uuid, 'verified', 4.8, 140),
    ('11111111-0000-4000-8000-000000000003'::uuid, 'verified', 5.0, 87),
    ('11111111-0000-4000-8000-000000000004'::uuid, 'pending',  4.7, 63)
  ) as v(id, status, rating, n)
 where p.id = v.id;

-- Veículos
insert into public.vehicles (id, owner_id, make, model, color, plate, year, passenger_seats, km_per_liter) values
  ('22222222-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Chevrolet', 'Onix',  'Prata',   'QJT4E21', 2021, 4, 12.5),
  ('22222222-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002', 'Hyundai',   'HB20',  'Branco',  'RLK2B07', 2022, 4, 12.0),
  ('22222222-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000003', 'Renault',   'Kwid',  'Laranja', 'SCA9F33', 2023, 3, 14.0),
  ('22222222-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000004', 'Volkswagen','Gol',   'Cinza',   'QIA1C58', 2018, 4, 11.0);

-- Rotinas dos motoristas (casa → trabalho)
insert into public.routines (id, user_id, role, origin, destination, origin_label, destination_label, days, arrival_earliest, arrival_latest) values
  ('33333333-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'driver',
   'SRID=4326;POINT(-48.5262 -27.6020)', 'SRID=4326;POINT(-48.4875 -27.4372)', 'Carvoeira', 'Sapiens Parque',
   array['mon','tue','wed','thu','fri'], '07:50', '08:05'),
  ('33333333-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002', 'driver',
   'SRID=4326;POINT(-48.6095 -27.5985)', 'SRID=4326;POINT(-48.5480 -27.5960)', 'Campinas, São José', 'Centro',
   array['mon','tue','wed','thu','fri'], '07:45', '08:00'),
  ('33333333-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000003', 'driver',
   'SRID=4326;POINT(-48.5030 -27.6800)', 'SRID=4326;POINT(-48.5160 -27.5930)', 'Campeche', 'Trindade',
   array['mon','wed','fri'], '07:40', '07:55'),
  ('33333333-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000004', 'driver',
   'SRID=4326;POINT(-48.5720 -27.6070)', 'SRID=4326;POINT(-48.5150 -27.6030)', 'Coqueiros', 'Pantanal',
   array['mon','tue','wed','thu','fri'], '07:40', '07:55');

-- Rotas base (polilinhas simplificadas; na Fase 1 vêm do OSRM)
insert into public.driver_routes (id, driver_id, routine_id, path, distance_m, duration_s, source) values
  ('44444444-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001',
   'SRID=4326;LINESTRING(-48.5262 -27.6020, -48.5185 -27.5890, -48.5060 -27.5850, -48.4950 -27.5400, -48.4890 -27.4380, -48.4875 -27.4372)',
   21500, 1800, 'haversine'),
  ('44444444-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000002',
   'SRID=4326;LINESTRING(-48.6095 -27.5985, -48.6160 -27.5900, -48.5800 -27.5900, -48.5600 -27.5930, -48.5495 -27.5969, -48.5480 -27.5960)',
   11500, 2400, 'haversine'),
  ('44444444-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000003', '33333333-0000-4000-8000-000000000003',
   'SRID=4326;LINESTRING(-48.5030 -27.6800, -48.5040 -27.6650, -48.5200 -27.6300, -48.5230 -27.6000, -48.5190 -27.6000, -48.5160 -27.5930)',
   19000, 2700, 'haversine'),
  ('44444444-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000004', '33333333-0000-4000-8000-000000000004',
   'SRID=4326;LINESTRING(-48.5720 -27.6070, -48.5650 -27.6000, -48.5500 -27.5950, -48.5300 -27.5950, -48.5185 -27.5890, -48.5150 -27.6030)',
   10200, 2340, 'haversine');

-- Grupos abertos
insert into public.groups (id, driver_id, vehicle_id, driver_route_id, seats_offered, days, arrival_time, planned_departure, detour_minutes) values
  ('55555555-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001',
   '44444444-0000-4000-8000-000000000001', 4, array['mon','tue','wed','thu','fri'], '07:58', '07:25', 0),
  ('55555555-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000002',
   '44444444-0000-4000-8000-000000000002', 4, array['mon','tue','wed','thu','fri'], '07:52', '07:12', 0),
  ('55555555-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000003',
   '44444444-0000-4000-8000-000000000003', 3, array['mon','wed','fri'], '07:45', '07:00', 0),
  ('55555555-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000004',
   '44444444-0000-4000-8000-000000000004', 4, array['mon','tue','wed','thu','fri'], '07:47', '07:08', 0);

-- -----------------------------------------------------------------------------
-- Passageiros já nos grupos (sem login: não estão no test_otp). Dão ao motor
-- paradas reais para encaixar o novo passageiro; o grupo do Diego fica lotado.
-- -----------------------------------------------------------------------------
create temp table seed_members (
  n int, grp int, name text,
  pu_lat float8, pu_lng float8, do_lat float8, do_lng float8,
  pu_order int, do_order int, pu_time time, do_time time,
  w_from time, w_to time, days text[]
);

insert into seed_members values
  -- Marina (Carvoeira → Sapiens Parque)
  (1, 1, 'Lucas', -27.5893, -48.5180, -27.4382, -48.4892, 0, 1, '07:32', '07:54', '07:45', '08:00', array['mon','tue','wed','thu','fri']),
  -- Rafael (Campinas → Centro)
  (3, 2, 'Ana',   -27.5902, -48.5795, -27.5965, -48.5490, 0, 1, '07:31', '07:48', '07:35', '07:55', array['mon','tue','wed','thu','fri']),
  -- Juliana (Campeche → Trindade, seg/qua/sex)
  (4, 3, 'Caio',  -27.6305, -48.5198, -27.6002, -48.5225, 0, 1, '07:20', '07:41', '07:30', '07:45', array['mon','wed','fri']),
  -- Diego (Coqueiros → Pantanal): lotado
  (5, 4, 'Rui',   -27.6002, -48.5652, -27.5892, -48.5187, 0, 4, '07:12', '07:40', '07:30', '07:50', array['mon','tue','wed','thu','fri']),
  (6, 4, 'Lia',   -27.5952, -48.5502, -27.5895, -48.5190, 1, 5, '07:18', '07:41', '07:30', '07:50', array['mon','tue','wed','thu','fri']),
  (7, 4, 'Tati',  -27.5952, -48.5400, -27.6028, -48.5152, 2, 6, '07:22', '07:45', '07:30', '07:50', array['mon','tue','wed','thu','fri']),
  (8, 4, 'Gui',   -27.5948, -48.5302, -27.6025, -48.5155, 3, 7, '07:26', '07:45', '07:30', '07:50', array['mon','tue','wed','thu','fri']);

insert into auth.users (
  instance_id, id, aud, role, phone, phone_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select '00000000-0000-0000-0000-000000000000',
       ('66666666-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       'authenticated', 'authenticated', '55489800000' || lpad(n::text, 2, '0'), now(),
       '{"provider":"phone","providers":["phone"]}'::jsonb,
       jsonb_build_object('display_name', name), now(), now(), '', '', '', ''
from seed_members;

insert into public.routines (id, user_id, role, origin, destination, origin_label, destination_label, days, arrival_earliest, arrival_latest)
select ('77777777-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       ('66666666-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       'passenger',
       extensions.st_setsrid(extensions.st_makepoint(pu_lng, pu_lat), 4326)::extensions.geography,
       extensions.st_setsrid(extensions.st_makepoint(do_lng, do_lat), 4326)::extensions.geography,
       null, null, days, w_from, w_to
from seed_members;

insert into public.group_members (id, group_id, passenger_id, routine_id, status, pickup_order, dropoff_order,
                                  pickup_time, dropoff_time, pickup_area, walk_meters)
select ('88888888-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       ('55555555-0000-4000-8000-' || lpad(grp::text, 12, '0'))::uuid,
       ('66666666-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       ('77777777-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       'active', pu_order, do_order, pu_time, do_time,
       -- ponto aproximado (~150 m) que o motorista vê antes da assinatura
       extensions.st_snaptogrid(extensions.st_setsrid(extensions.st_makepoint(pu_lng, pu_lat), 4326), 0.0015)::extensions.geography,
       0
from seed_members;

insert into public.member_pickups (member_id, pickup_point, dropoff_point, pickup_mode)
select ('88888888-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       extensions.st_setsrid(extensions.st_makepoint(pu_lng, pu_lat), 4326)::extensions.geography,
       extensions.st_setsrid(extensions.st_makepoint(do_lng, do_lat), 4326)::extensions.geography,
       'door'
from seed_members;

update public.groups set status = 'full' where id = '55555555-0000-4000-8000-000000000004';
drop table seed_members;
