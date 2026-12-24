# Click — Contrato das APIs (app ↔ backend)

Versão 0.1 (Fase 0). Arquitetura e regras: [`arquitetura.md`](arquitetura.md). Tipos do motor: `backend/matching/types.ts`.

## Convenções

- **Base:** `https://<projeto>.supabase.co/functions/v1/<função>`.
- **Auth:** `Authorization: Bearer <access_token do Supabase Auth>` (login por SMS). Sem token → `401`.
- **JSON** em camelCase. Coordenadas `{ "lat": -27.6, "lng": -48.52 }` (WGS84). Horários `"HH:MM"` no fuso de Florianópolis (`America/Sao_Paulo`). Datas `"YYYY-MM-DD"`. Instantes ISO-8601 com fuso.
- **Dinheiro sempre em centavos** (`amountCents: 4902` = R$ 49,02). O app formata.
- **Dias da semana:** `"mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"`.
- **Idempotência:** chamadas que criam algo aceitam o cabeçalho `Idempotency-Key: <uuid>`; repetir com a mesma chave devolve a mesma resposta.
- **Erros:** status HTTP + corpo
  ```json
  { "error": { "code": "detour_too_long", "message": "Texto para log, não para o usuário." } }
  ```
  O app traduz `code` para a mensagem da tela. Códigos comuns: `unauthorized`, `forbidden`, `invalid_input` (status 400, com `fields` quando o erro é de um campo), `not_found`, `conflict`, `rate_limited`, `match_expired`, `seat_taken`, `payment_failed`, `pin_invalid`, `pin_locked`, `too_late`, `outside_service_area`.
- Leituras simples (perfil, meus grupos, minhas assinaturas) vão direto pelo `supabase-js` (PostgREST), protegidas pela RLS. As funções abaixo existem onde há regra de negócio.

---

## 0. Conta — Supabase Auth, PostgREST e Storage (sem Edge Function)

| Ação | Como | Regras no servidor |
|---|---|---|
| Entrar / criar conta | `auth.signInWithOtp({ phone })` + `auth.verifyOtp({ phone, token, type: 'sms' })` | Só celular. Login e cadastro por e-mail desligados. |
| Nome completo | `profile_private` (insert/update `full_name`) | Nome e sobrenome, só letras; termos como "Click", "Suporte" e "Admin" são recusados. O banco deriva `profiles.display_name` ("Ana R."); o app não escreve o nome público. |
| Aceitar termos | insert em `consents` `{ document: 'terms' \| 'privacy', version: 'AAAA-MM-DD' }` | `user_id` e `accepted_at` vêm do servidor. Não há update nem delete. |
| Incluir / trocar e-mail | `auth.updateUser({ email })` → código de 6 dígitos no e-mail → `auth.verifyOtp({ email, token, type: 'email_change' })` | O e-mail só vale depois do código. Serve para avisos e recibos; não entra no login. |
| Foto | upload em `avatars/<userId>/<nome aleatório>.jpg` (Storage), depois update `profiles.avatar_path` | Até 2 MB, JPEG/PNG/WebP, só na própria pasta. `avatar_path` precisa começar pelo id do dono. A URL é `<SUPABASE_URL>/storage/v1/object/public/avatars/<avatar_path>`. |
| Contato de confiança | `profile_private` (`emergency_name`, `emergency_phone`) | Celular em E.164: `+55DDNNNNNNNNN`. |

---

## 1. Rotina — `POST /routine-upsert`

Cria ou substitui a rotina ativa do usuário para o papel informado.

**Request**
```json
{
  "role": "passenger",
  "origin":      { "lat": -27.6115, "lng": -48.5375, "label": "Rua Exemplo, 100 — Saco dos Limões" },
  "destination": { "lat": -27.5985, "lng": -48.5505, "label": "Centro — Praça XV" },
  "days": ["mon", "tue", "wed", "thu", "fri"],
  "arrivalWindow": { "earliest": "07:45", "latest": "08:10" }
}
```
Validação: janela ≤ 2 h, `earliest ≤ latest`, ≥ 1 dia, origem e destino dentro da área atendida (fase 1: Grande Florianópolis), distância ≥ 1 km.

