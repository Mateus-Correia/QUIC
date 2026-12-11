# Click — Arquitetura do backend

Responsável: agente `backend`. Complementa `docs/01-equipe-e-plano.md` (seções "O coração" e "Preço").
Contrato das APIs para o app: [`api.md`](api.md).

## 1. Visão geral

```
 App Expo ──(supabase-js: Auth SMS, PostgREST com RLS, Realtime)──┐
    │                                                              │
    └──(HTTPS + JWT)──► Edge Functions (Deno, service_role) ───────┤
                           │   ├─ motor de matching (backend/matching, TS puro)
                           │   ├─ OSRM (/route, /table)  ◄── self-host, mapa OSM de SC
                           │   └─ provedor de pagamento (Asaas/Pagar.me: Pix + cartão + split)
                           ▼
                 Postgres + PostGIS (Supabase) ◄── pg_cron dispara os jobs
```

| Peça | Papel |
|---|---|
| **Postgres + PostGIS** | Fonte da verdade. Rotinas, rotas (LineString), grupos, assinaturas, viagens. RLS em todas as tabelas (`backend/supabase/migrations/0001_init.sql`). |
| **PostgREST (via supabase-js)** | Leituras do app e escritas de baixo risco que a RLS já protege: perfil, rotina, veículo, avaliação, denúncia. |
| **Edge Functions** | Tudo que tem regra de negócio, dinheiro ou dado de terceiros: match, assinatura, viagem do dia, PIN, ausência, repasse. Rodam com `service_role`. |
| **Motor de matching** (`backend/matching/`) | TypeScript puro, sem dependências, sem rede. Recebe motoristas candidatos + um `TravelTimeProvider` e devolve matches ordenados. O mesmo código roda na Edge Function (Deno), em testes (Node 22) e pode rodar no app para dados simulados (`fixtures.ts`). |
| **OSRM** | Tempos e distâncias reais pela malha viária. Container próprio (perfil `car`, extrato OSM de Santa Catarina, ~200 MB RAM). |
| **Realtime** | Canal privado `trip:<id>` com Broadcast autorizado por RLS (`realtime.messages`) para a localização ao vivo. |

### Por que o match roda em Edge Function e não no app
- Precisa enxergar grupos de outras pessoas — dado que a RLS esconde do cliente, por desenho.
- A função `match_candidates` (pré-filtro) é `SECURITY DEFINER` e só `service_role` executa.
- O resultado devolve apenas o necessário (primeiro nome, nota, carro, horário, ponto de embarque); nunca a casa do motorista nem a dos outros passageiros.

## 2. Fluxo de dados do match

```
1. App salva a rotina ─────────────────────► routines (PostgREST, RLS: só o dono)
2. App chama POST /match-search {routineId}
3. Edge Function:
   a. lê a rotina (service_role)
   b. PRÉ-FILTRO PostGIS ─ match_candidates(origem, destino, dias, 2000 m)
        • g.status = 'open', dias em comum (&&), lugar livre
        • ST_DWithin(rota, origem, 2 km) AND ST_DWithin(rota, destino, 2 km)   ← índice GIST
        • ST_LineLocatePoint(origem) < ST_LineLocatePoint(destino)  (mesmo sentido)
        → até 50 grupos
   c. monta Driver[] (rota base + paradas atuais com janelas) para os candidatos
   d. MATRIZ OSRM ─ uma chamada /table com todos os pontos envolvidos
        (origem/destino dos motoristas, paradas atuais, casa/destino do passageiro
        e os pontos da rota mais próximos dele) → OsrmMatrixProvider
   e. MOTOR ─ findMatches(request, drivers, provider)
        • pontos de embarque: porta OU ponto da rota mais próximo (caminhada ≤ 400 m)
        • inserção de menor custo do par (embarque, desembarque), embarque antes
        • reotimização exaustiva da ordem quando o grupo fica com ≤ 4 passageiros
        • regras: desvio total ≤ 8 min, extra de cada passageiro atual ≤ 5 min,
          janela de chegada de todos, carro cheio, ≥ 1 dia em comum
        • ordena: desvio → caminhada → horário → avaliação
        • cota de rateio + taxa da plataforma (pricing.ts)
   f. assina um matchToken (JWT curto, 15 min) com groupId + sequência + preço,
      para que a assinatura use exatamente o que foi mostrado
4. App mostra os cards; ao escolher → POST /subscription-create {matchToken}
```

