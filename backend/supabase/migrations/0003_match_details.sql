-- =============================================================================
-- Click — dados para o motor de matching (Edge Function match-search)
-- =============================================================================
-- Depois do pré-filtro (match_candidates), a Edge Function precisa de tudo o que o
-- motor usa para simular a inserção: rota base do motorista, paradas atuais do grupo
-- (com o endereço exato de cada passageiro) e as janelas de chegada assinadas.
-- Isso expõe dados de terceiros: só service_role executa. O que vai para o app é
-- filtrado na Edge Function (nunca a casa do motorista nem dados de outros passageiros).
create or replace function public.match_group_details(p_groups uuid[])
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(g_json), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'groupId',      g.id,
      'seats',        g.seats_offered,
      'days',         to_jsonb(g.days),
      'arrivalTime',  to_char(g.arrival_time, 'HH24:MI'),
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

comment on function public.match_group_details(uuid[]) is
  'Dados completos dos grupos candidatos para o motor de matching. Só service_role.';
revoke execute on function public.match_group_details(uuid[]) from public, anon, authenticated;
grant execute on function public.match_group_details(uuid[]) to service_role;
grant execute on function public.match_candidates(extensions.geography, extensions.geography, text[], integer, integer)
  to service_role;
