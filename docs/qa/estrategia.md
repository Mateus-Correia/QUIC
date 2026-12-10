# Click — Estratégia de qualidade (QA)

Responsável: agente `qa`. Revisão: líder técnico.
Base: `docs/00-visao-do-produto.md` e `docs/01-equipe-e-plano.md`.

## 1. O que precisa dar certo (riscos que guiam os testes)

O Click vende **confiança e previsibilidade**. Um bug que em outro app é incômodo, aqui pode deixar alguém na calçada às 7h20 ou expor o endereço de casa de uma pessoa para um estranho. Por isso a prioridade dos testes segue o risco, não a quantidade de telas:

| # | Risco | Impacto | Onde testamos primeiro |
|---|---|---|---|
| R1 | **Vazamento de endereço/rotina** (antes da assinatura, ou entre grupos via RLS) | Segurança física do usuário, LGPD | Testes de RLS no banco + teste de contrato das APIs + E2E de privacidade |
| R2 | **Condição de corrida nas vagas** (dois passageiros levam a última vaga; motorista reduz vagas com assinatura ativa) | Cobrança sem carona, overbooking | Teste de concorrência no Postgres + Edge Function idempotente |
| R3 | **Dinheiro errado** (cobrança dupla, renovação indevida, reembolso proporcional mal calculado, repasse ao motorista sem viagem) | Prejuízo, chargeback, reclamação no Procon | Unitários de cálculo + integração com sandbox do provedor + webhooks repetidos |
| R4 | **Viagem do dia falha** (PIN, ETA, horário errado por fuso/horário de verão, app sem rede ou sem GPS) | Usuário perde o trabalho/aula; churn | Unitários de data/hora + E2E + testes de campo em dispositivo real |
| R5 | **Matching incorreto ou lento** (desvio > 8 min aceito, carro cheio aceito, timeout com muitos motoristas) | Promessa central quebrada | node:test do motor + propriedades + carga |

## 2. Pirâmide de testes

```
                 ┌───────────────┐
                 │ Campo/manual  │  dispositivos reais, rota real em Floripa
               ┌─┴───────────────┴─┐
               │   E2E (Maestro)   │  ~10–20 fluxos, Android + iOS
             ┌─┴───────────────────┴─┐
             │ Integração / contrato │  Edge Functions, RLS, webhooks, OSRM
           ┌─┴───────────────────────┴─┐
           │ Componentes (RNTL)        │  telas e componentes do design system
         ┌─┴───────────────────────────┴─┐
         │ Unitários (Jest / node:test)  │  regras, cálculos, motor de matching
         └───────────────────────────────┘
```

Meta de proporção (por número de testes): ~70% unitários, ~20% componentes + integração, ~10% E2E. Testes de RLS e de concorrência são poucos, mas **todos bloqueiam release**.

### 2.1 Unitários

**App — Jest + `jest-expo`**
- Preset: `jest-expo` (usar `jest-expo/universal` se o projeto também gerar web; senão `jest-expo` basta).
- Escopo: formatação de telefone (+55, DDD), validação da rotina (origem ≠ destino, ≥ 1 dia, horário válido), máquina de estados da viagem do dia (agendada → motorista a caminho → embarcado → concluída / ausente / cancelada), cálculo de exibição de preço, formatação de data/hora em `America/Sao_Paulo`, regras de exibição do PIN (só aparece na janela da viagem), mapeamento de erros do Supabase para mensagens em português.
- Mock: `@supabase/supabase-js` por um cliente falso; `expo-location`, `expo-notifications`, `expo-secure-store` com os mocks do `jest-expo` + mocks manuais em `__mocks__/`.
- Relógio: `jest.useFakeTimers()` + `jest.setSystemTime()` para todo teste que depende de horário. **Proibido** teste que passa ou falha conforme a hora em que o CI roda.
- Cobertura mínima: 80% de linhas em `app/lib/**` (regras), sem meta para telas (essas são cobertas por RNTL e E2E).