### Regras do motor (implementadas em `backend/matching/match.ts`)

| Regra | Padrão | Opção |
|---|---|---|
| Desvio total do motorista vs. rota direta (todas as paradas, incl. tempo parado) | ≤ 8 min | `maxDriverDetourMinutes` |
| Tempo extra de cada passageiro já no grupo = max(aumento do tempo no carro, mudança do horário de embarque) | ≤ 5 min | `maxPassengerExtraMinutes` |
| Caminhada até o embarque (e do desembarque ao destino) | ≤ 400 m (linha reta × 1,2) | `maxWalkMeters`, `walkFactor` |
| Corredor do pré-filtro | 2 km | `corridorMeters` |
| Dias em comum | ≥ 1 | `minCommonDays` |
| Janela de chegada (do novo e dos atuais) | obrigatória | `Stop.window` |
| Tempo parado por embarque/desembarque | 1 min | `dwellMinutes` |
| Preferência pela porta: aceita até X min a mais de desvio para poupar caminhada | 2 min | `doorPreferenceMinutes` |
| Reotimização exaustiva | ≤ 4 passageiros (2.520 ordens) | `maxPassengersForExhaustive` |

Notas de modelo:
- **Chegada fixa:** o motorista chega no horário dele; o desvio é absorvido saindo mais cedo. Por isso um desvio inserido *depois* do desembarque de um passageiro antecipa o embarque dele — e isso conta no limite de 5 min.
- **Porta fora da via:** no modelo haversine, buscar na porta é modelado como `A → R → porta → R → B` (R = ponto da rota mais próximo), com ida e volta pelas ruas locais a 20 km/h (`offRouteAccess`). Sem isso, um ponto 300 m ao lado de um trecho reto pareceria "de graça". Com OSRM, desligar (`offRouteAccess: false`): a malha já dá o custo real.
- **Motivos de rejeição** (`explainMatches`): `no_common_days`, `car_full`, `already_in_group`, `out_of_corridor`, `detour_too_long`, `passenger_delay`, `time_window`. Viram métricas ("por que não achamos Click para você") e a tela vazia do app.

### Trocar haversine por OSRM
`TravelTimeProvider` tem só `minutes(a, b)` (e `km(a, b)` opcional). A implementação OSRM:
1. Coleta todos os pontos do lote, chama `GET /table/v1/driving/{coords}?annotations=duration,distance` **uma vez**.
2. Expõe `minutes`/`km` por consulta à matriz em memória (síncrona — o motor não sabe que existe rede).
3. Ponto fora da matriz → cai no `HaversineProvider` e registra métrica (não deve acontecer).
Com trânsito: multiplicador por faixa de horário (pico 7h–9h ≈ 1,3) calibrado com dados reais das viagens (`trip_events`). Google Routes só para ETA ao vivo, nunca no lote.

## 3. Escalabilidade

### Quantos cálculos por cidade
Cenário Florianópolis + São José, fase 3: **3.000 grupos ativos**, **15.000 buscas/dia** (pico de 1.500/h no domingo à noite e segunda cedo).

| Etapa | Custo por busca | Observação |
|---|---|---|
| Pré-filtro PostGIS | 1 consulta, ~5–20 ms | GIST em `driver_routes.path`; 3.000 linhas é nada para o PostGIS. |
| Candidatos após filtro | ≤ 50 (típico 5–15) | Corredor de 2 km + sentido + dias + lugar livre. |
| Inserções avaliadas | por candidato: (n+1)(n+2)/2 posições × até 4 combinações de ponto; n ≤ 8 paradas → ≤ 180 rotas | Cada rota ≤ 10 pernas. |
| Reotimização | ≤ 2.520 ordens × 10 pernas = 25 mil consultas à matriz por candidato | Só quando o grupo fica com ≤ 4 passageiros. |
| Total por busca | ≤ ~1,5 milhão de consultas a uma matriz em memória | ~20–80 ms de CPU em V8. |
| OSRM `/table` | 1 chamada com ≤ ~500 pontos | 50–300 ms num container de 2 vCPU. |

