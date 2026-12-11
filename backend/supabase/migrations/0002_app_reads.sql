-- =============================================================================
-- Click — leituras do app (Fase 1)
-- =============================================================================
-- O PostgREST devolve geography como EWKB em hexadecimal, que o app não lê.
-- Esta view entrega a rotina do próprio usuário com lat/lng em colunas.
-- security_invoker = on: a view roda com as permissões de quem consulta, então a
-- RLS de `routines` (só o dono) continua valendo.
create view public.my_routines
with (security_invoker = on) as
select r.id,
       r.role,
       r.origin_label,
       r.destination_label,
       extensions.st_y(r.origin::extensions.geometry)      as origin_lat,
       extensions.st_x(r.origin::extensions.geometry)      as origin_lng,
       extensions.st_y(r.destination::extensions.geometry) as destination_lat,
       extensions.st_x(r.destination::extensions.geometry) as destination_lng,
       r.days,
       r.arrival_earliest,
       r.arrival_latest,
       r.updated_at
from public.routines r
where r.active
  and r.user_id = (select auth.uid());

comment on view public.my_routines is 'Rotinas ativas do usuário logado, com coordenadas legíveis.';

revoke all on public.my_routines from anon;
grant select on public.my_routines to authenticated;
