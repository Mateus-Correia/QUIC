# Click — Modelo de ameaças (STRIDE)

Responsável: agente `seguranca`. Última revisão: 2026-12-10. Revisar a cada marco do roadmap e sempre que surgir tabela, Edge Function ou canal Realtime novo.

Prioridade: **MVP** = antes do teste fechado da Fase 1 (dados reais de 30–50 pessoas, mesmo sem pagamento) · **F2** = antes do beta público com pagamentos · **F3** = ao escalar.

---

## 1. Sistema e fronteiras de confiança

```
 [App Expo (iOS/Android)]  ← dispositivo NÃO confiável: tudo no bundle é público
        │  HTTPS (JWT do Supabase Auth)
        ▼
 ┌──────────── Supabase (região sa-east-1) ────────────┐
 │ Auth (OTP por SMS) ──► provedor de SMS (terceiro)    │
 │ PostgREST + Postgres/PostGIS  ← RLS é a fronteira    │
 │ Realtime (localização ao vivo, chat)                 │
 │ Storage (documentos, selfies — bucket privado)       │
 │ Edge Functions (assinar, check-in, repasse, KYC)     │──► PSP (Asaas/Pagar.me) ◄── webhooks
 │   usam service_role → ignoram RLS                    │──► KYC/liveness
 └──────────────────────────────────────────────────────┘──► OSRM (self-host)
 [Backoffice/suporte]  ← acesso privilegiado a documentos e denúncias
 [EAS Build/Update]    ← cadeia de entrega do código do app
```

**Fronteiras críticas:**
- **F-A** App ↔ Supabase: o app é controlado pelo atacante. A chave `anon`/publishable é pública por design; **RLS é o único controle de acesso** para tudo que passa pelo PostgREST e Realtime.
- **F-B** Edge Functions: rodam com `service_role` (bypass de RLS) → cada função precisa **reimplementar autorização** a partir do JWT do chamador.
- **F-C** Webhooks do PSP → Edge Function: entrada não autenticada da internet.
- **F-D** Backoffice: humanos com acesso amplo (risco interno).
- **F-E** Cadeia de build/OTA: quem publica um EAS Update roda código em todos os celulares.

**Ativos (em ordem de dano se vazarem):** (1) endereços casa/trabalho + rotina + localização ao vivo; (2) selfies/documentos/biometria; (3) dinheiro em custódia e repasses; (4) contas de usuário; (5) reputação/avaliações; (6) disponibilidade no horário de pico.

---

## 2. STRIDE por componente

| Componente | S — Spoofing | T — Tampering | R — Repudiation | I — Info disclosure | D — DoS | E — Elevation |
|---|---|---|---|---|---|---|
| App Expo | App clonado/repackaged; deep link falso | Cliente alterado manda preço/IDs forjados | — | **Segredos no bundle** (`EXPO_PUBLIC_*`), token em AsyncStorage, logs com PII | — | Chamar RPC "admin" que só estava escondida na UI |
| Auth (SMS) | **SIM swap**, OTP interceptado, engenharia social na operadora | — | "Não fui eu que assinei" | Enumeração de números cadastrados | **SMS pumping** (custo), bloqueio de usuários por rate limit | — |
| Postgres + RLS | — | UPDATE em linha de outro usuário (ex.: `role='admin'`, `verified=true`) | Falta de trilha de auditoria | **IDOR**: `select * from profiles` sem política; view sem `security_invoker` | Consulta PostGIS cara sem limite | Função `SECURITY DEFINER` com `search_path` mutável; tabela sem RLS |
| Realtime | Inscrição em canal de outro grupo | Publicar localização falsa como se fosse o motorista | — | **Escuta da localização ao vivo** de qualquer grupo | Flood de mensagens | — |
| Storage | — | Sobrescrever documento de outro | — | Bucket público / URL assinada longa | Upload gigante | — |
| Edge Functions | Chamada sem JWT | Parâmetros adulterados (valor, grupo, motorista) | Sem log de quem fez o quê | Erro devolvendo stack/SQL | Sem rate limit | **service_role sem checar `auth.uid()`** |
| Pagamentos/PSP | **Webhook forjado** ("pago") | Alterar valor/recebedor do split | Chargeback ("não reconheço") | Dados de cartão (fica no PSP) | — | Motorista alterar chave Pix para a de terceiro |
| Backoffice | Conta de suporte tomada | Alterar verificação | Ação sem log | Funcionário consultando ex-parceiro(a) | — | Suporte com acesso a tudo |
| EAS Update/Build | — | **Update malicioso** (conta Expo comprometida) | — | Segredos em `eas.json` versionado | — | — |

---

## 3. Ameaças priorizadas (cenários)