15.000 buscas/dia ≈ 0,2 buscas/s em média, 0,5/s no pico — uma única instância OSRM e o plano básico de Edge Functions dão conta com folga de 10×. O gargalo real será o número de chamadas ao OSRM, não a CPU do motor.

### Cache de matriz OSRM
- **Chave:** par de pontos quantizados em geohash de 7 caracteres (~150 m) + faixa de horário (pico/fora de pico).
- **Onde:** tabela `travel_cache` (migração futura) ou Redis/Upstash; TTL 7 dias; invalidação total quando o extrato OSM é atualizado (mensal).
- **Pré-aquecimento:** ao salvar uma rota de motorista, calcular e guardar a matriz entre os pontos da rota base amostrados a cada 300 m — as buscas seguintes já acham quase tudo no cache.
- `CachedProvider` (em `travel.ts`) é a memoização dentro da mesma requisição.

### Filas
- Busca de match é **síncrona** (o usuário espera o resultado ≤ 2 s).
- Assíncrono em fila (tabela `jobs` com `SELECT … FOR UPDATE SKIP LOCKED`, ou `pgmq` do Supabase): recálculo de rota do motorista quando ele muda a rotina, reotimização do grupo quando alguém entra/sai, envio de notificações, geração de viagens, cobranças e repasses.
- Idempotência: todo job carrega uma chave (`group_id + data`, `subscription_id + período`) com índice único — rodar duas vezes não duplica viagem nem cobrança.

### Crescimento
- Por cidade, os dados são independentes: particionar por `city_id` quando houver a segunda cidade (coluna nas tabelas de grupo/rotina; um OSRM por região).
- Se o volume crescer 100×, o motor sai da Edge Function para um worker (Node/Deno) com matriz pré-carregada da cidade — o código é o mesmo.

## 4. Jobs (pg_cron → Edge Functions)

| Job | Quando (America/Sao_Paulo) | O que faz |
|---|---|---|
| `cron-daily-trips` | todo dia 03:00 | Para cada grupo `open/full` com o dia da semana de hoje e ≥ 1 assinatura ativa: cria `trips` (único por grupo+data), calcula `planned_departure` com a sequência atual, gera `trip_pins` (4 dígitos aleatórios, `crypto.getRandomValues`) para cada passageiro com assinatura ativa. Pula feriados (tabela `holidays`, migração futura). |
| `cron-trip-reminders` | a cada 5 min, 05:00–10:00 | "Seu Click passa em 10 min" com base na última posição do motorista (`trip-location-ping`) ou, sem posição, no horário planejado. |
| `cron-trip-close` | todo dia 12:00 | Viagens sem `completed` viram `completed` (com flag) ou `canceled` conforme os eventos; passageiros sem check-in e sem aviso → `no_show`. |
| `cron-renewals` | todo dia 06:00 | Assinaturas `active` com `period_end` em ≤ 3 dias e `auto_renew`: recalcula a cota com a ocupação atual (o valor do mês é fixo; o do próximo pode mudar, e o app avisa 7 dias antes), abate os créditos de dias não realizados e cria a cobrança. Webhook confirma → nova linha `active`. Falha → `past_due`, 3 dias de carência, depois `expired` e a vaga é liberada. |
| `cron-settle-rides` | todo dia 12:00 (após `cron-trip-close`) | Liquida a cota de cada passageiro em `ride_shares`: check-in com PIN → `released` (o PSP libera `share_per_ride_cents` da subconta do motorista); passageiro faltou sem aviso → `due`; ausência avisada no prazo ou motorista cancelou → `credited` (estorno/crédito ao passageiro). O Click nunca custodia: a liberação condicional é feita pelo PSP. |
| `cron-driver-statement` | dia 1 de cada mês | Demonstrativo ao motorista: "rateio recebido × custo estimado do seu trajeto × sua cota" (sempre positiva). Alarme interno se a soma das cotas chegar perto do custo total do trajeto mensal (teto mensal por motorista, regulatório P1). |
| `cron-group-reoptimize` | todo dia 01:00 | Reotimiza a ordem de paradas dos grupos que mudaram (`optimizeOrder`) e atualiza horários de embarque; notifica quem teve horário alterado em mais de 2 min. |
| `cron-retention` | todo dia 04:00 | LGPD: apaga `trip_events.location` com mais de 90 dias, rotinas inativas há 12 meses; anonimiza contas excluídas. |

