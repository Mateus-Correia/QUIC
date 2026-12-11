# Click

Carona recorrente por assinatura mensal: o trajeto que você faz todo dia (casa → trabalho/faculdade), dividido com quem já vai pelo mesmo caminho. Mistura de Uber (trajeto urbano, rota pelo app) com BlaBlaCar (divisão de custo). Lançamento em Florianópolis.

## Estrutura

| Pasta | O que tem | Dono |
|---|---|---|
| `app/` | App Expo (React Native + TypeScript + Expo Router) — Android, iOS e web | Líder |
| `backend/` | Motor de matching (TypeScript, testes `node:test`) e migrações Supabase/PostGIS com RLS | Backend |
| `brand/` | Logo, símbolo e ícones (+ `gerar_marca.py` para regerar) | Design |
| `docs/00-visao-do-produto.md` | Problema, solução, fluxo, métricas | Líder |
| `docs/01-equipe-e-plano.md` | Arquitetura, equipe, roadmap, preço, decisões pendentes | Líder |
| `docs/design/` | Design system, tokens, especificação das telas | Design |
| `docs/marketing/` | Marca, mercado de Floripa, go-to-market, textos das lojas | Marketing |
| `docs/seguranca/` | Regulatório, LGPD, segurança do usuário, ameaças, checklist | Segurança |
| `docs/backend/` | Arquitetura do backend e contrato das APIs | Backend |
| `docs/qa/` | Estratégia de testes, casos críticos, fluxos Maestro, checklist de release | QA |

## Rodar o app

```powershell
cd app
npm install
npx expo start
```
Abra no celular com o app **Expo Go** (QR code), ou aperte `w` para a versão web. Sem `app/.env.local` o app usa dados simulados (Fase 0): qualquer celular e qualquer código de 6 dígitos entram.

## Backend local (Supabase)

Precisa do **Docker Desktop** aberto.

```powershell
cd backend
npx supabase start
```
Na primeira vez baixa as imagens (alguns minutos). Aplica `backend/supabase/migrations/` e o `seed.sql` (4 motoristas em Florianópolis). O comando mostra a URL da API e a chave **publishable**. Copie `app/.env.example` para `app/.env.local` e cole os valores. Reinicie o `npx expo start`.

- **Login de teste:** celular `(48) 99111-1111` ou `(48) 99222-2222`, código `123456`. Nenhum SMS é enviado. Os motoristas do seed entram com `(48) 99000-0001` a `0004`.
- **Painel do banco (Studio):** http://127.0.0.1:54323
- **Recriar o banco do zero:** `npx supabase db reset`
- **Parar:** `npx supabase stop`

## Testes do motor de matching

```powershell
node --experimental-strip-types --test backend/matching/test/
```

## Ferramentas Python (ambiente virtual)

O app e o backend não usam Python. Só as ferramentas de apoio usam: `brand/gerar_marca.py` (ícones e logo) e o Graphify (grafo do projeto em `graphify-out/`). Elas ficam isoladas num ambiente virtual na raiz, fora do Python global:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
```

- **Gerar a marca:** `.\.venv\Scripts\python.exe brand\gerar_marca.py` (depois copie os PNGs para `app/assets/brand/`).
- **Consultar o grafo:** `.\.venv\Scripts\graphify.exe query "pergunta"`.
- `.venv/` e `graphify-out/` não vão para o git.

## Publicar nas lojas (quando chegar a hora)

```powershell
cd app
npx eas-cli@latest build --platform all
```
Requer conta Expo, conta Apple Developer e Google Play Console. Ver `docs/qa/checklist-release.md`.

## Memória do projeto

A skill **Graphify** está instalada. No Claude Code, rode `/graphify .` na pasta do projeto para gerar o grafo de conhecimento (`graphify-out/`).