**Response `200`**
```json
{
  "routine": {
    "id": "8d1c…",
    "role": "passenger",
    "origin": { "lat": -27.6115, "lng": -48.5375, "label": "Rua Exemplo, 100 — Saco dos Limões" },
    "destination": { "lat": -27.5985, "lng": -48.5505, "label": "Centro — Praça XV" },
    "days": ["mon", "tue", "wed", "thu", "fri"],
    "arrivalWindow": { "earliest": "07:45", "latest": "08:10" },
    "active": true,
    "updatedAt": "2026-12-10T21:14:03-03:00"
  },
  "driverRouteStatus": null
}
```
Para `role: "driver"`, `driverRouteStatus` vem `"computing"` e a rota base fica pronta em segundos (fila `driver-route-compute`).

Erros: `400 invalid_input`, `422 outside_service_area`.

---

## 2. Buscar matches — `POST /match-search`

**Request**
```json
{ "routineId": "8d1c…", "limit": 10 }
```

**Response `200`**
```json
{
  "searchedAt": "2026-12-10T21:15:00-03:00",
  "matches": [
    {
      "matchToken": "eyJhbGciOi…",
      "expiresAt": "2026-12-10T21:30:00-03:00",
      "groupId": "4b7e…",
      "driver": {
        "id": "a1f0…",
        "displayName": "Ana R.",
        "avatarPath": "a1f0…/k3J9xQ2m.jpg",
        "rating": 4.9,
        "ratingCount": 132,
        "verified": true
      },
      "vehicle": { "make": "Fiat", "model": "Argo", "color": "Prata" },
      "pickup": {
        "location": { "lat": -27.6115, "lng": -48.5375 },
        "mode": "door",
        "walkMeters": 0,
        "time": "07:51"
      },
      "dropoff": {
        "location": { "lat": -27.5985, "lng": -48.5505 },
        "mode": "door",
        "walkMeters": 0,
        "time": "07:57"
      },
      "detourMinutes": 3.9,
      "walkMeters": 0,
      "commonDays": ["mon", "tue", "wed", "thu", "fri"],
      "occupants": 2,
      "seatsLeft": 2,
      "sharedKm": 2.5,
      "price": {
        "shareCents": 1843,
        "sharePerRideCents": 84,
        "platformFeeCents": 276,
        "totalCents": 2119,
        "costPerKm": 0.67,
        "costPerKmCapped": false,
        "sharedKm": 2.5,
        "ridesPerMonth": 22,
        "passengers": 1,
        "occupants": 2,
        "memo": "Rateio: R$ 0,6700/km × 2,5 km × 22 dias ÷ 2 ocupantes (1 passageiro + motorista) = R$ 18,43. Taxa da plataforma Click (15%, à parte): R$ 2,76. Total: R$ 21,19."
      },
      "packages": [
        { "kind": "day",        "rides": 1,  "shareCents": 84,   "platformFeeCents": 17,  "totalCents": 101,  "perRideCents": 101, "feeRate": 0.2 },
        { "kind": "week",       "rides": 5,  "shareCents": 419,  "platformFeeCents": 75,  "totalCents": 494,  "perRideCents": 99,  "feeRate": 0.18 },
        { "kind": "two_weeks",  "rides": 10, "shareCents": 838,  "platformFeeCents": 134, "totalCents": 972,  "perRideCents": 97,  "feeRate": 0.16 },
        { "kind": "four_weeks", "rides": 20, "shareCents": 1675, "platformFeeCents": 251, "totalCents": 1926, "perRideCents": 96,  "feeRate": 0.15 },
        { "kind": "month",      "rides": 22, "shareCents": 1843, "platformFeeCents": 276, "totalCents": 2119, "perRideCents": 96,  "feeRate": 0.15 }
      ]
    }
  ],
  "empty": null
}
```
- **Campos extras (implementação atual, `backend/supabase/functions/match-search`):** `seatsTotal`, `addedMinutes`, `driverDeparture`, `driverArrival` e `timeline` (`[{ time, kind: "start"|"pickup"|"dropoff"|"end", me }]`: horários de todas as paradas, sem dizer onde ficam as dos outros). Ainda **não** devolve `matchToken`/`expiresAt` (entra com `subscription-create`) nem aplica o limite de 20 buscas/hora.
- `pickup.mode`: `"door"` (o carro passa na sua porta) ou `"route_point"` (ponto na rota do motorista, a até 400 m a pé). Para `route_point`, o app desenha o trajeto a pé.
- A lista já vem ordenada (desvio → caminhada → horário → avaliação). `match-card-0` é o primeiro.
- **Preço = rateio** (`docs/seguranca/regulatorio.md`): `shareCents` é a **cota de rateio** (custo/km × km compartilhados × dias ÷ (passageiros + 1)), repassada ao motorista viagem a viagem; `platformFeeCents` é a **taxa da plataforma** (15%, cobrada à parte). O app mostra as duas linhas separadas e o `memo` em "Como calculamos". Não usar "tarifa", "corrida" nem "ganhos" na interface.
- **Pacotes** (`packages`): o passageiro escolhe por quanto tempo reserva — só um dia, 1, 2 ou 4 semanas, ou o mês (`kind`: `day`, `week`, `two_weeks`, `four_weeks`, `month`). A **cota por viagem é a mesma em todos** (o motorista recebe igual, sem lucro); só a taxa da plataforma muda: 20% no dia avulso, 18% na semana, 16% em 2 semanas e 15% em 4 semanas ou no mês (`backend/matching/pricing.ts`, `PACKAGES` — decisão de negócio, ajustável). O pacote `month` é igual a `price` centavo a centavo. Viagens = dias em comum × semanas (mês = 52/12 semanas).
- Nunca vem a casa do motorista, a rota completa dele nem dados de outros passageiros.
- Sem resultados: `matches: []` e
  ```json
  "empty": { "reason": "out_of_corridor", "waitlist": true }
  ```
  `reason` é o motivo mais frequente entre os candidatos (`no_common_days`, `car_full`, `out_of_corridor`, `detour_too_long`, `time_window`, `no_drivers`). `waitlist: true` = o usuário entra na lista de espera e é avisado quando surgir um grupo.

