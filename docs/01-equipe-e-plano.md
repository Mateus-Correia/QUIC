# Click — Equipe, arquitetura e plano de execução

Documento do líder técnico. Toda decisão aqui pode ser revista, mas só por escrito neste arquivo.

## 1. Decisões de arquitetura

| Camada | Escolha | Por quê |
|---|---|---|
| App (Android + iOS) | **Expo (React Native) + TypeScript + Expo Router** | Um código só para as duas lojas; instalação simples (lojas oficiais); atualização OTA via EAS Update; builds na nuvem (EAS Build) sem precisar de Mac. |
| Backend | **Supabase** (Postgres + **PostGIS**, Auth por SMS, Realtime, Edge Functions) | Banco geoespacial de verdade para rotas e pontos; tempo real para "carro chegando"; escala gerenciada; sai barato no começo. Migrável para Postgres próprio se crescer. |
| Rotas e mapas | **OSRM/Valhalla** (self-host, OpenStreetMap) para cálculo de desvio em lote; **Google Routes API** opcional para ETA com trânsito | Matching exige milhares de cálculos de desvio — custo por chamada do Google inviabiliza; OSRM resolve isso em ms. |
| Mapa no app | `react-native-maps` (Google no Android, Apple Maps no iOS) | Nativo, leve, sem custo por carregamento no iOS. |
| Pagamentos | **Pix + cartão recorrente com split** (Asaas ou Pagar.me — decidir na Fase 2) | Repasse automático ao motorista, custódia até a viagem acontecer, nota/recibo. |
| Notificações | Expo Notifications (FCM/APNs) | Um SDK para as duas plataformas. |
| Observabilidade | Sentry + EAS Observe | Crashes e performance desde o dia 1. |

### Módulos do sistema
```
app/                  Expo (telas, design system, estado)
backend/
  supabase/migrations SQL (PostGIS, RLS)
  matching/           Motor de match e rota com desvio mínimo (TypeScript, testável sem rede)
  functions/          Edge Functions (assinar pacote, check-in, repasse)
brand/                Logo, ícones, splash
docs/                 Produto, design, segurança, marketing, QA
```

### O coração: matching com desvio mínimo
1. Cada motorista tem uma **rota base** (casa → trabalho).
2. Para cada passageiro, buscar motoristas cuja rota passa a ≤ 2 km do embarque e do destino (PostGIS, índice espacial).
3. Para os candidatos, calcular a **inserção de menor custo** do par (embarque, desembarque) na sequência de paradas atual — custo = minutos extras do motorista.
4. Rejeitar se: desvio total do motorista > 8 min, tempo extra de qualquer passageiro já no grupo > 5 min, carro cheio, janela de horário incompatível.
5. Ordenar por: desvio, caminhada até o ponto, compatibilidade de horário, avaliação.
6. Ao fechar o grupo, **reotimizar a ordem das paradas** (problema de roteamento com coleta/entrega, pequeno o bastante — ≤ 4 passageiros — para busca exaustiva).

### Preço (rateio) — revisado após análise regulatória
`cota mensal do passageiro = custo/km × km compartilhados × dias ÷ (passageiros + 1)` **+ taxa Click (15%) cobrada à parte do passageiro**
- O "+1" é o motorista pagando a parte dele: **o motorista nunca lucra**, só divide custo — é o que sustenta a tese de carona com rateio (modelo BlaBlaCar) e afasta a de transporte remunerado (Lei 12.587/2012, art. 4º, X).
- Teto público de **R$ 0,90/km** (custo estimado ~R$ 0,78/km), sem preço dinâmico, motorista não define preço.
- Repasse por viagem realizada (confirmada pelo PIN), via intermediadora autorizada pelo Banco Central com subconta do motorista — o Click nunca custodia o dinheiro.
- Detalhes e riscos: `docs/seguranca/regulatorio.md`. Teste da Fase 1 **sem cobrança** pelo app até o parecer jurídico.

### Decisões pendentes do dono
1. **Nome:** "Click" tem conflito nas lojas (Click Mobilidade, Click Vai, ClickBus na classe 39). Marketing recomenda **"Clicarona"** (ou "Click Carona"). Ver `docs/marketing/marca.md`.
2. **Regras de negócio:** carência de renovação, tolerância de atraso/ausência, reembolso proporcional, direito de arrependimento (CDC art. 49), feriados — `docs/qa/casos-criticos.md` marca como "(a confirmar)".
3. **Gateway de pagamento** (Asaas, Pagar.me ou outro com split e subconta) — Fase 2.
4. **Desvio máximo × paradas:** o motor conta 1 min parado em cada embarque e desembarque dentro do limite de 8 min de desvio. Cada passageiro custa 2 min só de paradas, então um carro de 4 lugares nunca lota (4 × 2 = 8 min). Opções: não contar as paradas no limite, subir o limite conforme o número de passageiros (ex.: 8 min + 2 por passageiro) ou manter. Ver `backend/matching/match.ts` (`maxDriverDetourMinutes`, `dwellMinutes`).

## 2. A equipe

| Papel | Responsável | Entregáveis | Pasta |
|---|---|---|---|
| **Líder técnico / PM** | Claude (principal) | Visão, arquitetura, plano, integração, app base | `docs/00-01`, `app/` |
| **Design de produto (UX/UI)** | agente `design` | Design system, tokens, fluxos, wireframes das telas, logo e ícone | `docs/design/`, `brand/` |
| **Marketing e marca** | agente `marketing` | Posicionamento, nome/marca, persona, go-to-market Floripa, conteúdo de lançamento, App Store/Play | `docs/marketing/` |
| **Segurança, privacidade e regulatório** | agente `seguranca` | Modelo de ameaças, LGPD, segurança do passageiro, antifraude, análise legal da carona paga | `docs/seguranca/` |
| **Backend e algoritmo** | agente `backend` | Modelo de dados PostGIS + RLS, motor de matching com testes, especificação de APIs | `backend/`, `docs/backend/` |
| **Qualidade (QA)** | agente `qa` | Estratégia de testes, casos críticos, critérios de aceite, checklist de release | `docs/qa/` |

Regra da casa: cada um só escreve na sua pasta. Integração é do líder.

## 3. Roadmap

| Fase | Duração | Resultado |
|---|---|---|
| **0 — Fundação** | sem. 1–2 | Este plano, design system, app navegável com dados simulados, motor de matching testado. |
| **1 — MVP fechado** | sem. 3–8 | Login SMS, cadastro de rotina, match real (Supabase + OSRM), grupo, viagem do dia com mapa ao vivo e PIN. Teste com 30–50 pessoas em Florianópolis (um bairro → um polo de empregos). |
| **2 — Pagamentos e confiança** | sem. 9–12 | Assinatura mensal com split, verificação de identidade, avaliações, central de segurança. Beta público nas lojas. |
| **3 — Escala** | mês 4+ | Plano corporativo (empresas/universidades), novas cidades, programa de indicação, painel de impacto. |

## 4. Ferramentas de desenvolvimento
- **Graphify** (skill `/graphify`): grafo de conhecimento do projeto para memória entre sessões. Rodar `/graphify .` na pasta do projeto depois de cada marco.
- **Skills Expo** (plugin `expo`): `expo-router`, `expo-design-system`, `expo-ui`, `expo-native-ui`, `expo-animation`, `eas-app-stores`, `eas-update`, `eas-workflows` — guias oficiais para front-end, build e publicação.
