# Click — Arquitetura do projeto

Visão de ponta a ponta: app, API, banco de dados, comunicação entre eles e modelo de
segurança. Os diagramas são [Mermaid](https://mermaid.js.org) e aparecem desenhados no
GitHub e no VS Code.

Documentos de detalhe:

| Assunto | Onde |
|---|---|
| Backend, motor de match, escalabilidade, jobs | [`backend/arquitetura.md`](backend/arquitetura.md) |
| Contrato de cada endpoint | [`backend/api.md`](backend/api.md) |
| Ameaças, LGPD e checklist de segurança | [`seguranca/`](seguranca/) |
| Design system e telas | [`design/`](design/) |
| Estratégia de QA | [`qa/estrategia.md`](qa/estrategia.md) |

> **Legenda de situação.** ✅ implementado e testado · 🟡 parcial · ⏳ planejado
> (desenhado no banco ou no contrato, ainda sem código).

---

## 1. Visão geral

O Click junta quem faz o mesmo trajeto todo dia: o motorista publica o caminho, o
passageiro que mora e trabalha perto dele assina um pacote de 30 dias e divide os custos.
O sistema tem três partes:

1. **App** (Expo/React Native): uma base de código para Android, iOS e web.
2. **API**: Edge Functions do Supabase (regra de negócio) + PostgREST (leituras simples).
3. **Banco**: Postgres com PostGIS, com a segurança na própria linha (RLS).

### Tecnologias

| Camada | Tecnologia | Versão | Para quê |
|---|---|---|---|
| App | Expo SDK | 58 | Build Android/iOS/web, módulos nativos |
| App | React Native · React | 0.88 · 19 | Interface |
| App | TypeScript | 6.0 | Linguagem de todo o projeto |
| App | Expo Router (`NativeTabs`) | — | Telas por arquivo, abas nativas |
| App | MapLibre GL + OpenFreeMap | 5.24 | Mapa vetorial sem chave (dados OpenStreetMap) |
| App | expo-secure-store + expo-crypto | — | Sessão cifrada (AES-GCM) com a chave no Keychain/Keystore |
| API | Supabase Edge Functions (Deno) | — | `match-search`, `ride-publish` |
| API | PostgREST (via `supabase-js`) | — | Leituras e escritas simples protegidas por RLS |
| API | Supabase Auth | — | Login por celular + código SMS |
| Banco | PostgreSQL + PostGIS | 17 · 3 | Dados, geometria das rotas, corredor de busca |
| Motor | `backend/matching` (TypeScript puro) | — | Inserção com desvio mínimo, horários, rateio |
| Testes | `node:test` (Node 22) | — | Motor, segurança e funcional |
| Qualidade | ESLint (`expo lint`), `tsc --noEmit` | — | Estilo e tipos |
| Local | Supabase CLI + Docker Desktop | 3.6 | Stack inteira na máquina |
| Apoio | Python 3.13 (`.venv`): Pillow, Graphify | — | Geração da marca, mapa do código |

---

## 2. Diagrama de contexto

```mermaid
flowchart LR
    P([Passageiro]) --> APP
    M([Motorista]) --> APP

    subgraph Celular["Celular (Android / iOS) ou navegador"]
        APP["App Click<br/>Expo + React Native"]
        SS[("Sessão cifrada<br/>SecureStore + AsyncStorage")]
        APP --- SS
    end

    subgraph Supabase["Supabase"]
        AUTH["Auth<br/>login por SMS<br/>e-mail confirmado por código"]
        REST["PostgREST<br/>API automática"]
        ST["Storage<br/>bucket avatars"]
        EF["Edge Functions (Deno)<br/>match-search · ride-publish"]
        DB[("Postgres + PostGIS<br/>RLS em todas as tabelas")]
        AUTH --> DB
        REST -->|"papel authenticated<br/>(RLS aplica)"| DB
        EF -->|"papel service_role<br/>(funções restritas)"| DB
    end

    APP -->|"HTTPS: código SMS, sessão JWT"| AUTH
    APP -->|"HTTPS + JWT: leituras, rotina, papel, conta"| REST
    APP -->|"HTTPS + JWT: foto do perfil"| ST
    APP -->|"HTTPS + JWT: busca, publicar, pausar"| EF
    APP -->|"HTTPS: tiles e estilo do mapa"| OFM["OpenFreeMap<br/>(tiles OSM)"]

    AUTH -.->|"⏳ produção"| SMS["Provedor de SMS<br/>(Twilio)"]
    AUTH -.->|"⏳ produção"| SMTP["Provedor de e-mail<br/>(SMTP)"]
    EF -.->|"⏳ Fase 2"| PSP["Pagamento<br/>Pix + cartão + split"]
    EF -.->|"⏳"| OSRM["OSRM<br/>rotas pela malha viária"]
```

**Ideia central:** o app só fala com o banco como o próprio usuário (papel
`authenticated`, filtrado pela RLS). Tudo que precisa enxergar dados de outras pessoas
(achar motoristas, publicar carona, pagamentos) roda numa Edge Function, que usa
`service_role` no servidor e devolve ao app só o que ele pode ver.

---

## 3. Arquitetura do app

### 3.1 Camadas

```mermaid
flowchart TB
    subgraph Telas["Telas — app/src/app (Expo Router)"]
        T1["welcome · phone · code · about-you · role"]
        T2["(tabs): home · today · groups · profile"]
        T3["search · publish · routine · matches · group/[id] · subscribe"]
        T4["account · legal/[doc]"]
    end

    subgraph Comp["Componentes — app/src/components"]
        C1["ui.tsx (Button, Field, T, Card, Screen…)"]
        C2["map/ (MapView → MapLibre em componente DOM)"]
        C3["home/ · passenger/ · driver/"]
    end

    subgraph Estado["Estado — app/src/store/app-store.tsx"]
        S1["AppProvider (React Context)<br/>sessão, perfil, conta, papel, rotina,<br/>matches, assinatura, myRide"]
    end

    subgraph Acesso["Acesso a dados — app/src/lib"]
        L1["api.ts — perfil, papel, rotina, busca"]
        L2["driver-api.ts — publicar, pausar, carona, veículo"]
        L5["account-api.ts — nome, termos, foto, e-mail, contato"]
        L3["supabase.ts — cliente supabase-js"]
        L4["secure-session-storage.ts — sessão cifrada"]
    end

    TH["Tema — app/src/theme (tokens.json, claro/escuro)"]

    Telas --> Comp
    Telas --> Estado
    Comp --> TH
    Telas --> TH
    Estado --> L1
    Estado --> L2
    Estado --> L5
    L1 --> L3
    L2 --> L3
    L5 --> L3
    L3 --> L4
    L3 -->|HTTPS| SB[(Supabase)]
```

- **Telas** só montam a interface e chamam ações do estado.
- **Estado** (`useApp()`) guarda a sessão e os dados do usuário e decide para onde navegar.
  Sem Supabase configurado, cai num modo de demonstração com dados de `data/mock.ts`.
- **`lib/`** é o único lugar que conversa com o Supabase. Converte as linhas do banco
  (snake_case, PostGIS) para os tipos do app (`data/types.ts`).
- **Mapa:** `MapView` envolve um componente DOM (`'use dom'`) com MapLibre GL. No celular
  ele roda numa WebView; na web, direto na página.

### 3.2 Navegação

```mermaid
flowchart LR
    I["index<br/>(espera a sessão)"] -->|sem login| W[welcome]
    W --> PH[phone] --> CO[code]
    CO -->|"sem nome ou termos"| AY["about-you<br/>nome + aceite"]
    CO -->|"sem papel"| RO[role]
    CO -->|"com papel"| H
    I -->|"sem nome ou termos"| AY
    I -->|"sem papel"| RO
    I -->|"logado"| H
    AY -->|"sem papel"| RO
    AY -->|"com papel"| H
    AY -.-> LG["legal/[doc]<br/>(modal)"]
    RO --> H

    subgraph Abas["(tabs) — só com login e papel"]
        H["Início<br/>mapa + busca ou carona"]
        TD["Hoje"]
        G["Grupos"]
        PR["Perfil"]
    end

    H -->|passageiro| SE["search<br/>(modal)"]
    H -->|motorista| PU["publish<br/>publicar / editar"]
    G --> GD["group/[id]"] --> SU["subscribe ⏳"]
    G --> RT["routine"]
    PR --> AC["account<br/>foto · nome · e-mail · contato"]
    AC -.-> LG
```

O papel `both` mostra um seletor Passageiro/Motorista na tela Início. O layout das abas
espera a sessão carregar e manda para `welcome`, `about-you` ou `role` quando falta
login, nome/aceite dos termos ou papel. `about-you` volta a aparecer quando a versão dos
termos (`LEGAL_VERSION` em `account-api.ts`) muda, já com o nome preenchido.

---

## 4. API

Duas portas de entrada, sempre com o JWT do usuário no cabeçalho `Authorization`:

| Porta | Quando usar | Quem executa no banco |
|---|---|---|
| **PostgREST** (`/rest/v1/...`) | Ler os próprios dados, gravar rotina e papel | `authenticated`, com RLS |
| **Edge Function** (`/functions/v1/...`) | Regra de negócio, dados de terceiros, dinheiro | `service_role`, com validação no código |

### 4.1 Endpoints

| Endpoint | Método | Faz | Situação |
|---|---|---|---|
| Auth `signInWithOtp` / `verifyOtp` | POST | Envia e confere o código SMS | ✅ |
| `profiles` (PostgREST) | GET/PATCH | Lê nome e papel; muda papel e foto (`avatar_path`) | ✅ |
| `profile_private` (PostgREST) | GET/POST/PATCH | Nome completo e contato de confiança | ✅ |
| `consents` (PostgREST) | GET/POST | Aceite dos Termos e da Privacidade, por versão | ✅ |
| Auth `updateUser({email})` / `verifyOtp(email_change)` | POST | Inclui e confirma o e-mail por código (não serve para login) | ✅ |
| Storage `avatars` | POST/DELETE | Foto do perfil, 512×512 JPEG, nome sorteado | ✅ |
| `routines`, `my_routines` | GET/POST/PATCH | Rotina do passageiro (origem, destino, dias, chegada) | ✅ |
| `my_driver_ride` (view) | GET | Carona publicada do motorista, com coordenadas | ✅ |
| `vehicles` | GET | Veículo ativo (pré-preenche o formulário) | ✅ |
| **`match-search`** | POST | Busca caronas para a rotina do passageiro | ✅ |
| **`ride-publish`** | POST | `publish` / `pause` / `resume` da carona do motorista | ✅ |
| `subscription-create` | POST | Assinar o pacote de 30 dias (Pix/cartão) | ⏳ |
| `trip-today`, `trip-checkin`, `trip-absence` | GET/POST | Viagem do dia, PIN de embarque, aviso de ausência | ⏳ |
| `sos` | POST | Emergência | ⏳ |
| Realtime `trip:<id>` | WS | Localização ao vivo do carro | ⏳ |

Erros seguem um formato único: `{ "error": { "code", "message", "fields?" } }`.
Detalhes e exemplos em [`backend/api.md`](backend/api.md).

### 4.2 Por dentro do `match-search`

```mermaid
flowchart LR
    A["Rotina do usuário<br/>(my_routines, RLS)"] --> B["match_candidates<br/>pré-filtro PostGIS"]
    B --> C["match_group_details<br/>grupos + membros"]
    C --> D["Motor (backend/matching)<br/>inserção com desvio mínimo"]
    D --> E["Resposta sem dados de terceiros<br/>preço, horários, embarque, prévia da rota"]
```

- **Pré-filtro** (`match_candidates`, SQL): grupos `open`, com dia em comum, vaga e limite
  de paradas livres, rota a até 2 km da origem **e** do destino, no sentido certo
  (`ST_LineLocatePoint` da origem < do destino). Usa o índice espacial da rota.
- **Motor** (TypeScript puro): tenta encaixar o embarque e o desembarque em cada posição
  da rota, respeita o desvio máximo do motorista, o atraso aceitável dos outros
  passageiros e a janela de chegada; calcula o rateio com teto de R$ 0,90/km.
- **Resposta**: nome público (primeiro nome + inicial), carro sem placa, preço, horários
  só com "sou eu" marcado e a **prévia da rota** apenas no trecho do passageiro, com as
  pontas cortadas (seção 7.5).

### 4.3 Preço e tempo: premissas e fontes (revisão de dez/2026)

| Premissa | Valor | Fonte |
|---|---|---|
| Gasolina comum | R$ 6,50/L | ANP, Síntese Semanal 50/2026, Florianópolis (06–12/12/2026) |
| Consumo urbano | 13 km/L | Inmetro PBEV 2026: carros 1.0 comuns fazem 13,3–13,6 km/L na cidade (usamos 13, conservador) |
| Desgaste e manutenção | R$ 0,17/km | Canaltech (04/2026): ~R$ 200/mês para ~1.200 km/mês num Onix |
| Custo por km | **R$ 0,67** (teto público R$ 0,90) | 6,50 ÷ 13 + 0,17 |
| Distância por estrada | linha reta × 1,4 | Google Maps, Trindade (UFSC) → Sapiens Parque: 24,7–25,1 km para ~17,8 km em linha reta |
| Tempo de carro | 45 km/h + 30 s por trecho | Google Maps, mesmo trajeto, chegada às 8h: 20–35 min (contrafluxo pela SC-401) |
| Ônibus | R$ 6,20 (cartão) / R$ 7,70 (Pix) | Tarifas de Florianópolis desde 01/01/2026; o mesmo trajeto leva ~1 h 22 min com troca no TICAN |
| Corrida por app | estimativa (R$ 6 + R$ 2,10/km) | **não confirmado**: a estimativa oficial exige login; trate como ordem de grandeza |

Exemplo, Trindade → Sapiens Parque, 2 passageiros, seg–sex: ~25 km e ~34 min (antes: 22 km e 46 min).
Mês R$ 140,69 (R$ 6,39 por viagem); dia avulso R$ 6,67. Parecido com o ônibus no preço, com
menos da metade do tempo. A referência de carona de estrada (BlaBlaCar) é ~R$ 0,15–0,17/km por
passageiro; aqui a cota sai ~R$ 0,22/km por passageiro (R$ 0,26 com a taxa), porque a cidade gasta
mais por km que a estrada.

Os valores ficam em `backend/matching/pricing.ts` (`DEFAULT_PRICING`) e
`backend/matching/travel.ts` (`FLORIPA_TRAVEL`). Revisar a cada trimestre (preço da ANP) e
trocar a estimativa de tempo por um roteador de verdade (OSRM) quando houver servidor para ele.

---

## 5. Banco de dados

### 5.1 Modelo UML (entidade-relacionamento)

Pessoas, rotas e grupos (o núcleo do match):

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "cria (trigger handle_new_user)"
    PROFILES ||--o| PROFILE_PRIVATE : "tem"
    PROFILES ||--o{ CONSENTS : "aceita"
    PROFILES ||--o{ VEHICLES : "possui"
    PROFILES ||--o{ ROUTINES : "define"
    PROFILES ||--o{ DRIVER_ROUTES : "dirige"
    ROUTINES ||--o{ DRIVER_ROUTES : "gera"
    DRIVER_ROUTES ||--o{ DRIVER_ROUTE_WAYPOINTS : "passa por"
    DRIVER_ROUTES ||--o{ GROUPS : "serve"
    VEHICLES ||--o{ GROUPS : "usado em"
    PROFILES ||--o{ GROUPS : "motorista de"
    GROUPS ||--o{ GROUP_MEMBERS : "tem"
    PROFILES ||--o{ GROUP_MEMBERS : "passageiro em"
    ROUTINES ||--o{ GROUP_MEMBERS : "originou"
    GROUP_MEMBERS ||--o| MEMBER_PICKUPS : "endereço exato"

    PROFILES {
        uuid id PK "= auth.users.id"
        text display_name "gerado de full_name"
        text avatar_path "user_id/arquivo.jpg no bucket avatars"
        user_role role "passenger | driver | both"
        verification_status verification_status
        numeric rating_avg
        int rating_count
    }
    PROFILE_PRIVATE {
        uuid user_id PK,FK
        text full_name "nome e sobrenome"
        date birth_date
        text document_hash "sha256(CPF + pepper)"
        text emergency_name
        text emergency_phone "+55DDNNNNNNNNN"
    }
    CONSENTS {
        uuid user_id PK,FK
        text document PK "terms | privacy"
        text version PK "AAAA-MM-DD"
        timestamptz accepted_at "do servidor"
    }
    VEHICLES {
        uuid id PK
        uuid owner_id FK
        text make
        text model
        text color
        text plate "ABC1D23"
        smallint passenger_seats
        numeric km_per_liter
        boolean active
    }
    ROUTINES {
        uuid id PK
        uuid user_id FK
        text role "passenger | driver"
        geography origin "ponto"
        geography destination "ponto"
        text origin_label
        text destination_label
        text_array days "mon..sun"
        time arrival_earliest
        time arrival_latest
        boolean active
    }
    DRIVER_ROUTES {
        uuid id PK
        uuid driver_id FK
        uuid routine_id FK
        geography path "linha da rota"
        int distance_m
        int duration_s
        text source
    }
    DRIVER_ROUTE_WAYPOINTS {
        uuid id PK
        uuid driver_route_id FK
        uuid driver_id FK
        smallint seq
        geography point
        text label
    }
    GROUPS {
        uuid id PK
        uuid driver_id FK
        uuid vehicle_id FK
        uuid driver_route_id FK
        smallint seats_offered
        text_array days
        time arrival_time
        time planned_departure
        numeric max_detour_minutes
        smallint max_stops
        group_status status
    }
    GROUP_MEMBERS {
        uuid id PK
        uuid group_id FK
        uuid passenger_id FK
        uuid routine_id FK
        member_status status
        smallint pickup_order
        smallint dropoff_order
        time pickup_time
        time dropoff_time
        geography pickup_area "~150 m, só servidor"
        smallint walk_meters
    }
    MEMBER_PICKUPS {
        uuid member_id PK,FK
        geography pickup_point
        text pickup_label
        geography dropoff_point
        text dropoff_label
        text pickup_mode "door | route_point"
    }
```

Assinatura, viagem, dinheiro e confiança (tabelas criadas; uso a partir da Fase 2):

```mermaid
erDiagram
    GROUP_MEMBERS ||--o{ SUBSCRIPTIONS : "paga"
    GROUPS ||--o{ SUBSCRIPTIONS : "recebe"
    GROUPS ||--o{ TRIPS : "faz"
    TRIPS ||--o{ TRIP_PINS : "PIN por passageiro"
    TRIPS ||--o{ TRIP_EVENTS : "registra"
    GROUP_MEMBERS ||--o{ TRIP_EVENTS : "check-in, ausência"
    TRIPS ||--o{ RIDE_SHARES : "gera"
    SUBSCRIPTIONS ||--o{ RIDE_SHARES : "rateia"
    TRIPS ||--o{ RATINGS : "avaliada em"
    PROFILES ||--o{ RATINGS : "dá / recebe"
    PROFILES ||--o{ REPORTS : "denuncia / é denunciado"
    GROUPS ||--o{ REPORTS : "contexto"

    SUBSCRIPTIONS {
        uuid id PK
        uuid member_id FK
        uuid passenger_id FK
        uuid group_id FK
        subscription_status status
        date period_start
        date period_end
        int amount_cents
        int share_cents "vai para o motorista"
        int platform_fee_cents
        jsonb price_breakdown
        text payment_provider
        text payment_id
    }
    TRIPS {
        uuid id PK
        uuid group_id FK
        date service_date
        trip_status status
        timestamptz planned_departure
        timestamptz started_at
        timestamptz completed_at
    }
    TRIP_PINS {
        uuid trip_id FK
        uuid passenger_id FK
        char pin "4 dígitos"
        smallint failed_tries
        timestamptz verified_at
    }
    TRIP_EVENTS {
        bigint id PK
        uuid trip_id FK
        uuid member_id FK
        uuid actor_id FK
        trip_event_type type
        geography location "só servidor"
        jsonb payload "sem coordenadas"
    }
    RIDE_SHARES {
        uuid id PK
        uuid trip_id FK
        uuid subscription_id FK
        uuid passenger_id FK
        uuid driver_id FK
        int amount_cents
        text status
        text psp_transfer_id
    }
    RATINGS {
        uuid id PK
        uuid trip_id FK
        uuid rater_id FK
        uuid ratee_id FK
        smallint score "1..5"
        text_array tags
        text comment
    }
    REPORTS {
        uuid id PK
        uuid reporter_id FK
        uuid reported_id FK
        uuid group_id FK
        uuid trip_id FK
        report_category category
        text description
        report_status status
        text resolution "só moderação"
    }
```

### 5.2 Tipos enumerados

| Tipo | Valores |
|---|---|
| `user_role` | `passenger`, `driver`, `both` |
| `verification_status` | `pending`, `verified`, `rejected` |
| `group_status` | `open`, `full`, `paused`, `closed` |
| `member_status` | `pending_payment`, `active`, `paused`, `left`, `removed` |
| `subscription_status` | `pending`, `active`, `past_due`, `canceled`, `expired`, `refunded` |
| `trip_status` | `scheduled`, `in_progress`, `completed`, `canceled` |
| `trip_event_type` | `driver_started`, `approaching`, `check_in`, `pin_failed`, `absence_notice`, `no_show`, `dropoff`, `driver_canceled`, `completed`, `sos` |
| `report_category` | `harassment`, `unsafe_driving`, `no_show`, `payment`, `fraud`, `vehicle_mismatch`, `other` |
| `report_status` | `open`, `reviewing`, `resolved`, `dismissed` |

### 5.3 Ciclo de vida do grupo e da vaga

```mermaid
stateDiagram-v2
    direction LR
    state "Grupo (carona do motorista)" as G {
        [*] --> open : publish_driver_ride
        open --> full : vagas ou limite de paradas preenchidos
        full --> open : passageiro sai
        open --> paused : ride-publish pause
        full --> paused : ride-publish pause
        paused --> open : resume com vaga
        paused --> full : resume sem vaga
        open --> closed : republicar sem passageiros
        paused --> closed : republicar sem passageiros
        closed --> [*]
    }
```

```mermaid
stateDiagram-v2
    direction LR
    [*] --> pending_payment : entra no grupo ⏳
    pending_payment --> active : pagamento confirmado ⏳
    active --> paused : pausa o pacote
    paused --> active : retoma
    active --> left : sai do grupo
    pending_payment --> left : desiste
    active --> removed : moderação
    left --> [*]
    removed --> [*]
```

Republicar (mudar trajeto, horário ou veículo) só é permitido sem passageiros: com
alguém em `pending_payment`, `active` ou `paused`, o banco recusa com `has_members`.

### 5.4 Views e funções

| Objeto | Tipo | Quem chama | O que faz |
|---|---|---|---|
| `my_routines` | view (`security_invoker`) | app | Rotinas do usuário com lat/lng legíveis |
| `my_driver_ride` | view (`security_invoker`) | app | Carona vigente do motorista, vagas preenchidas, linha da rota |
| `handle_new_user` | trigger | Auth | Cria o `profiles` quando nasce um usuário |
| `sync_display_name` / `public_name` | trigger `security definer` | `profile_private` | Gera o nome público (primeiro nome + inicial) a partir do nome completo |
| `match_candidates` | função `security definer` | só `service_role` | Pré-filtro espacial do match |
| `match_group_details` | função `security definer` | só `service_role` | Grupos + membros (coordenadas) para o motor |
| `publish_driver_ride` | função `security definer` | só `service_role` | Publica/edita de forma atômica: veículo, rotina, rota, paradas, grupo |
| `set_driver_ride_paused` | função `security definer` | só `service_role` | Pausa/retoma a carona do próprio motorista |
| `is_group_driver`, `is_group_member`, `in_group`, `shares_group`, `has_active_subscription`, `trip_group` | funções auxiliares | políticas de RLS | Perguntas de sim/não usadas nas políticas |
| `refresh_rating` | trigger | `ratings` | Mantém a média de avaliação no perfil |

### 5.5 Migrações

| Arquivo | Conteúdo |
|---|---|
| `0001_init.sql` | Tabelas, tipos, índices (GiST nas geografias), RLS, funções auxiliares, `match_candidates` |
| `0002_app_reads.sql` | View `my_routines` |
| `0003_match_details.sql` | `match_group_details` |
| `0004_publish_ride.sql` | Limites do motorista, paradas da rota, `my_driver_ride`, publicar/pausar |
| `0005_security_hardening.sql` | Permissões por coluna e correções dos testes de segurança |
| `0006_account.sql` | Aceite dos termos, regras do nome, nome público gerado, foto no Storage, contato de confiança |
| `0007_packages.sql` | Pacote da reserva (`subscriptions.package`: dia, 1/2/4 semanas, mês); dia avulso sem renovação |
| `0008_notifications.sql` | Caixa de notificações, tokens de push, `notify()` só do servidor e gatilhos (boas-vindas, carona, entrada/saída, pausa, reserva) |

---

## 6. Fluxos de comunicação

### 6.1 Login por celular

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuário
    participant App
    participant Auth as Supabase Auth
    participant DB as Postgres
    U->>App: digita o celular
    App->>Auth: signInWithOtp(phone)
    Auth-->>U: SMS com código de 6 dígitos
    U->>App: digita o código
    App->>Auth: verifyOtp(phone, código)
    alt código certo
        Auth->>DB: cria auth.users (1º acesso)
        DB->>DB: trigger handle_new_user cria profiles
        Auth-->>App: sessão (access JWT 30 min + refresh token rotativo)
        App->>App: cifra a sessão (AES-GCM) e guarda a chave no SecureStore
        App->>DB: GET profiles, profile_private, consents (RLS: só o próprio)
        alt sem nome ou sem aceite da versão atual
            App-->>U: about-you: nome completo + aceite dos termos
            U->>App: nome + "Li e aceito"
            App->>DB: POST profile_private (trigger gera display_name)
            App->>DB: POST consents (terms, privacy; accepted_at = now())
        end
        App-->>U: escolhe o papel ou vai para o Início
    else código errado ou vencido
        Auth-->>App: 403
        App-->>U: "Código inválido ou vencido"
    end
```

### 6.2 Passageiro: salvar rotina e buscar caronas

```mermaid
sequenceDiagram
    autonumber
    actor P as Passageiro
    participant App
    participant REST as PostgREST
    participant EF as match-search
    participant DB as Postgres + PostGIS
    P->>App: escolhe origem, destino, dias e chegada
    App->>REST: upsert routines (JWT)
    REST->>DB: insert/update como authenticated
    DB-->>REST: RLS confere user_id = auth.uid()
    App->>EF: POST /match-search { limit } (JWT)
    EF->>DB: auth.getUser(JWT) e lê my_routines (RLS)
    EF->>DB: match_candidates(origem, destino, dias) [service_role]
    DB-->>EF: grupos no corredor de 2 km, no sentido certo
    EF->>DB: match_group_details(ids) [service_role]
    DB-->>EF: rotas, membros, paradas, limites
    EF->>EF: motor de inserção + preço + prévia da rota
    EF-->>App: matches (sem dados de terceiros) ou empty.reason
    App-->>P: cartões no mapa: preço/mês, embarque, desvio, vagas
```

### 6.3 Motorista: publicar, editar e pausar

```mermaid
sequenceDiagram
    autonumber
    actor M as Motorista
    participant App
    participant EF as ride-publish
    participant DB as Postgres
    M->>App: partida, paradas, destino, chegada, dias, vagas, desvio, veículo
    App->>App: valida (placa, consumo, dias, distância mínima)
    App->>EF: POST { action: "publish", ride } (JWT)
    EF->>DB: auth.getUser(JWT)
    EF->>EF: valida de novo (área atendida, limites) e monta a linha da rota
    EF->>DB: publish_driver_ride(...) [service_role, transação]
    alt sem passageiros
        DB->>DB: fecha a carona anterior, grava veículo, rotina, rota, paradas e grupo
        EF->>DB: lê my_driver_ride (RLS)
        EF-->>App: { ride }
    else já tem passageiros
        DB-->>EF: has_members
        EF-->>App: 409 "fale com o suporte"
    else placa de outra conta
        DB-->>EF: plate_taken
        EF-->>App: 409 com o campo vehicle.plate
    end
    M->>App: Pausar
    App->>EF: POST { action: "pause" }
    EF->>DB: set_driver_ride_paused(motorista do JWT, true)
    EF-->>App: { ride } com status paused (some das buscas)
```

### 6.4 Assinatura e viagem do dia (⏳ Fase 2)

```mermaid
sequenceDiagram
    autonumber
    actor P as Passageiro
    actor M as Motorista
    participant App
    participant EF as Edge Functions
    participant PSP as Pagamento (Pix/cartão)
    participant DB as Postgres
    P->>App: escolhe um grupo e assina
    App->>EF: subscription-create(groupId, matchToken)
    EF->>DB: reserva a vaga (group_members pending_payment)
    EF->>PSP: cobrança com split (motorista + taxa)
    PSP-->>EF: webhook pago
    EF->>DB: subscriptions active, member active, member_pickups
    Note over DB: o motorista passa a ver o endereço exato do embarque
    M->>App: inicia o trajeto
    App->>EF: trip_events driver_started
    EF-->>P: Realtime trip:<id> (posição do carro)
    P->>M: mostra o PIN de 4 dígitos no embarque
    M->>App: digita o PIN
    App->>EF: trip-checkin (3 erros bloqueiam)
    EF->>DB: trip_pins.verified_at, trip_events check_in
    EF->>DB: ride_shares (rateio do dia para o motorista)
```

---

## 7. Modelo de segurança

### 7.1 Camadas de defesa

```mermaid
flowchart TB
    subgraph L1["1 · Dispositivo"]
        A1["Sessão cifrada AES-GCM<br/>chave no Keychain/Keystore"]
        A2["Nenhuma chave secreta no app<br/>(só URL + chave publicável)"]
    end
    subgraph L2["2 · Identidade (Supabase Auth)"]
        B1["Só celular + código SMS<br/>e-mail desligado, OTP obrigatório"]
        B2["JWT de 30 min, refresh rotativo<br/>limites: 30 verificações/5 min/IP, 30 SMS/h"]
    end
    subgraph L3["3 · API"]
        C1["Edge Functions: getUser(JWT) em toda chamada<br/>validação de entrada, 400 em dado inválido"]
        C2["Motorista sempre = dono do JWT<br/>(IDOR e mass assignment ignorados)"]
        C3["Erros 500 sem mensagem do banco"]
    end
    subgraph L4["4 · Banco"]
        D1["RLS em todas as tabelas<br/>anon não lê nem grava nada"]
        D2["Grants por coluna<br/>(pickup_area, location, document_hash…)"]
        D3["Funções de match e publicação:<br/>só service_role"]
    end
    subgraph L5["5 · Resposta (privacidade)"]
        E1["Nome público: primeiro nome + inicial"]
        E2["Prévia da rota só no trecho do passageiro,<br/>pontas cortadas 800–1300 m"]
        E3["Sem placa, telefone ou endereço de terceiros"]
    end
    L1 --> L2 --> L3 --> L4 --> L5
```

### 7.2 Papéis no banco

| Papel | Quem é | Pode |
|---|---|---|
| `anon` | Qualquer um com a chave publicável | Nada nas tabelas (`revoke all`); só iniciar o login |
| `authenticated` | Usuário logado (JWT) | O que as políticas de RLS e os grants de coluna deixam |
| `service_role` | Só as Edge Functions, no servidor | Tudo; é por onde passam as funções restritas |

### 7.3 Matriz de acesso (papel `authenticated`)

| Tabela | Ler | Gravar |
|---|---|---|
| `profiles` | O próprio e quem divide grupo comigo | Só o próprio: `avatar_path` (arquivo na própria pasta), `role`. `display_name` vem do nome completo |
| `profile_private` | Só o próprio | Só o próprio, **sem** `document_hash`; nome e celular conferidos por `check` |
| `consents` | Só os meus | Só inserir `document` e `version`; não altera nem apaga |
| Storage `avatars` | Público pela URL (nome sorteado) | Só na pasta `<meu id>/`, JPEG/PNG/WebP até 2 MB |
| `vehicles` | Os meus e o do grupo em que sou passageiro | ❌ (só `ride-publish`) |
| `routines` | Só as minhas | Só as minhas |
| `driver_routes`, `driver_route_waypoints` | Só as minhas (motorista) | ❌ |
| `groups` | Os que dirijo ou de que sou membro | ❌ |
| `group_members` | Meu registro e o dos colegas, **sem** `pickup_area`/`walk_meters` | ❌ |
| `member_pickups` | O meu; o motorista só com assinatura ativa | ❌ |
| `subscriptions` | As minhas; o motorista as do grupo dele | ❌ |
| `trips` | Do meu grupo | ❌ |
| `trip_pins` | Só o meu PIN (motorista nunca vê) | ❌ |
| `trip_events` | Do meu grupo, **sem** `location` | ❌ |
| `ride_shares` | As minhas (passageiro ou motorista) | ❌ |
| `ratings` | Só as que eu dei | Só como eu, em viagem concluída, avaliando quem estava nela |
| `reports` | Só as minhas | Só como eu, **sem** `status`/`resolution` |

Escrever em grupo, vaga, assinatura, viagem, PIN ou pagamento só acontece por Edge
Function, que confere as regras antes de usar `service_role`.

### 7.4 Ameaças cobertas

| Ameaça | Defesa | Teste |
|---|---|---|
| Ver dados de quem não é do meu grupo | RLS por tabela | `security-tests/rls.test.ts` |
| Chamar funções do servidor direto | `revoke execute` + só `service_role` | `anon-e-funcoes.test.ts` |
| Token forjado, vencido, `alg=none` ou de usuário apagado | `auth.getUser` em toda função | `edge-functions.test.ts` |
| Agir como outro motorista (IDOR) | Motorista sempre vem do JWT | `edge-functions.test.ts` |
| Achar a casa/trabalho do motorista pela prévia | Trecho do passageiro + corte sorteado + reamostragem | `match-privacy.test.ts` |
| Criar conta sem SMS (pré-sequestro) | E-mail desligado, OTP obrigatório | `auth.test.ts` |
| Ocupar a placa de outra pessoa | Veículo só pelo `ride-publish` | `edge-functions.test.ts` |
| Segredo no repositório | Varredura de chaves e `.env` | `repo.test.ts` |
| Se passar pela equipe ("Suporte Click") | Nome público gerado no banco; termos reservados recusados | `conta.test.ts` |
| Foto com script ou na pasta de outra pessoa | Tipos e tamanho do bucket, pasta = `auth.uid()`, `check` em `avatar_path` | `conta.test.ts` |
| Entrar pelo e-mail que alguém incluiu | E-mail só confirmado por código e login por e-mail desligado | `conta.test.ts` |

### 7.5 Privacidade (LGPD)

- **Mínimo necessário:** o passageiro vê do motorista só primeiro nome + inicial, carro
  (sem placa até assinar), nota e o caminho que ele mesmo vai fazer.
- **Pontas escondidas:** a prévia da rota é cortada entre 800 e 1300 m da casa e do
  trabalho do motorista. O corte é sorteado por grupo e estável, para que buscar várias
  vezes não ajude a descobrir o ponto.
- **Endereço exato** (`member_pickups`) só aparece para o motorista depois do pagamento.
- **Coordenadas de outros passageiros** nunca saem do servidor.
- **Aceite registrado:** `consents` guarda quem aceitou qual versão dos Termos e da
  Privacidade, com a hora do servidor. Os textos em `app/src/data/legal.ts` são rascunho
  e precisam de revisão jurídica antes da publicação.
- **Foto:** reduzida para 512×512 e regravada em JPEG no aparelho (o que também descarta
  os metadados, como GPS). O nome do arquivo é sorteado.
- Base legal, retenção e direitos do titular: [`seguranca/lgpd-privacidade.md`](seguranca/lgpd-privacidade.md).

### 7.6 Pendências de segurança

| Item | Por quê está aberto |
|---|---|
| Exigir conta verificada para buscar e publicar | O fluxo de verificação (documento + selfie) ainda não existe |
| Limite de buscas por dia (anti-raspagem) | A fazer: tabela de contagem + 429 |
| CAPTCHA antes do SMS e só números +55 | Precisa da chave do Turnstile e de um hook no Auth |
| Arredondar horários e caminhada dos outros passageiros | Decisão de produto |
| Repetir a configuração do Auth no painel de produção | O `config.jsonc` vale só para o ambiente local, inclusive SMTP e o modelo do e-mail de código |
| Token continua válido até expirar após o logout | Limite do PostgREST; mitigado com 30 min |

Lista completa e reprodução de cada item: [`../backend/security-tests/README.md`](../backend/security-tests/README.md).

---

## 8. Ambientes e implantação

```mermaid
flowchart LR
    subgraph Dev["Máquina do desenvolvedor"]
        EX["expo start<br/>web :8091 · Expo Go"]
        subgraph Docker["Docker Desktop"]
            SBL["Supabase local<br/>API :54321 · DB :54322<br/>Mailpit :54324"]
        end
        EX --> SBL
    end
    subgraph Prod["Produção ⏳"]
        EAS["EAS Build / Submit<br/>App Store · Google Play"]
        EASU["EAS Update<br/>atualização OTA"]
        SBC["Supabase Cloud<br/>região São Paulo"]
    end
    GH["GitHub<br/>Mateus-Correia/QUIC"] --> EAS
    GH -->|"supabase db push<br/>functions deploy"| SBC
    EAS --> SBC
```

| Ambiente | App | Backend | Dados |
|---|---|---|---|
| Local | `npx expo start` (web na porta 8091) | `npx supabase start` em `backend/` | `seed.sql`: motoristas de Florianópolis; OTP fixo `123456` para os celulares de teste; e-mails caem no Mailpit (`http://127.0.0.1:54324`) |
| Produção ⏳ | EAS Build + EAS Update | Supabase Cloud (`db push`, `functions deploy`) | Reais; SMS pelo provedor configurado no painel |

Variáveis do app (`app/.env.local`, fora do git): `EXPO_PUBLIC_SUPABASE_URL` e
`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Nenhuma chave secreta vai para o app.

---

## 9. Testes e qualidade

| Suíte | Onde | Cobre | Resultado atual |
|---|---|---|---|
| Motor | `backend/matching/test` | Inserção, desvio, horários, preço, prévia da rota | 71/71 |
| Segurança | `backend/security-tests` | RLS, funções restritas, Auth, entrada das funções, privacidade, segredos | 197 passam, 6 abertas (seção 7.6) |
| Funcional | `backend/functional-tests` | Jornadas de passageiro e motorista na API local, preço, validações, lógica do app | 133 passam, 3 pendentes (BUG-1) |
| Tipos e estilo | `app/` | `npx tsc --noEmit`, `npx expo lint` | sem erros |

```bash
# motor
cd backend/matching && node --experimental-strip-types --test test/run-all.ts
# segurança (stack local no ar)
node --experimental-strip-types --test backend/security-tests/
# funcional (stack local no ar)
node --experimental-strip-types --test --test-concurrency=1 "backend/functional-tests/*.test.ts"
```

---

## 10. Estrutura do repositório

```
QUIC/
├─ app/                       App Expo (Android, iOS, web)
│  ├─ src/app/                Telas (Expo Router)
│  ├─ src/components/         UI, mapa, home, passageiro, motorista
│  ├─ src/store/              Estado global (AppProvider)
│  ├─ src/lib/                Acesso ao Supabase
│  ├─ src/theme/              Tokens de design (claro/escuro)
│  └─ assets/brand/           Ícones e marca
├─ backend/
│  ├─ matching/               Motor de match e preço (TS puro) + testes
│  ├─ supabase/
│  │  ├─ migrations/          0001…0005
│  │  ├─ functions/           match-search, ride-publish
│  │  ├─ seed.sql             Dados de exemplo
│  │  └─ config.jsonc         Configuração local (Auth, limites)
│  ├─ security-tests/         Testes de segurança
│  └─ functional-tests/       Testes funcionais
├─ brand/                     Gerador da marca (Python)
└─ docs/                      Produto, design, backend, segurança, QA, marketing
```