**Motor de matching — `node:test`** (`backend/matching/`, roda sem rede)
- Executar com `node --test` (TypeScript via `--experimental-strip-types` no Node ≥ 22.6, ou `tsx --test`).
- Casos obrigatórios:
  - inserção de menor custo do par (embarque, desembarque) — embarque sempre antes do desembarque;
  - rejeita desvio do motorista > 8 min (testar 7:59, 8:00 e 8:01 — **8:00 aceita**, ≤ 8);
  - rejeita se algum passageiro já no grupo ganhar > 5 min;
  - rejeita carro cheio (vagas = 0) e janela de horário incompatível;
  - caminhada até o ponto ≤ 400 m;
  - ordenação: desvio, caminhada, compatibilidade de horário, avaliação (empates estáveis);
  - reotimização da ordem das paradas com 1 a 4 passageiros = resultado igual à busca exaustiva de referência;
  - entradas degeneradas: origem = destino, coordenadas fora do Brasil, lista vazia de motoristas, matriz de tempos com `null` (OSRM sem rota).
- **Testes de propriedade** (fast-check): para rotas aleatórias, (a) nenhum resultado viola os limites de 8 min/5 min/400 m, (b) adicionar um passageiro nunca diminui o tempo total do motorista, (c) a ordem retornada é uma permutação válida das paradas.
- Matriz de tempos falsa (fixture JSON) no lugar do OSRM — o motor não pode chamar rede em teste unitário.

### 2.2 Componentes — React Native Testing Library

- `@testing-library/react-native` + `jest-expo`. Consultar por papel/rótulo (`getByRole`, `getByLabelText`) — isso testa acessibilidade de graça; `getByTestId` só para elementos sem rótulo (ex.: `today-pin`).
- Escopo por tela:
  - **Login:** botão `phone-continue` desabilitado com número incompleto; erro de código errado/expirado; botão "reenviar" com contagem regressiva.
  - **Papel:** só habilita `role-continue` com uma opção marcada; "os dois" leva ao fluxo de motorista depois do de passageiro.
  - **Rotina:** mensagens de erro de campo; dias desmarcados; horário inválido.
  - **Resultados:** lista com N cards (`match-card-0..N-1`), estado vazio (nenhum match) com ação "me avise quando surgir", estado de erro de rede.
  - **Detalhe do grupo:** mostra bairro/ponto de embarque aproximado, **nunca** endereço exato do motorista ou de outros passageiros antes da assinatura (snapshot do texto renderizado com seed contendo endereço exato → asserção de ausência).
  - **Hoje:** PIN, ETA, botões compartilhar/emergência; estados "motorista atrasado", "sem viagem hoje", "offline", "localização negada".
  - **Perfil:** impacto (carros tirados, CO₂) com zero viagens não mostra NaN/negativo.
- Modo escuro e fonte grande: renderizar telas críticas com `useColorScheme` = `dark` e `fontScale` = 2 (mock de `PixelRatio.getFontScale`) e checar que nada essencial some (texto truncado vira teste manual de dispositivo).

### 2.3 Integração e contrato (backend)

- **Edge Functions** (assinar pacote, check-in, repasse, cancelar): testes com Deno test contra Supabase local (`supabase start`). Cada função testada para: entrada válida, entrada inválida (400), usuário sem permissão (403), **chamada repetida com a mesma chave de idempotência** (mesmo resultado, sem cobrança dupla), webhook do provedor de pagamento fora de ordem e duplicado.
- **Contrato de API:** o app só lê colunas expostas por views/RPC. Teste que compara o JSON de resposta com um schema (zod) e falha se aparecer campo novo de endereço/telefone/documento — protege contra "select *" acidental.
- **OSRM:** teste de fumaça contra a instância de dev (rota conhecida Trindade → Centro deve voltar entre X e Y min) — roda no CI noturno, não no PR.

### 2.4 Testes de RLS do banco

Ferramenta: **pgTAP** (`supabase test db`, arquivos em `backend/supabase/tests/*.sql`). Alternativa equivalente: scripts SQL que fazem `set local role authenticated; set local request.jwt.claims = '{"sub":"<uuid>"}'`.

Cenário base (seed de teste): usuários A (passageiro do grupo G1), B (passageiro do grupo G2), M1 (motorista de G1), M2 (motorista de G2), C (cadastrado, sem assinatura), anon (não logado), service_role.

Matriz mínima (cada célula = um teste):

