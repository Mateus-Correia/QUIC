-- =============================================================================
-- 0007 — Pacotes de reserva
--
-- O passageiro escolhe por quanto tempo reserva a vaga: só um dia, 1, 2 ou 4
-- semanas, ou o mês. A cota de rateio por viagem é a mesma em todos (o motorista
-- recebe igual); só a taxa da plataforma muda, menor nos pacotes longos
-- (backend/matching/pricing.ts, PACKAGES).
-- =============================================================================

alter table public.subscriptions
  add column package text not null default 'month'
    check (package in ('day', 'week', 'two_weeks', 'four_weeks', 'month'));

comment on column public.subscriptions.package is
  'Pacote escolhido: day | week | two_weeks | four_weeks | month. rides_planned guarda as viagens do pacote.';

-- O pacote de um dia começa e termina no mesmo dia.
alter table public.subscriptions drop constraint subscriptions_check;
alter table public.subscriptions
  add constraint subscriptions_period_check check (period_end >= period_start);

-- Pacote de um dia não renova sozinho: é avulso por definição.
alter table public.subscriptions
  add constraint subscriptions_day_no_renew check (package <> 'day' or not auto_renew);

-- Um dia = uma viagem.
alter table public.subscriptions
  add constraint subscriptions_day_one_ride check (package <> 'day' or rides_planned = 1);