## 5. Edge Functions necessárias

| Função | Quem chama | Resumo |
|---|---|---|
| `routine-upsert` | passageiro/motorista | Valida e grava a rotina; se motorista, enfileira o cálculo da rota base. (Também dá para gravar direto via PostgREST; a função existe para validar área atendida e geocodificar.) |
| `driver-route-compute` | fila | Chama OSRM `/route`, grava `driver_routes.path` (LineString) e pré-aquece o cache de matriz. |
| `group-upsert` | motorista | Cria/edita o Grupo Click: veículo, assentos, dias, horário de chegada. |
| `match-search` | passageiro | Fluxo da seção 2. Devolve matches + `matchToken`. |
| `subscription-create` | passageiro | Valida o `matchToken`, revalida o match (o grupo pode ter mudado), cria `group_members` (`pending_payment`) + `subscriptions` (`pending`) + cobrança com split: cota na subconta do motorista, taxa na conta do Click. |
| `payment-webhook` | provedor | Confirma pagamento (assinatura HMAC do provedor), ativa assinatura/membro, grava `member_pickups`, reotimiza o grupo, notifica o motorista. Idempotente por `payment_id`. |
| `subscription-cancel` | passageiro | Desliga `auto_renew`; vaga segue até o fim do período. |
| `trip-today` | passageiro/motorista | Viagem do dia com sequência, horários, PIN (só passageiro), dados do carro, canal Realtime. |
| `trip-start` / `trip-complete` | motorista | Muda status, grava evento. |
| `trip-checkin` | motorista | Confere o PIN digitado; 3 erros bloqueiam e alertam o passageiro. |
| `trip-absence` | passageiro | Aviso de ausência; notifica o motorista e recalcula a rota do dia sem aquela parada. |
| `trip-location-ping` | app do motorista | A cada 60 s grava a última posição (para lembretes e ETA no servidor). A posição de alta frequência (5 s) vai só pelo Broadcast. |
| `sos` | qualquer membro | Grava evento `sos`, notifica contatos de emergência e a central, gera link de viagem compartilhada. |
| `cron-*` | pg_cron | Seção 4. |

Avaliações (`ratings`) e denúncias (`reports`) são inseridas direto via PostgREST: a RLS já garante quem pode inserir o quê.

## 6. Preço (rateio): premissas

Implementado em `backend/matching/pricing.ts`, seguindo a fórmula revisada em `docs/seguranca/regulatorio.md` (seção 5.1) e `docs/01-equipe-e-plano.md` ("Preço"). Todos os parâmetros são configuráveis. Vocabulário: **cota de rateio**, **divisão de custos**, **taxa da plataforma** — nunca "tarifa", "corrida" ou "ganhos".

```
custo/km = min(gasolina ÷ consumo + desgaste + pedágio/estacionamento por km ; R$ 0,90)
cota     = custo/km × km compartilhados × dias com viagem ÷ (passageiros + 1)
taxa     = 15% × cota          ← cobrada À PARTE, do passageiro; não sai da cota do motorista
total    = cota + taxa         ← o que o passageiro paga no mês (recibo com as duas linhas)
```

