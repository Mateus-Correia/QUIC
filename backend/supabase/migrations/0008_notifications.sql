-- =============================================================================
-- 0008 — Notificações
--
-- Caixa de entrada no app (tabela `notifications`, lida em tempo real pelo
-- Realtime) e tokens de push dos aparelhos (`push_tokens`). As notificações
-- nascem só no servidor: gatilhos chamam `public.notify`, que nenhum cliente
-- pode executar. O cliente só lê as próprias e marca como lidas.
--
-- O envio do push para o aparelho (Expo Push API) fica para a Edge Function
-- `notify-push` da Fase 2: ela lê as linhas novas e os tokens do usuário.
-- =============================================================================

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in (
               'welcome',          -- conta criada
               'ride_published',   -- motorista: carona no ar
               'member_joined',    -- motorista: entrou passageiro
               'member_left',      -- motorista: saiu passageiro
               'group_paused',     -- passageiro: motorista pausou
               'group_resumed',    -- passageiro: motorista retomou
               'group_closed',     -- passageiro: motorista encerrou ou mudou a carona
               'reservation_confirmed' -- passageiro: pagamento aprovado
             )),
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null check (char_length(body) between 1 and 500),
  -- Só ids para o app abrir a tela certa (ex.: {"groupId": "..."}). Nada de dados pessoais.
  data       jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.notifications is
  'Caixa de entrada do app. Escrita só pelo servidor (public.notify); o titular lê e marca read_at.';

