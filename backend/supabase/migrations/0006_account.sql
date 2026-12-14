-- =============================================================================
-- 0006 — Conta do usuário: nome, aceite dos termos, foto e contato de confiança.
--
--  * consents: prova do aceite dos Termos de Uso e da Política de Privacidade
--    (LGPD, art. 8º §2º: o controlador prova o consentimento). Só inclui.
--  * Nome: o usuário informa o nome completo (profile_private, só ele vê). O nome
--    público em profiles.display_name ("Ana R.") é derivado pelo banco e não pode
--    ser escrito pelo app — fecha a parte que faltava da VULN-11 (nomes como
--    "Suporte Click").
--  * Foto: profiles.avatar_url vira avatar_path ("<id do usuário>/<arquivo>.jpg"),
--    sempre dentro da pasta do próprio usuário no bucket "avatars". O app monta a
--    URL com o endereço do próprio Supabase: não há como apontar para um servidor
--    de terceiros (pixel de rastreio) nem para a foto de outra pessoa.
--  * Contato de confiança: celular em E.164 (+55…) e tamanho do nome.
--
-- O e-mail não tem tabela: fica no Supabase Auth (auth.users.email), incluído e
-- confirmado por código de 6 dígitos (updateUser + verifyOtp 'email_change').
-- O login continua só por SMS (auth.email.enabled = false).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Aceite dos documentos legais
-- -----------------------------------------------------------------------------
create table public.consents (
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  document    text not null check (document in ('terms', 'privacy')),
  version     text not null check (version ~ '^\d{4}-\d{2}-\d{2}$'),
  accepted_at timestamptz not null default now(),
  primary key (user_id, document, version)
);
comment on table public.consents is
  'Aceite dos Termos de Uso e da Política de Privacidade, por versão. Só o titular inclui e lê; ninguém altera.';

alter table public.consents enable row level security;
revoke all on public.consents from anon, authenticated;
grant select on public.consents to authenticated;
-- user_id vem de auth.uid() e accepted_at de now(): o app não escolhe nenhum dos dois.
grant insert (document, version) on public.consents to authenticated;

create policy consents_select on public.consents for select to authenticated
  using (user_id = (select auth.uid()));
create policy consents_insert on public.consents for insert to authenticated
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- 2. Nome completo → nome público
-- -----------------------------------------------------------------------------
-- Mesma regra do match-search (functions/match-search/core.ts, publicName):
-- primeiro nome + inicial do último sobrenome.
create or replace function public.public_name(full_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when n = 0 then 'Usuário'
    when n = 1 then p[1]
    else p[1] || ' ' || upper(left(rtrim(p[n], '.'), 1)) || '.'
  end
  from (
    select p, coalesce(array_length(p, 1), 0) as n
    from (select regexp_split_to_array(btrim(full_name), '\s+') as p) a
  ) b
$$;
-- Só o gatilho usa; fora da API (anon e authenticated não veem nem chamam).
revoke execute on function public.public_name(text) from public, anon, authenticated;

alter table public.profile_private
  add constraint profile_private_full_name_format check (
    char_length(btrim(full_name)) between 3 and 80
    -- nome e sobrenome, só letras (com acento), espaço, hífen, apóstrofo e ponto
    and btrim(full_name) ~ '^[[:alpha:]''.-]+(\s+[[:alpha:]''.-]+)+$'
    and char_length(split_part(btrim(full_name), ' ', 1)) <= 30
    -- ninguém se passa pela equipe
    and full_name !~* '(click|suporte|support|admin|moderador|moderacao|moderação|equipe|oficial)'
  ),
  add constraint profile_private_emergency_name check (
    emergency_name is null or char_length(btrim(emergency_name)) between 2 and 60
  ),
  add constraint profile_private_emergency_phone check (
    emergency_phone is null or emergency_phone ~ '^\+55[1-9][0-9]{9,10}$'
  );

create or replace function public.sync_display_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
     set display_name = public.public_name(new.full_name)
   where id = new.user_id;
  return new;
end;
$$;
revoke execute on function public.sync_display_name() from public, anon, authenticated;

create trigger profile_private_sync_name
  after insert or update of full_name on public.profile_private
  for each row execute function public.sync_display_name();

-- O nome público só muda pelo nome completo.
revoke update on public.profiles from authenticated;

-- -----------------------------------------------------------------------------
-- 3. Foto de perfil
-- -----------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_avatar_url_storage;
alter table public.profiles rename column avatar_url to avatar_path;
update public.profiles set avatar_path = null; -- URLs antigas (formato anterior) não valem mais
alter table public.profiles
  add constraint profiles_avatar_path_own check (
    avatar_path is null
    or avatar_path ~ ('^' || id::text || '/[A-Za-z0-9_-]{8,64}\.(jpg|png|webp)$')
  );
comment on column public.profiles.avatar_path is
  'Arquivo no bucket "avatars", sempre na pasta do próprio usuário. O app monta a URL pública.';

grant update (avatar_path, role) on public.profiles to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Bucket público = quem tem o endereço vê a foto (é assim que o grupo e a busca
-- mostram o rosto do motorista). Listar a pasta dos outros não é permitido:
-- o nome do arquivo é aleatório e só aparece para quem pode ler o perfil.
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]{8,64}\.(jpg|png|webp)$'
  );
create policy avatars_select_own on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Detalhes para o motor: mesma função de 0004, agora com avatarPath.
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
        'avatarPath',  p.avatar_path,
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