Limite: 20 buscas/hora por usuário (`429 rate_limited`).

---

## 3. Assinar pacote — `POST /subscription-create`

**Request**
```json
{
  "matchToken": "eyJhbGciOi…",
  "package": "two_weeks",
  "paymentMethod": "pix",
  "cardToken": null,
  "autoRenew": true
}
```
`cardToken` é o token gerado pelo SDK do provedor no app (o número do cartão nunca passa pelo nosso backend). Obrigatório se `paymentMethod = "card"`.
`package` é um dos `kind` de `packages` (padrão `month`). O servidor recalcula o preço do pacote; nunca confia no valor do app. O período começa no próximo dia de carona e termina no dia da última viagem coberta; `day` não renova (`autoRenew` é forçado a `false`, regra também no banco, migração 0007).

> **Hoje (demonstração):** a reserva é simulada no app (`subscribe(groupId, package)` no `app-store`), que guarda pacote, viagens, período e total.

**Response `201`**
```json
{
  "subscription": {
    "id": "c33a…",
    "groupId": "4b7e…",
    "status": "pending",
    "periodStart": "2026-12-14",
    "periodEnd": "2027-01-12",
    "amountCents": 2462,
    "shareCents": 2141,
    "platformFeeCents": 321,
    "sharePerRideCents": 97,
    "ridesPlanned": 22,
    "autoRenew": true
  },
  "payment": {
    "method": "pix",
    "pix": {
      "copyPaste": "00020126…",
      "qrCodePng": "data:image/png;base64,iVBOR…",
      "expiresAt": "2026-12-10T21:45:00-03:00"
    }
  }
}
```
- Cartão: `payment.card.status` = `"approved" | "pending" | "declined"`.
- A assinatura vira `active` quando o provedor confirma (webhook). O app escuta a mudança por Realtime (`postgres_changes` em `subscriptions`, filtrado pela RLS) ou consulta `GET` via PostgREST.
- Split na origem: a cota (`shareCents`) nasce na subconta do motorista no PSP e só é liberada **por viagem confirmada pelo PIN**; a taxa da plataforma vai para o Click. O Click nunca custodia o dinheiro (ver `cron-settle-rides` na arquitetura).

