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
Abra no celular com o app **Expo Go** (QR code), ou aperte `w` para a versão web. Os dados ainda são simulados (Fase 0): qualquer celular e qualquer código de 6 dígitos entram.

## Testes do motor de matching

```powershell
node --experimental-strip-types --test backend/matching/test/
```

## Publicar nas lojas (quando chegar a hora)

```powershell
cd app
npx eas-cli@latest build --platform all
```
Requer conta Expo, conta Apple Developer e Google Play Console. Ver `docs/qa/checklist-release.md`.

## Memória do projeto

A skill **Graphify** está instalada. No Claude Code, rode `/graphify .` na pasta do projeto para gerar o grafo de conhecimento (`graphify-out/`).