| Tabela/view | anon | C (sem assinatura) | A (G1) lendo G1 | A lendo G2 | M1 lendo G1 | M1 lendo G2 |
|---|---|---|---|---|---|---|
| perfis (nome, foto, nota) | nega | só o próprio | membros de G1 | nega | membros de G1 | nega |
| rotinas / endereços exatos | nega | só a própria | só a própria | nega | embarque dos passageiros de G1 **após assinatura** | nega |
| grupos (resumo público do match) | nega | resumo sem endereço | sim | resumo sem endereço | sim | resumo sem endereço |
| assinaturas / pagamentos | nega | só as próprias | só as próprias | nega | repasses próprios, sem dados de cartão | nega |
| viagens do dia / PIN | nega | nega | a própria viagem | nega | viagens de G1 (PIN **só para validar**, via RPC) | nega |
| localização ao vivo | nega | nega | carro de G1 durante a viagem | nega | passageiros de G1 só até o embarque | nega |

Além de leitura, testar **escrita**: A não consegue `insert/update/delete` em grupo, viagem ou assinatura de outro; A não consegue alterar `vagas`, `preco` ou `motorista_id`; ninguém além do `service_role` muda status de pagamento. Testar também que toda tabela do schema `public` tem RLS ligada (consulta em `pg_tables`/`pg_class.relrowsecurity` — falha se surgir tabela nova sem RLS).

### 2.5 Concorrência (condição de corrida)

- Teste de integração que dispara N (ex.: 20) assinaturas simultâneas para um grupo com 1 vaga (`Promise.all` contra a Edge Function local). Esperado: exatamente 1 sucesso, N−1 recebem "vaga esgotada", **nenhuma cobrança** para os perdedores (ou estorno automático em ≤ 1 min), `vagas_ocupadas` nunca > `vagas`.
- Implementação esperada no backend (para o teste validar): `select … for update` ou constraint/check + transação; cobrança só depois da reserva confirmada, ou reserva com expiração.
- Repetir para: motorista reduz vagas enquanto passageiro assina; motorista sai do grupo com assinaturas ativas; renovação automática concorrente com cancelamento.

### 2.6 Carga do matching

- Ferramenta: k6 (HTTP contra a RPC/Edge Function de match) + benchmark direto do motor em Node (`node --test` com `performance.now()`).
- Cenários (dados sintéticos de Florianópolis):
  - **Base MVP:** 50 motoristas, 200 passageiros — p95 do match < 1 s.
  - **Beta público:** 2.000 motoristas, 10.000 rotinas — p95 < 2 s, p99 < 4 s, erro < 0,5%.
  - **Pico da manhã:** 100 buscas/min por 10 min + recálculo de grupos — sem degradação do PostGIS (índice GiST usado; conferir com `EXPLAIN ANALYZE`).
  - **OSRM:** matriz 1×N com N = 200 candidatos em < 300 ms.
- Roda manualmente antes de cada marco de fase e no CI semanal; resultado anexado ao PR de release.

### 2.7 E2E — Maestro

- Fluxos em `docs/qa/maestro/` (o líder pode copiar para `app/.maestro/`). Seletores **só por testID** (`docs/qa/testids.md`), nunca por texto — o texto muda com copy e idioma.
- Fluxos atuais: `01-onboarding.yaml`, `02-rotina-e-match.yaml` (inclui checagem de privacidade), `03-assinar.yaml`. Cada um chama o anterior com `runFlow`, então `maestro test docs/qa/maestro/03-assinar.yaml` cobre o caminho feliz inteiro.
- Próximos fluxos (backlog): código errado, nenhum match, falha de pagamento, motorista: validar PIN, cancelar assinatura, offline na aba Hoje.
- Dados: Supabase de dev com **seed determinístico** resetado antes de cada execução (`supabase db reset` no projeto de dev ou função `reset_e2e()` restrita ao ambiente de dev). Telefone de teste via "Test OTP" do Supabase Auth — nenhum SMS real no CI.
- Build: perfil EAS `e2e` (Android `.apk`; iOS build de simulador) com `EXPO_PUBLIC_E2E=1`, geocoder falso, pagamento sandbox com método pré-aprovado.
- Execução: Android em emulador (API 26 e API 35) e iOS em simulador (iOS mais antigo suportado + atual). Opcional: Maestro Cloud ou EAS Workflows com job `maestro`.
- Instabilidade: teste que falha e passa sem mudança de código vai para quarentena em até 24 h, com issue aberta; **não** se aumenta `timeout` às cegas.