Erros: `410 match_expired` (token vencido — refazer a busca), `409 seat_taken` (grupo mudou; a resposta traz `"rematch": true`), `402 payment_failed`.

**Cancelar renovação** — `POST /subscription-cancel` `{ "subscriptionId": "c33a…" }` → `200 { "subscription": { …, "autoRenew": false } }`. A vaga segue até `periodEnd`.

---

## 4. Viagem do dia — `GET /trip-today?date=2026-12-14`

`date` opcional (padrão: hoje). Resposta muda conforme o papel.

**Response `200` — passageiro**
```json
{
  "trip": {
    "id": "t-9f21…",
    "date": "2026-12-14",
    "status": "scheduled",
    "role": "passenger",
    "pin": "4827",
    "pickup":  { "location": { "lat": -27.6115, "lng": -48.5375 }, "mode": "door", "walkMeters": 0, "time": "07:51" },
    "dropoff": { "location": { "lat": -27.5985, "lng": -48.5505 }, "time": "07:57" },
    "driver":  { "id": "a1f0…", "displayName": "Ana R.", "avatarPath": "…/….jpg", "rating": 4.9 },
    "vehicle": { "make": "Fiat", "model": "Argo", "color": "Prata", "plate": "QJK1D23" },
    "myStatus": "expected",
    "channel": "trip:t-9f21…",
    "shareUrl": "https://click.app/v/AbC123"
  },
  "nextTrip": null
}
```
`myStatus`: `"expected" | "absent" | "boarded" | "dropped_off" | "no_show"`.

**Response `200` — motorista**
```json
{
  "trip": {
    "id": "t-9f21…",
    "date": "2026-12-14",
    "status": "scheduled",
    "role": "driver",
    "plannedDeparture": "07:44",
    "plannedArrival": "08:00",
    "stops": [
      {
        "order": 0,
        "kind": "pickup",
        "passenger": { "id": "p-77…", "displayName": "Marcos T.", "avatarPath": "…/….jpg", "rating": 4.8 },
        "time": "07:51",
        "location": { "lat": -27.6115, "lng": -48.5375 },
        "label": "Rua Exemplo, 100",
        "status": "expected"
      },
      { "order": 1, "kind": "dropoff", "passenger": { "id": "p-77…", "displayName": "Marcos T." }, "time": "07:57", "location": { "lat": -27.5985, "lng": -48.5505 }, "status": "expected" }
    ],
    "channel": "trip:t-9f21…"
  }
}
```
O motorista só recebe `location`/`label` exatos de passageiros com assinatura ativa (mesma regra da RLS de `member_pickups`); caso contrário vem `"approxLocation"` (~150 m) e `label: null`.

Sem viagem hoje: `{ "trip": null, "nextTrip": { "date": "2026-12-15", "pickupTime": "07:51" } }`.

**Iniciar / encerrar (motorista):** `POST /trip-start` `{ "tripId": "…" }` e `POST /trip-complete` `{ "tripId": "…" }` → `200 { "trip": { "id": "…", "status": "in_progress" | "completed" } }`.

---

## 5. Check-in com PIN — `POST /trip-checkin` (motorista)

O passageiro mostra/fala o PIN de 4 dígitos; o motorista digita no app dele.

**Request**
```json
{
  "tripId": "t-9f21…",
  "passengerId": "p-77…",
  "pin": "4827",
  "location": { "lat": -27.6114, "lng": -48.5376 }
}
```

**Response `200`**
```json
{ "ok": true, "boardedAt": "2026-12-14T07:52:10-03:00", "passengerStatus": "boarded" }
```