create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- O cliente só pode mexer em read_at (marcar como lida). Sem insert nem delete.
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Tempo real: o Realtime respeita a RLS acima (cada um recebe só as suas).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Tokens de push (Expo). Um aparelho = um token; o titular registra e remove.
-- -----------------------------------------------------------------------------
create table public.push_tokens (
  token      text primary key check (char_length(token) between 10 and 200),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  platform   text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.push_tokens is 'Tokens Expo Push dos aparelhos do titular. Lidos pelo servidor para enviar push.';
create index push_tokens_user_idx on public.push_tokens (user_id);
create trigger push_tokens_touch before update on public.push_tokens
  for each row execute function public.touch_updated_at();

alter table public.push_tokens enable row level security;

create policy push_tokens_select_own on public.push_tokens
  for select to authenticated using (user_id = (select auth.uid()));
create policy push_tokens_insert_own on public.push_tokens
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy push_tokens_update_own on public.push_tokens
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy push_tokens_delete_own on public.push_tokens
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.push_tokens from anon, authenticated;
grant select, insert, update (platform, updated_at), delete on public.push_tokens to authenticated;

-- -----------------------------------------------------------------------------
-- notify(): única porta de entrada. Só o servidor (gatilhos, service_role).
-- -----------------------------------------------------------------------------
create or replace function public.notify(
  p_user uuid, p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, title, body, data)
  values (p_user, p_kind, p_title, p_body, coalesce(p_data, '{}'::jsonb));
$$;
revoke execute on function public.notify(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.notify(uuid, text, text, text, jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- Gatilhos
-- -----------------------------------------------------------------------------

-- Boas-vindas quando a conta fica completa (nome gravado).
create or replace function public.notify_welcome()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notify(
    new.user_id, 'welcome',
    'Boas-vindas ao Click',
    'Cadastre seu trajeto de todo dia para achar quem já passa pelo seu caminho.'
  );
  return new;
end;
$$;
revoke execute on function public.notify_welcome() from public, anon, authenticated;

create trigger profile_private_welcome after insert on public.profile_private
  for each row execute function public.notify_welcome();

-- Motorista: carona publicada.
create or replace function public.notify_group_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notify(
    new.driver_id, 'ride_published',
    'Sua carona está no ar',
    'Quem faz o mesmo caminho já pode pedir para entrar. Avisamos quando alguém entrar.',
    jsonb_build_object('groupId', new.id)
  );
  return new;
end;
$$;
revoke execute on function public.notify_group_created() from public, anon, authenticated;

create trigger groups_notify_created after insert on public.groups
  for each row execute function public.notify_group_created();

-- Passageiros: motorista pausou, retomou ou encerrou a carona.
create or replace function public.notify_group_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver text;
  v_kind text;
  v_title text;
  v_body text;
  m record;
begin
  if new.status = old.status then
    return new;
  end if;
  -- open <-> full é só lotação, não interessa ao passageiro.
  if new.status = 'paused' then
    v_kind := 'group_paused';
  elsif old.status = 'paused' and new.status in ('open', 'full') then
    v_kind := 'group_resumed';
  elsif new.status = 'closed' then
    v_kind := 'group_closed';
  else
    return new;
  end if;

  select coalesce(nullif(p.display_name, ''), 'O motorista') into v_driver
    from public.profiles p where p.id = new.driver_id;

  if v_kind = 'group_paused' then
    v_title := 'Carona pausada';
    v_body := v_driver || ' pausou a carona. Os dias sem carona voltam como crédito.';
  elsif v_kind = 'group_resumed' then
    v_title := 'Carona de volta';
    v_body := v_driver || ' retomou a carona. Seu embarque continua no mesmo horário.';
  else
    v_title := 'Carona encerrada';
    v_body := v_driver || ' encerrou ou mudou a carona. Procure outro grupo; o que sobrou volta como crédito.';
  end if;

  for m in
    select passenger_id from public.group_members
     where group_id = new.id and status in ('pending_payment', 'active', 'paused')
  loop
    perform public.notify(m.passenger_id, v_kind, v_title, v_body, jsonb_build_object('groupId', new.id));
  end loop;
  return new;
end;
$$;
revoke execute on function public.notify_group_status() from public, anon, authenticated;

create trigger groups_notify_status after update of status on public.groups
  for each row execute function public.notify_group_status();

-- Motorista: passageiro entrou (vaga paga, status active) ou saiu (só o nome público).
-- Quem ainda está em pending_payment não conta: o pagamento pode não sair.
create or replace function public.notify_member_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver uuid;
  v_name text;
  v_was_in boolean := tg_op = 'UPDATE' and old.status in ('active', 'paused');
begin
  select g.driver_id into v_driver from public.groups g where g.id = new.group_id;
  select coalesce(nullif(p.display_name, ''), 'Um passageiro') into v_name
    from public.profiles p where p.id = new.passenger_id;

  if new.status = 'active' and (tg_op = 'INSERT' or old.status = 'pending_payment') then
    perform public.notify(
      v_driver, 'member_joined',
      'Novo passageiro',
      v_name || ' entrou no seu grupo. O horário de saída foi recalculado.',
      jsonb_build_object('groupId', new.group_id)
    );
  elsif v_was_in and new.status in ('left', 'removed') then
    perform public.notify(
      v_driver, 'member_left',
      'Um passageiro saiu',
      v_name || ' saiu do seu grupo. A vaga voltou a aparecer na busca.',
      jsonb_build_object('groupId', new.group_id)
    );
  end if;
  return new;
end;
$$;
revoke execute on function public.notify_member_change() from public, anon, authenticated;

create trigger group_members_notify_insert after insert on public.group_members
  for each row execute function public.notify_member_change();
create trigger group_members_notify_status after update of status on public.group_members
  for each row execute function public.notify_member_change();

-- Passageiro: reserva confirmada (pagamento aprovado).
create or replace function public.notify_subscription_active()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    perform public.notify(
      new.passenger_id, 'reservation_confirmed',
      'Reserva confirmada',
      case new.package
        when 'day' then 'Sua vaga para ' || to_char(new.period_start, 'DD/MM') || ' está garantida.'
        else 'Sua vaga está garantida de ' || to_char(new.period_start, 'DD/MM') || ' a ' || to_char(new.period_end, 'DD/MM') || '.'
      end,
      jsonb_build_object('groupId', new.group_id)
    );
  end if;
  return new;
end;
$$;
revoke execute on function public.notify_subscription_active() from public, anon, authenticated;

create trigger subscriptions_notify_active after insert or update of status on public.subscriptions
  for each row execute function public.notify_subscription_active();