### T1 — Perfis falsos e "motorista fantasma"
**Cenário:** pessoa cria conta com documento roubado/foto de terceiro para (a) se aproximar de vítimas, (b) como motorista, cadastrar uma rota atrativa, receber assinaturas e não aparecer (ou aparecer com outro carro/pessoa).
**Mitigações:**
- Documento + selfie com **liveness** + comparação facial; CNH e CRLV com placa conferida (MVP manual, F2 fornecedor). — **MVP**
- 1 conta por CPF, por documento e (sinal) por aparelho; banimento bloqueia CPF + hash do documento + device ID. — **MVP**
- **Dinheiro só vai ao motorista por viagem realizada** (PIN digitado + proximidade dos aparelhos). Motorista fantasma não recebe nada. — **F2** (pagamentos)
- Primeiras 2 semanas de motorista novo com **repasse D+7** e no máx. 2 passageiros. — **F2**
- Placa no cartão do embarque; passageiro pode marcar "carro/pessoa diferente" → bloqueio imediato da viagem e N2. — **MVP**
**Prioridade: MVP** (verificação e PIN) / F2 (regras de repasse).

### T2 — Conta tomada (SIM swap no login por SMS)
**Cenário:** atacante faz portabilidade/SIM swap do número da vítima, recebe o OTP e entra na conta: vê rotina, endereço, grupo, localização; se motorista, troca a chave Pix e desvia repasses.
**Mitigações:**
- **Vínculo de aparelho:** login em aparelho novo exige OTP **+ selfie de reautenticação** (comparada ao template do cadastro). — **F2** (no MVP: alerta + revisão manual de logins em aparelho novo)
- **Ações sensíveis** (trocar chave Pix, telefone, rota base, veículo) exigem reautenticação e têm **carência de 72 h** com notificação no aparelho antigo e por e-mail. — **F2**
- Notificação "novo login em [modelo do aparelho]" no aparelho anterior com botão "Não fui eu" (encerra todas as sessões). — **MVP**
- Sessões: refresh token rotativo (padrão Supabase), revogação global ao trocar telefone. — **MVP**
- Fase 3: passkeys (WebAuthn) como fator principal, SMS só como recuperação.
**Prioridade: MVP** (notificação e revogação) / **F2** (selfie + carência no Pix — antes de existir dinheiro).

### T3 — Rastreamento e stalking via grupo
**Cenário:** alguém entra em um grupo para descobrir onde a vítima mora/trabalha e seus horários; ou continua acompanhando após sair; ou motorista usa a rota para seguir passageira.
**Mitigações:**
- Ponto de embarque público, nunca o endereço; endereço do passageiro nunca vai ao motorista; rota do motorista ofuscada nas pontas (ver `lgpd-privacidade.md`, M1–M8). — **MVP**
- Localização ao vivo só na **janela da viagem** e só para membros **ativos** daquele grupo; revogação imediata ao sair (RLS + autorização do Realtime). — **MVP**
- **Limite de entradas/saídas de grupos** (ex.: máx. 3 grupos novos por mês) e alerta para padrão "entra em vários grupos com a mesma pessoa-alvo"/"segue a mesma pessoa entre grupos". — **F2**
- Bloqueio silencioso e saída sem custo (`seguranca-usuario.md`, seção 4). — **MVP**
- Opção "só mulheres". — **F2**
- Passageira pode **mudar o ponto de embarque** e o horário sem explicar. — **MVP**
**Prioridade: MVP.**

### T4 — Scraping de endereços e rotas
**Cenário:** conta (ou script com a chave anon) faz milhares de buscas com origens diferentes para mapear rotas base de motoristas (= casas) e horários; ou triangula posições pelos valores de "distância a pé".
**Mitigações:**
- Busca **só via RPC/Edge Function** que retorna dados já ofuscados; nenhuma tabela de rotas legível diretamente pelo PostgREST (RLS nega `select` em `driver_routes` para não-donos). — **MVP**
- Distâncias e horários **arredondados** (ex.: caminhada em faixas de 100 m; horário em múltiplos de 5 min); coordenadas de ponto de embarque são pontos públicos pré-cadastrados, não derivados da casa. — **MVP**
- Busca exige conta verificada; **rate limit por usuário** (ex.: 20 buscas/dia, 5 origens diferentes/semana) e por IP; alterações frequentes de "Minha rotina" disparam revisão. — **MVP**
- Detecção de anomalia (muitas origens distantes entre si). — **F2**
**Prioridade: MVP.**