| Premissa | Valor padrão | Raciocínio |
|---|---|---|
| Gasolina comum | **R$ 6,30/L** | Média de referência ANP para 2026. Revisar trimestralmente. |
| Consumo urbano | **12 km/L** | Média de compacto/sedã flex a gasolina em uso urbano (mesma premissa do regulatório). |
| Desgaste | **R$ 0,25/km** | Pneus, óleo, manutenção. Não inclui seguro, IPVA nem parcela (o motorista teria esses custos de qualquer jeito). |
| Pedágio/estacionamento | R$ 0/km | `extraCostPerKm`, quando houver. |
| **Custo/km estimado** | **R$ 0,775** | 6,30 ÷ 12 + 0,25 (≈ R$ 0,78/km do regulatório). |
| **Teto público do custo/km** | **R$ 0,90/km** | Rígido; revisado só pelo índice ANP, nunca por demanda. Carro com custo próprio maior (`Driver.costPerKm`) rateia a R$ 0,90. |
| Dias com viagem | dias em comum × 52/12, arredondado | seg–sex → 22; seg/qua/sex → 13. Só ida (a volta é outra rotina/grupo). |
| Divisor | passageiros + 1 | O "+1" é o motorista pagando a parte dele: com p passageiros ele recupera no máximo p/(p+1) do custo do trecho — **nunca lucra**. |
| Taxa da plataforma | **15% sobre a cota**, à parte | Receita do Click (NFS-e). Cobre pagamento, seguro APP, suporte, verificação. Não é descontada do motorista. |
| Preço dinâmico | **não existe** | Só custo, km e dias entram na conta. O motorista não define preço. |

"Km compartilhados" = km do embarque ao desembarque daquele passageiro na sequência do grupo (só a parte em que ele está no carro).

**Repasse:** a cota nasce na subconta do motorista (split do PSP) e é liberada **por viagem confirmada pelo PIN** (`sharePerRide` = cota ÷ dias; tabela `ride_shares`). Se o motorista cancelou o dia ou o passageiro avisou ausência no prazo, a cota do dia volta como crédito/estorno ao passageiro. Se o passageiro faltou sem avisar, a cota é devida (o custo do motorista existiu).

**Exemplo de referência: 10 km, 3 passageiros + motorista, seg–sex (22 dias)**
0,775 × 10 × 22 = R$ 170,50 de custo do trecho no mês → ÷ (3 + 1) = **cota R$ 42,63** (R$ 1,94 por viagem, liberada a cada PIN) + taxa da plataforma 15% **R$ 6,39** = **R$ 49,02/mês** por passageiro (≈ R$ 2,23 por viagem). O motorista recebe 3 × R$ 42,63 = R$ 127,89 e arca com R$ 42,61 — no demonstrativo, a linha "sua cota" fica sempre positiva.

Memória de cálculo para checkout/recibo: `priceMemo(breakdown)`.

## 7. Como rodar e verificar

```bash
# testes do motor (Node 22+, sem instalar nada)
node --experimental-strip-types --test backend/matching/test/

# checagem de tipos (opcional; usa o tsc que já existe no app)
app/node_modules/.bin/tsc -p backend/matching/tsconfig.json --typeRoots app/node_modules/@types

# banco local (Supabase CLI + Docker Desktop), rodando dentro de backend/
npx supabase start       # sobe o stack e aplica migrations/*.sql + seed.sql
npx supabase db reset    # recria o banco do zero
```

Pendências conhecidas:
- `OsrmMatrixProvider` (Fase 1) e calibração do fator de pico com dados reais.
- Migrações futuras: `holidays`, `travel_cache`, `jobs`/`pgmq`, `city_id`, `push_tokens`.
- A Fase 1 roda **sem cobrança** pelo app até o parecer jurídico (docs/01, "Preço"); o motor já calcula a cota para exibir.
- A migração 0001 foi escrita para Supabase (schemas `auth`, `extensions`, `realtime`), ainda não executada num banco — validar com `supabase db reset` antes da Fase 1.