Erros:
- `422 pin_invalid` → `{ "error": { "code": "pin_invalid" }, "triesLeft": 2 }`
- `423 pin_locked` após 3 erros: passageiro recebe alerta "alguém tentou embarcar com o seu nome?"; check-in só pelo suporte.
- `409 conflict` se o passageiro avisou ausência ou já embarcou.
- `400 invalid_input` se a posição do motorista estiver a mais de 500 m do ponto de embarque (antifraude; o app pode reenviar com `"overrideReason"`).

O desembarque é registrado no `trip-complete` (ou `POST /trip-dropoff { tripId, passengerId }` se o passageiro descer antes).

---

## 6. Avisar ausência — `POST /trip-absence` (passageiro)

**Request**
```json
{ "date": "2026-12-15", "reason": "home_office" }
```
`reason` opcional: `"home_office" | "sick" | "other"`. Pode avisar dias futuros (até o fim do período).

**Response `200`**
```json
{
  "ok": true,
  "tripId": "t-a01b…",
  "notice": "on_time",
  "driverNotified": true,
  "creditCents": 97,
  "newPickupTimesChanged": false
}
```
- `notice`: `"on_time"` (até 30 min antes do embarque) ou `"late"` (menos de 30 min — conta no histórico de pontualidade).
- Depois do horário de embarque: `409 too_late` (vira `no_show` se não embarcar).
- O motorista recebe push e a rota do dia é recalculada sem a parada.
- Aviso no prazo (`on_time`): a cota daquele dia volta como crédito ao passageiro (abatida na renovação). Aviso tardio ou falta sem aviso: a cota é devida ao motorista (o custo do trajeto existiu). Se o **motorista** cancela o dia, a cota do dia é estornada/creditada ao passageiro. A taxa da plataforma não é proporcional aos dias.

---

## 7. Avaliar — insert direto em `ratings` (PostgREST)

```ts
await supabase.from('ratings').insert({
  trip_id: 't-9f21…',
  rater_id: session.user.id,
  ratee_id: 'a1f0…',
  score: 5,
  tags: ['pontual', 'direcao_segura'],
  comment: 'Muito educada.',
});
```
A RLS só aceita se: quem avalia é o usuário logado, a viagem está `completed` há ≤ 7 dias, os dois estavam no grupo. Uma avaliação por (viagem, avaliador, avaliado) — repetir dá `409`. O avaliado nunca vê avaliações individuais, só a média (`profiles.rating_avg`).

Tags sugeridas: `pontual`, `direcao_segura`, `carro_limpo`, `simpatia`, `atrasou`, `direcao_perigosa`, `nao_apareceu`.

**Denunciar** — mesmo padrão em `reports`:
```ts
await supabase.from('reports').insert({
  reporter_id: session.user.id, reported_id: 'a1f0…', trip_id: 't-9f21…',
  category: 'unsafe_driving', description: 'Usou o celular dirigindo na Beira-Mar.',
});
```

---

## 8. Localização ao vivo — Realtime Broadcast

Canal **privado** `trip:<tripId>` (o nome vem em `trip.channel`). A autorização é feita pela RLS em `realtime.messages`: só o motorista do grupo **envia**; motorista e membros do grupo **recebem**. Nada disso fica gravado.

**Motorista (envia a cada 5 s com a viagem `in_progress`; 15 s se parado):**
```ts
const channel = supabase.channel(trip.channel, { config: { private: true } });
await channel.subscribe();

channel.send({
  type: 'broadcast',
  event: 'location',
  payload: {
    lat: -27.6201, lng: -48.5302,
    heading: 312,          // graus
    speedKmh: 38,
    accuracyM: 8,
    at: '2026-12-14T07:47:05-03:00',
    nextStopOrder: 0,
    etaNextStopMin: 4
  },
});
```

**Passageiro (recebe):**
```ts
supabase
  .channel(trip.channel, { config: { private: true } })
  .on('broadcast', { event: 'location' }, ({ payload }) => moveCarMarker(payload))
  .on('broadcast', { event: 'status' }, ({ payload }) => updateTripStatus(payload))
  .subscribe();
```