### T5 — Fraude de pagamento e chargeback
**Cenário:** assinatura paga com cartão roubado; motorista recebe; dono do cartão contesta → Click arca com o prejuízo. Variante: passageiro real contesta após usar o mês ("fraude amigável").
**Mitigações:**
- **Pix como padrão** (sem chargeback); cartão com **3-D Secure** obrigatório e antifraude do PSP. — **F2**
- Repasse ao motorista **por viagem realizada** (não no ato do pagamento) + reserva de 10% até D+30 para motoristas novos. — **F2**
- Evidências para contestação: PIN digitado, check-in por proximidade, trilha GPS resumida, aceite dos termos com data/IP. — **F2**
- Limites: 1 assinatura ativa por passageiro por sentido; cartão usado em > 2 contas → bloqueio. — **F2**
- Status de pagamento: **nunca confiar no app** para "pago" — status só muda por webhook do PSP **com assinatura/token verificado** e consulta de confirmação à API do PSP (idempotência por `payment_id`). — **F2**
**Prioridade: F2** (pagamento não existe na Fase 1 — ver `checklist-mvp.md`).

### T6 — Conluio para tirar dinheiro (lavagem, cash-out, abuso de incentivos)
**Cenário:** grupo de contas falsas (passageiros) "assina" a rota de um motorista cúmplice com cartões roubados; o motorista "faz" as viagens (aparelhos juntos) e saca. Ou: abuso de cupons/indicação (Fase 3).
**Mitigações:**
- **Teto de rateio por motorista** (regulatório e antifraude: repasse ≤ custo do trajeto — `regulatorio.md` 5.1). Limita o valor sacável por conta. — **F2**
- Grafo de sinais: mesmo aparelho/IP/chave Pix/cartão entre motorista e passageiros; passageiros que só andam com um motorista e foram criados no mesmo dia; viagens com velocidades/trilhas impossíveis ou idênticas. — **F2**
- Chave Pix **no CPF do motorista** (validação pelo PSP); proibir chave de terceiro. — **F2**
- KYC/PLD do PSP; comunicar operações suspeitas ao PSP. — **F2**
- Incentivos (indicação) pagos em crédito de uso, nunca em dinheiro. — **F3**
**Prioridade: F2.**

