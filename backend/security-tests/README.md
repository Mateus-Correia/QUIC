# Testes de segurança do backend (Click)

Atacam o Supabase local como um usuário comum faria: chave publicável do app + JWT de
uma conta qualquer (ou só a chave, como `anon`). Cobrem RLS de todas as tabelas/views,
funções `SECURITY DEFINER`, as Edge Functions `match-search` e `ride-publish`, a
privacidade da resposta da busca (LGPD M1–M8), o Auth e a higiene do repositório.

## Como rodar

Com o Supabase local no ar (`cd backend; npx supabase start`):

```powershell
node --experimental-strip-types --test backend/security-tests/
```

- Sem a API local, os testes que dependem dela são **pulados** com a mensagem do motivo
  (os de repositório e de `config.jsonc` rodam sempre).
- Sem as Edge Functions no ar, só os testes delas são pulados
  (`docker start supabase_edge_runtime_click`).
- Chaves: lidas de `app/.env.local` (publicável) e de `npx supabase status` (secreta, só
  para preparo/limpeza). Também aceitam `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
  `SUPABASE_SECRET_KEY`, `SUPABASE_ANON_KEY` e `SUPABASE_JWT_SECRET` por variável de ambiente.
- Um arquivo só: `node --experimental-strip-types --test backend/security-tests/rls.test.ts`.

## Como ler o resultado

- **Teste passando** = a proteção existe e funciona.
- **`# TODO VULN-n`** = falha de segurança **confirmada hoje**. O teste se chama
  `VULN: ...`, falha de propósito e está marcado `{ todo: 'VULN-n' }`, então a suíte fica
  verde mas a falha aparece na lista. Quando a correção entrar, o teste passa e o `todo`
  deve ser removido (vira regressão).
- Qualquer `✖` **sem** `# TODO` é regressão: uma proteção que existia quebrou.
- Teste chamado `protegido (VULN-n; era: ...)` = falha já corrigida; ele garante que ela não volta.

## Situação

| VULN | Situação |
|---|---|
| 1, 2 | Corrigidas em `match-search/core.ts`: a prévia mostra só o trecho do passageiro, com corte de 800–1300 m sorteado por grupo nas pontas e pontos reamostrados (sem vértices originais). |
| 3 | Corrigida em `config.jsonc`: e-mail desligado e celular exige OTP. **Falta no painel de produção** e um hook `before_user_created` que só aceite +55 por OTP. |
| 4, 5, 8, 9, 10 | Corrigidas na migração `0005_security_hardening.sql` (grants por coluna; veículo só pelo `ride-publish`). |
| 11 | Corrigida: o nome público é gerado no banco a partir do nome completo (o app não escreve `display_name`), termos reservados como "Suporte Click" são recusados, e a foto virou `avatar_path`, que só aceita um arquivo na pasta do próprio usuário (0006). |
| 12 | Corrigida: `routineId` validado (400) e erros 500 sem mensagem do banco. |
| 14 | Mitigada: `jwt_expiry` 1800 s. O token continua valendo até expirar depois do logout (limite do PostgREST). |
| 6, 7 | Abertas: exigir conta verificada depende do fluxo de verificação, que ainda não existe; limite de buscas por dia a fazer. |
| 13 | Aberta: CAPTCHA precisa de chave (Turnstile) e restrição a +55. |
| 15 | Aberta: arredondar caminhada (100 m) e horários (5 min) dos outros passageiros. |

## Dados de teste

- Usuários criados pela API admin com celular fictício `+55489937xxxxx`, já confirmado, e
  login por senha (sem SMS; não usamos os celulares de teste do `config.jsonc`, para não
  disputar o limite de SMS com os testes funcionais).
- Grupos de teste ficam no sul de Palhoça e só no domingo: nunca aparecem na busca de
  quem testa de segunda a sexta. Os do teste de RLS ficam `paused`.
- O seed é só lido (rota da Marina), nunca alterado.
- Tudo é apagado no fim de cada arquivo. Sobras de execuções interrompidas (com mais de
  30 min) são apagadas no começo da suíte (`purgeLeftovers` em `run-all.ts`).

## Arquivos

| Arquivo | O que ataca |
|---|---|
| `helpers.ts` | clientes (anon/usuário/admin), criação e limpeza de usuários, cenário de grupo, geografia, JWT forjado |
| `rls.test.ts` | matriz de RLS: usuário de fora, colega de grupo, motorista, ex-membro (M8), mass assignment |
| `anon-e-funcoes.test.ts` | o que a chave publicável sozinha alcança; `rpc` das funções só-service_role |
| `edge-functions.test.ts` | JWT ausente/lixo/expirado/`alg=none`/revogado, métodos, CORS, corpo malformado/gigante, validação, IDOR, mass assignment, placa |
| `match-privacy.test.ts` | o que a resposta da busca revela (outros passageiros, casa/trabalho/paradas do motorista, nome, frequência) |
| `auth.test.ts` | cadastro sem OTP, login anônimo, limites e CAPTCHA no `config.jsonc` |
| `conta.test.ts` | aceite dos termos (imutável, só em nome próprio), regras do nome, foto no Storage (pasta, tipo, tamanho), contato de confiança, e-mail confirmado por código sem virar login |
| `repo.test.ts` | segredos versionados, chave secreta no app, variáveis `EXPO_PUBLIC_`, logs com dados pessoais |
| `run-all.ts` | ponto de entrada do diretório no Node 22 (carrega todos os arquivos) |
