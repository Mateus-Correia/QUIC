# Testes funcionais — Click

Provam que as jornadas principais e as regras de negócio funcionam de ponta a ponta no
stack local (Supabase + Edge Functions `match-search` e `ride-publish`), e testam a lógica
pura do app. Segurança (autorização, abuso) fica em `backend/security-tests/`.

## Como rodar

Na raiz do repositório, com o Supabase local no ar (`cd backend; npx supabase start`):

```powershell
node --experimental-strip-types --test --test-concurrency=1 "backend/functional-tests/*.test.ts"
```

- `--test-concurrency=1` é obrigatório: os arquivos mexem no mesmo banco (passageiros de
  teste) e precisam rodar um de cada vez.
- Só um arquivo: `node --experimental-strip-types --test backend/functional-tests/pricing.test.ts`.
- Só a lógica do app (não precisa do servidor):
  `node --experimental-strip-types --test backend/functional-tests/app-logic.test.ts`.
- Saída legível: acrescente `--test-reporter=spec`.
- Node 22.15+ (usa `module.registerHooks`). Nada a instalar: usa o `@supabase/supabase-js`
  e o `typescript` que já estão em `app/node_modules`.

**API fora do ar:** os testes que precisam do servidor são pulados com a mensagem
`# testes … pulados: API local fora do ar …`; os de lógica pura continuam rodando.

A primeira busca depois de subir o banco demora (~10–15 s: o PostGIS e os workers das
funções esquentam). A bateria inteira leva de 1,5 a 3 minutos.

## Configuração

| O quê | De onde vem |
|---|---|
| URL e chave publishable | `app/.env.local` (ou `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY`) |
| Chave service_role (só preparar/limpar dados) | `SUPABASE_SERVICE_ROLE_KEY` ou `npx supabase status -o env` |
| Login | telefones de teste com código `123456` (`signInWithOtp` + `verifyOtp`) |

O token de cada telefone de teste e a chave service_role ficam em cache em
`%TEMP%\click-functional-tests-cache.json` (vale enquanto o token não vence), para não
estourar o limite de SMS/verificações do Auth local, que é dividido com os testes de
segurança. Apague o arquivo se recriar o banco.

## Dados e limpeza

- **Passageiro 2** (`+5548992222222`): jornada do passageiro. No fim: papel `passenger`,
  sem rotina, sem carona, sem veículo.
- **Passageiro 1** (`+5548991111111`): papel `both` com a carona de teste Fiat Argo
  `TST1A23`. Os testes só pausam e retomam essa carona. No fim: papel `both`, rotina de
  passageiro Trindade → Sapiens Parque (seg–sex, 07:45–08:00) e a carona aberta (se ela
  tiver sumido, é republicada).
- **Usuários descartáveis** (celular fictício `+55489936…`, já confirmado, login por senha, criados pela API admin):
  motoristas e passageiros dos cenários de limites e preço, em corredores sem motoristas do
  seed (Palhoça → São José, Pântano do Sul → Armação). Apagados no fim com tudo o que
  criaram (grupos, rotas, rotinas, veículos).
- Passageiros do seed (Lucas, Ana, Caio…) são colocados em grupos dos usuários
  descartáveis para simular assinatura (ainda não existe `subscription-create`); saem junto
  com o grupo.

Os motoristas do seed (Marina, Rafael, Juliana, Diego) só são lidos.

## Arquivos