### T7 — Abuso de RLS / IDOR
**Cenário:** usuário autenticado chama a API REST diretamente: `GET /rest/v1/profiles?select=*`, `/trips?group_id=eq.<outro>`, `PATCH /profiles?id=eq.<eu>` com `{"verified":true,"role":"admin"}`; ou uma Edge Function aceita `group_id` do corpo e consulta com `service_role` sem checar se o chamador é membro.
**Mitigações (todas MVP):**
- **RLS habilitado em 100% das tabelas do schema `public`** (e `ENABLE` + `FORCE` onde fizer sentido); teste de CI que falha se alguma tabela não tiver RLS (consulta em `pg_tables`/`pg_class.relrowsecurity`). Ver [Supabase — RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
- Políticas **por operação** (`select`/`insert`/`update`/`delete`) com `auth.uid()`; `with check` em insert/update.
- **Colunas privilegiadas** (`verified`, `role`, `rating`, `banned`, `payout_*`) não atualizáveis pelo cliente: tabela separada ou `revoke update (coluna)` + trigger; só Edge Function/backoffice altera.
- Views com `security_invoker = true`; funções `SECURITY DEFINER` só quando necessário, com `set search_path = ''` e checagem explícita de `auth.uid()`; `revoke execute ... from anon, public` em funções internas.
- Edge Functions: helper único `requireUser(req)` que valida o JWT e **toda consulta com service_role filtra pelo `uid` validado** (ou usar o client com o JWT do usuário para herdar RLS sempre que possível).
- **Testes automatizados de RLS** (pgTAP ou testes com dois usuários A/B): A não lê/edita nada de B; ex-membro não lê o grupo; não-membro não assina canal Realtime. — critério de aceite do `qa`.
- IDs UUID v4 (não sequenciais) — defesa em profundidade, **não** controle de acesso.
**Prioridade: MVP.**

### T8 — Interceptação/forja de localização no Realtime
**Cenário:** usuário se inscreve no canal `trip:<id>` de outro grupo e acompanha um carro; ou publica posições falsas no canal do motorista (pânico, falso desvio, falso check-in).
**Mitigações (MVP):**
- Canais **privados** com [Realtime Authorization](https://supabase.com/docs/guides/realtime/authorization) (políticas RLS em `realtime.messages`) — só membros ativos do grupo, só na janela da viagem.
- Posição do motorista **gravada pelo servidor** (Edge Function ou insert com RLS `driver_id = auth.uid()`), e o cliente só lê; ninguém publica em nome de outro.
- Validação de plausibilidade (velocidade > 150 km/h, saltos) antes de acionar check-in/alerta de desvio.
**Prioridade: MVP.**

### T9 — Vazamento de chaves no app
**Cenário:** `service_role`, chave do PSP, token do provedor de SMS ou chave da Google Routes API embutidos no bundle (tudo que tem prefixo `EXPO_PUBLIC_` ou está em `app.config` vai para o bundle e é extraível do APK/IPA).
**Mitigações (MVP):**
- No app **só** a URL do Supabase e a chave **anon/publishable** ([Supabase — API keys](https://supabase.com/docs/guides/api/api-keys)). Tudo mais vive em **segredos das Edge Functions** (`supabase secrets set`) ou **EAS Secrets** para build.
- Varredura de segredos no repositório e no bundle gerado (gitleaks no CI + `grep` no `.hbc`/JS do build por padrões `sk_`, `service_role`, `eyJ...` com role service).
- Chave do Google Maps SDK (pública por natureza) **restrita** por package name/bundle ID + SHA-1 e só às APIs de mapa; Routes API chamada só do servidor.
- `.env*` no `.gitignore`; `eas.json` sem segredos.
- Plano de rotação: se uma chave vazar, rotacionar em < 1 h (documentar o passo a passo).
**Prioridade: MVP.**

### T10 — Abuso de SMS (pumping) e enumeração
**Cenário:** bots disparam OTP para números premium internacionais (custo) ou para enumerar quem tem conta.
**Mitigações (MVP):** permitir só **+55**; CAPTCHA (hCaptcha/Turnstile, suportado no Supabase Auth) antes de enviar OTP; rate limits do Auth ajustados ([Supabase — rate limits](https://supabase.com/docs/guides/auth/rate-limits)); resposta idêntica para número cadastrado ou não; alerta de custo diário no provedor de SMS.

### T11 — Webhook do PSP forjado / replay
**Mitigações (F2):** validar assinatura/token do webhook; conferir o evento consultando a API do PSP; idempotência; rejeitar eventos antigos; endpoint sem informação no erro.

### T12 — Risco interno (backoffice)
**Cenário:** pessoa da equipe consulta endereço/documento de alguém por motivo pessoal.
**Mitigações:** papéis mínimos (suporte vê denúncia e viagem, não documento; revisor de KYC vê documento só da fila dele); **log de acesso** a dado sensível com revisão mensal; MFA obrigatório no dashboard do Supabase, Expo, PSP, GitHub; acesso ao projeto de produção restrito a 2 pessoas. — **MVP** (MFA e acesso restrito) / **F2** (backoffice com papéis e logs).

### T13 — Cadeia de entrega (EAS Update / dependências)
**Mitigações:** MFA na conta Expo e GitHub; **code signing de EAS Update** (expo-updates com certificado) para que o app só aceite updates assinados — **F2**; `npm ci` com lockfile, Dependabot, revisão de dependências novas — **MVP**.

### T14 — Indisponibilidade no horário de pico
**Cenário:** Supabase/Realtime fora às 7h40 → ninguém vê o PIN.
**Mitigações:** PIN e cartão do embarque **gerados com antecedência e guardados no aparelho** (funciona offline); fallback de check-in manual; status page. — **F2**

### T15 — Repúdio (disputas)
**Mitigações:** tabela de auditoria append-only (`audit_log`) para assinatura, cancelamento, check-in, mudança de chave Pix, decisões de moderação, com `uid`, timestamp, IP; aceite de termos versionado. — **MVP** (log básico) / **F2** (completo).

---

## 4. Resumo de prioridades

| Prioridade | Ameaças | Por quê |
|---|---|---|
| **MVP (bloqueia o teste fechado)** | T3 stalking, T4 scraping, T7 RLS/IDOR, T8 Realtime, T9 chaves, T10 SMS, T1 (verificação + PIN), T2 (notificação/revogação), T12 (MFA) | Na Fase 1 já existem **endereços, rotinas e localização de pessoas reais** — o ativo mais sensível — mesmo sem dinheiro. |
| **F2 (bloqueia o beta com pagamento)** | T2 completo (selfie + carência Pix), T5 chargeback, T6 conluio, T11 webhook, T13 code signing, T14, T15 completo | Começa a circular dinheiro; aumenta a base de usuários desconhecidos. |
| **F3** | Passkeys, detecção de anomalia por ML, programa de bug bounty, pentest externo recorrente | Escala. |

**Três riscos mais críticos:**
1. **Exposição de localização/endereços** (T3 + T4 + T7 + T8): uma política RLS errada ou um canal Realtime público transforma o Click numa ferramenta de perseguição.
2. **Conta tomada por SIM swap** (T2): dá acesso à rotina da vítima e, com pagamento, desvio de repasses.
3. **Fraude financeira** (T5 + T6 + T1 motorista fantasma): cartão roubado + conluio → chargeback e uso do Click para lavagem.