**Evento `status`** (enviado pelas Edge Functions, via service_role):
```json
{ "type": "check_in", "passengerId": "p-77…", "at": "2026-12-14T07:52:10-03:00" }
```
`type`: `driver_started`, `approaching`, `check_in`, `absence_notice`, `dropoff`, `driver_canceled`, `completed`.

**Persistência mínima:** além do Broadcast, o app do motorista chama `POST /trip-location-ping { tripId, lat, lng, at }` a cada 60 s — o servidor usa para "seu Click passa em 10 min" e para o link de viagem compartilhada. Esses pontos são apagados em 90 dias (LGPD).

---

## 9. Emergência — `POST /sos`

```json
{ "tripId": "t-9f21…", "location": { "lat": -27.62, "lng": -48.53 } }
```
`200 { "ok": true, "shareUrl": "https://click.app/v/AbC123", "contactsNotified": 1 }` — grava `trip_events.sos`, avisa o contato de emergência e a central. O botão de ligar para o 190 é nativo no app (não depende do backend).

---

## 10. Notificações — PostgREST + Realtime (sem Edge Function)

As notificações nascem **só no servidor**: gatilhos do banco chamam `public.notify` (migração 0008), que nenhum cliente executa. O app:

- **Lê** as suas: `GET /rest/v1/notifications?select=id,kind,title,body,data,read_at,created_at&order=created_at.desc&limit=50` (a RLS filtra por `user_id = auth.uid()`).
- **Marca como lidas**: `PATCH /rest/v1/notifications?read_at=is.null` com `{ "read_at": "<agora>" }`. Só a coluna `read_at` pode ser alterada; não há insert nem delete pelo cliente.
- **Recebe em tempo real**: canal `postgres_changes` (`INSERT` em `public.notifications`, filtro `user_id=eq.<id>`).
- **Registra o aparelho para push**: `POST /rest/v1/push_tokens` `{ token, user_id, platform }` com `on_conflict=token` e "ignorar duplicados". O dono de um token não muda pelo app.

| `kind` | Para quem | Quando |
|---|---|---|
| `welcome` | titular | nome gravado pela primeira vez (`profile_private`) |
| `ride_published` | motorista | carona criada (`groups` insert) |
| `member_joined` / `member_left` | motorista | passageiro entrou / saiu ou foi removido |
| `group_paused` / `group_resumed` / `group_closed` | passageiros do grupo | motorista pausou, retomou ou encerrou |
| `reservation_confirmed` | passageiro | reserva ficou `active` (pagamento aprovado) |

`data` leva só ids (ex.: `{ "groupId": "…" }`), nunca dados pessoais. O texto usa o nome público.

**No aparelho** (`app/src/lib/notifications.ts`, `expo-notifications`): lembrete local 10 min antes do embarque nos dias da carona (agendado ao reservar, apagado ao cancelar ou sair); tocar na notificação abre a tela certa. **Push remoto** (Expo Push API) fica para a Edge Function `notify-push` da Fase 2, que lê as linhas novas e os tokens; precisa de build de desenvolvimento e do `projectId` do EAS.

---

## Resumo

| Ação | Método | Caminho |
|---|---|---|
| Salvar rotina | POST | `/routine-upsert` |
| Buscar matches | POST | `/match-search` |
| Assinar pacote | POST | `/subscription-create` |
| Cancelar renovação | POST | `/subscription-cancel` |
| Viagem do dia | GET | `/trip-today` |
| Iniciar / encerrar viagem | POST | `/trip-start`, `/trip-complete` |
| Check-in com PIN | POST | `/trip-checkin` |
| Avisar ausência | POST | `/trip-absence` |
| Avaliar / denunciar | insert | `ratings`, `reports` (PostgREST) |
| Localização ao vivo | Realtime | canal privado `trip:<tripId>` |
| Ping de posição | POST | `/trip-location-ping` |
| Emergência | POST | `/sos` |