| Arquivo | Cobre |
|---|---|
| `passenger-journey.test.ts` | Login por SMS (certo e errado) → rotina pelo `lib/api.ts` do app (Trindade → Sapiens, seg–sex, 08:00) → busca: carona da Marina com preço, embarque/desembarque, caminhada, horários, linha do tempo, prévia da rota sem as pontas; `toGroup`; telas vazias (sem motorista, sentido contrário, só fim de semana, chegada cedo/tarde); `limit`. |
| `driver-journey.test.ts` | Publicar sem e com parada → `my_driver_ride`/`loadMyRide`/`loadMyVehicle` → passageira do corredor encontra → editar (grupo novo, antigo `closed`) → pausar/retomar (pela API e pelo app) → desvio máximo → limite de paradas → `full` ao retomar → `has_members` (API e `RideError` no app) → `plate_taken`, papel `both`, troca de placa, duplo toque. Passageiro 1 pausa/retoma e some/volta para o passageiro 2. |
| `pricing.test.ts` | Fórmula do rateio no motor (exemplo de referência R$ 49,02, teto, dias) e na API: custo/km por consumo (com teto R$ 0,90), dias em comum → viagens/mês, divisor com passageiros já no grupo, vagas nunca negativas, sem preço dinâmico. |
| `ride-publish-validation.test.ts` | 24 entradas inválidas → 400 com `fields` campo a campo, mensagem = 1º campo, nada gravado; JSON quebrado; ação desconhecida; `RideError.fields` no app; normalização de placa/dias/consumo. |
| `empty-reasons.test.ts` | Motivo da lista vazia que chega ao app (grupo lotado do Diego, passageiro já no grupo) e se o app tem texto para ele. |
| `app-logic.test.ts` | Unitários do app: `format`, dias, `searchPlaces`, `toGroup`, `toMyRide`, `localRide`, placa e limites iguais aos do servidor, mapas do passageiro e do motorista, `search-state`, `friendlyError`, mock da Fase 0 e a sessão cifrada (`secure-session-storage`). |
| `helpers.ts` | Ambiente, login, usuários descartáveis, chamadas às funções (com repetição só para falha do runtime local), conferências de match/preço, restauração dos passageiros de teste, carregador dos módulos do app. |
| `stubs/` | Substitutos de `lib/supabase.ts`, `react-native`, AsyncStorage, SecureStore e `expo-crypto` (AES-GCM real com `node:crypto`). |

### Por que os testes do app estão aqui e não em `app/src/**/__tests__`

O app importa com o alias `@/` e puxa módulos nativos (`react-native`, `expo-*`); o Node
não resolve nenhum dos dois sozinho. `importApp()` (em `helpers.ts`) registra hooks do Node
que resolvem `@/`, trocam os nativos e `lib/supabase.ts` por stubs e compilam `.tsx` com o
TypeScript do próprio app. Assim os testes importam o código real do app sem Jest e sem
dependência nova, e sem mexer no `app/`.

## Bugs conhecidos

Cada bug confirmado tem um teste marcado `{ todo: 'BUG-n' }`: ele falha, mas não quebra a
bateria, e aparece como `# TODO` na saída. Quando o bug for corrigido, o teste passa a
passar — tire o `todo`.

Situação: **BUG-2 a BUG-6 corrigidos** (testes `corrigido (BUG-n): ...`). BUG-4 foi resolvido
alinhando o contrato ao código (`invalid_input`). **BUG-1 continua aberto.**

| Id | Resumo |
|---|---|
| BUG-1 | `empty.reason` vem `no_drivers` quando os motoristas do trajeto não vão nos dias pedidos (`no_common_days`) ou estão lotados/no limite de paradas (`car_full`): o pré-filtro SQL descarta esses grupos antes do motor. |
| BUG-2 | `seatsLeft` ignora o limite de paradas do motorista (4 vagas, limite 1 → mostra 3 vagas restantes). |
| BUG-3 | A API pode devolver `empty.reason = "already_in_group"`, e o app não tem texto para isso (tela vazia em branco). |
| BUG-4 | `ride-publish` responde `invalid_input`; o contrato (`docs/backend/api.md`) diz `validation_failed`. |
| BUG-5 | `formatPhone` com `+55` do preenchimento automático mostra `(55) 48991-1111` e o botão fica desabilitado. |
| BUG-6 | `match-search` com `limit` não numérico devolve lista vazia e motivo `no_drivers`, mesmo com caronas. |
