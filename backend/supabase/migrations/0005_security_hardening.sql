-- =============================================================================
-- 0005 — Endurecimento de permissões (achados de backend/security-tests)
-- =============================================================================
-- Cada bloco fecha um VULN-n do relatório de segurança. Princípio: o cliente
-- (role authenticated) só lê e grava as colunas de que o app precisa; o resto
-- passa pelas Edge Functions (service_role).

-- -----------------------------------------------------------------------------
-- VULN-4: colega de grupo lia pickup_area (casa aproximada) e walk_meters dos
-- outros passageiros. Sem grant de coluna, essas duas ficam só para o servidor.
-- -----------------------------------------------------------------------------
revoke select on public.group_members from authenticated;
grant select (id, group_id, passenger_id, routine_id, status, pickup_order, dropoff_order,
              pickup_time, dropoff_time, joined_at, left_at, updated_at)
  on public.group_members to authenticated;

-- -----------------------------------------------------------------------------
-- VULN-5: membros liam a localização exata dos check-ins dos outros (trip_events.location).
-- -----------------------------------------------------------------------------
revoke select on public.trip_events from authenticated;
grant select (id, trip_id, member_id, actor_id, type, payload, created_at)
  on public.trip_events to authenticated;
comment on column public.trip_events.payload is
  'Dados do evento. Nunca coordenadas: o payload é legível por todo o grupo.';

-- -----------------------------------------------------------------------------
-- VULN-8: qualquer conta inseria um veículo com qualquer placa direto pelo
-- PostgREST (bloqueando o dono real com plate_taken) e trocava placa/cor de um
-- carro já em uso por um grupo. Veículo agora só se grava pelo ride-publish.
-- -----------------------------------------------------------------------------
drop policy if exists vehicles_owner_all on public.vehicles;
create policy vehicles_owner_select on public.vehicles for select to authenticated
  using (owner_id = (select auth.uid()));
revoke insert, update, delete on public.vehicles from authenticated;

-- -----------------------------------------------------------------------------
-- VULN-9: denúncia criada já "resolvida", com a resolução escrita pelo autor.
-- -----------------------------------------------------------------------------
revoke insert, update, delete on public.reports from authenticated;
grant insert (reporter_id, reported_id, group_id, trip_id, category, description)
  on public.reports to authenticated;

-- -----------------------------------------------------------------------------
-- VULN-10: o cliente escrevia o próprio document_hash (hash de CPF anti-duplicidade).
-- Só a verificação de identidade (service_role) grava essa coluna.
-- -----------------------------------------------------------------------------
revoke insert, update on public.profile_private from authenticated;
grant insert (user_id, full_name, birth_date, emergency_name, emergency_phone)
  on public.profile_private to authenticated;
grant update (full_name, birth_date, emergency_name, emergency_phone)
  on public.profile_private to authenticated;

-- -----------------------------------------------------------------------------
-- VULN-11 (parte): avatar só do bucket público "avatars" do próprio Storage,
-- por https. Bloqueia javascript:, data: e pixels de rastreio de terceiros.
-- (O nome público "primeiro nome + inicial" é montado no match-search.)
-- -----------------------------------------------------------------------------
update public.profiles set avatar_url = null
 where avatar_url is not null
   and avatar_url !~ '^https://[a-z0-9.-]+(:[0-9]+)?/storage/v1/object/public/avatars/';
alter table public.profiles
  add constraint profiles_avatar_url_storage
  check (avatar_url is null or avatar_url ~ '^https://[a-z0-9.-]+(:[0-9]+)?/storage/v1/object/public/avatars/');