### 2.8 Testes de dispositivo

Matriz mínima (dispositivos reais, não só emulador):

| Classe | Exemplo | Por quê |
|---|---|---|
| Android baixo custo | Samsung Galaxy A03/A04 ou Moto E (2–3 GB RAM, Android 11–12) | Público real do produto; GPS e memória fracos; mata app em segundo plano |
| Android médio | Moto G (Android 13–14) | Aparelho mais comum no Brasil |
| Android recente | Pixel/Galaxy S (Android 15) | Permissões novas (localização aproximada, notificações) |
| iPhone antigo | iPhone 8 / SE 2ª geração (tela 4,7", iOS mínimo suportado) | Tela pequena, desempenho |
| iPhone recente | iPhone 15/16 | Dynamic Island, iOS atual |

Para cada um, nas telas críticas (login, rotina, resultados, assinar, Hoje):
- **Tela pequena** (≤ 4,7" / 360×640 dp): botões principais visíveis sem rolar ou com rolagem óbvia; teclado não cobre `phone-continue`/`code-verify`.
- **Modo escuro:** contraste, mapa legível, nenhum texto preto no fundo preto.
- **Fonte grande:** Android "tamanho da fonte" máximo + "tamanho da tela" grande; iOS Texto Maior até AX3. Nada essencial cortado; PIN legível.
- **Segundo plano e economia de bateria:** app em segundo plano durante a viagem; Android com otimização de bateria agressiva (Samsung/Xiaomi); notificação "seu Click passa em 10 min" chega.
- **Rede ruim:** 3G/perfil "Edge" do Network Link Conditioner (iOS) e emulador com rede lenta; modo avião no meio da assinatura.
- **Campo:** 1 vez por fase, rota real Trindade → Centro com motorista e passageiro do time: ETA, PIN, compartilhar, desvio real vs. previsto.

### 2.9 Acessibilidade (TalkBack / VoiceOver)

- Todo elemento tocável tem `accessibilityRole` e `accessibilityLabel` em português; estados com `accessibilityState` (ex.: dia selecionado na rotina = `selected`; botão desabilitado = `disabled`).
- Área de toque ≥ 44×44 pt (iOS) / 48×48 dp (Android).
- Contraste ≥ 4,5:1 para texto normal (WCAG AA), conferido com os tokens do design system.
- Ordem de foco lógica: no login, telefone → continuar; no Hoje, PIN é anunciado como "PIN de embarque 4 7 1 2" (dígitos separados), não "quatro mil setecentos…".
- Erros anunciados (`accessibilityLiveRegion="polite"` no Android, `AccessibilityInfo.announceForAccessibility` no iOS).
- Mapa: informação essencial (ETA, ponto de embarque) também em texto fora do mapa.
- Botão de emergência alcançável em ≤ 3 gestos com leitor de tela e com confirmação que não dependa de gesto complexo.
- Roteiro manual por release: completar os fluxos 01–03 só com TalkBack (Android médio) e VoiceOver (iPhone antigo). Ferramentas: Accessibility Scanner (Android) e Accessibility Inspector (Xcode).

## 3. Ambientes

| Ambiente | Backend | Build EAS (perfil) | Distribuição | Dados | Pagamento |
|---|---|---|---|---|---|
| **dev** | Supabase local (`supabase start`) ou projeto `click-dev` | `development` (dev client) | Local/interna | Seed determinístico, reset livre | Sandbox |
| **e2e** | Projeto `click-dev` | `e2e` (`EXPO_PUBLIC_E2E=1`) | Só CI | Seed reset a cada execução | Sandbox com método pré-aprovado |
| **preview** | Projeto `click-staging` (cópia do schema de produção, dados fictícios) | `preview` | Interna (APK / TestFlight interno) + canal EAS Update `preview` | Fictícios, persistentes | Sandbox |
| **produção** | Projeto `click-prod` | `production` | Lojas + canal EAS Update `production` | Reais | Produção |

Regras:
- Cada ambiente tem suas chaves; `service_role` **nunca** vai para o app. Chaves só via EAS Secrets / variáveis do CI.
- Migrações sobem dev → staging → produção, sempre pelo mesmo arquivo; os testes pgTAP rodam em staging antes de produção.
- **EAS Update:** `runtimeVersion` com política `fingerprint` (ou `appVersion`), para nunca mandar JS incompatível para binário antigo. OTA em produção começa com rollout de 10% e sobe após 24 h sem regressão de crash.
- Dados reais de produção nunca são copiados para dev/staging (LGPD).

## 4. CI

Escolha recomendada: **GitHub Actions** para testes rápidos em todo PR (barato, já integra com o repositório) + **EAS Workflows** para build, Maestro e submissão (builds iOS sem Mac, integra com EAS Build/Update/Submit). Qualquer um sozinho funciona; o importante são os gates abaixo.

| Gatilho | Jobs | Tempo-alvo | Bloqueia merge? |
|---|---|---|---|
| **Todo PR** | lint + `tsc --noEmit`; Jest (app); `node --test` (motor); pgTAP RLS (Supabase local no runner); testes de Edge Functions; `expo-doctor`; verificação de testIDs (script que confere se todo testID de `testids.md` existe no código) | ≤ 10 min | Sim |
| **Merge em `main`** | Build EAS `e2e` (Android) + Maestro 01–03 em emulador; EAS Update no canal `preview` | ≤ 30 min | Sim (reverte se falhar) |
| **Noturno** | Maestro em Android + iOS (simulador); teste de concorrência; fumaça OSRM; scan de dependências (`npm audit`/Dependabot) | — | Abre issue |
| **Semanal / antes de marco** | Carga do matching (k6); relatório de cobertura | — | Revisão manual |
| **Tag de release** | Build `production`; Maestro completo nos dois sistemas; submissão para TestFlight/teste interno do Play | — | Sim |

## 5. Critérios de bloqueio de release

Release **não sai** (loja ou OTA de produção) se qualquer item abaixo for verdadeiro:

1. Algum teste de **RLS** ou de **privacidade** (casos `PRV-*` e `RLS-*` de `casos-criticos.md`) falhando.
2. Algum caso **P0** de `casos-criticos.md` falhando ou não executado nesta versão.
3. Teste de **concorrência de vagas** falhando, ou cobrança sem vaga confirmada em qualquer ambiente.
4. Diferença de centavos em cálculo de cobrança, renovação ou reembolso proporcional.
5. Fluxos Maestro 01–03 falhando em Android **ou** iOS.
6. Crash-free users < **99,5%** no build candidato (TestFlight/teste interno, mínimo 48 h e 20 usuários) ou crash novo no Sentry no caminho login → assinar → Hoje.
7. Bug aberto de severidade **S1** (perda de dinheiro, vazamento de dados, usuário sem carona sem aviso, emergência que não funciona) ou mais de 3 bugs **S2**.
8. Matching com p95 acima da meta da fase, ou regressão > 20% em relação à release anterior.
9. Permissão nova no `app.json` (Android/iOS) sem justificativa revisada por segurança (ver `checklist-release.md`).
10. Migração de banco sem teste de rollback ou sem passar em staging.

Severidades: **S1** bloqueante (acima); **S2** funcionalidade importante quebrada com contorno; **S3** problema visual/menor; **S4** cosmético.
Exceção a um bloqueio só por escrito pelo líder técnico, com plano de correção e data — nunca para os itens 1, 3 e 4.

## 6. Definição de pronto (por história)

- Critérios de aceite escritos antes do código (formato dado/quando/então).
- Testes unitários/componente cobrindo regra nova; caso crítico adicionado/atualizado em `casos-criticos.md` se mexer em dinheiro, privacidade, vaga ou viagem do dia.
- testIDs novos registrados em `testids.md`.
- Testado em pelo menos 1 Android real e 1 iOS (simulador aceito até a Fase 1; aparelho real a partir da Fase 2).
- Textos em português do Brasil revisados; sem string fixa sem tradução de acessibilidade.
