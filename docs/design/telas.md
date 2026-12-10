# Click: Especificação de telas

> Usa os componentes e tokens de `design-system.md` / `tokens.json`. Wireframes em largura de celular (~360 dp); `[ Botão ]` = botão primário, `( texto )` = chip/secundário, `▸` = toque navega.

---

## 0. Mapa de navegação

```
                ┌──────────────────────────────┐
  1º acesso →   │ (a) Boas-vindas → Telefone →  │
                │     Código SMS                │
                └──────────────┬───────────────┘
                               ▼
                   (b) Escolha de papel
                               ▼
                   (c) Minha rotina ──────────────┐ (motorista: + carro e vagas)
                               ▼                  ▼
                   (d) Resultados de match    (h) Motorista: meu grupo
                               ▼
                   (e) Detalhe do grupo → Assinar (Pix/cartão) → Pronto
                               ▼
 ┌───────────────────────── Abas inferiores ─────────────────────────┐
 │  Hoje (f)                │  Grupos (d/e ou h)    │  Perfil (g)      │
 └───────────────────────────────────────────────────────────────────┘
```
- Ao abrir o app já cadastrado: **aba Hoje** direto (princípio dos 3 toques).
- **Grupos**: passageiro com grupo vê o detalhe do grupo (e); sem grupo vê os resultados de match (d). Motorista vê (h). Quem é "os dois" vê um seletor segmentado no topo: **Vou de carona | Vou dirigindo**.
- Onboarding (a→e) sem abas; barra de progresso fina (`primary`) no topo: 4 passos (Telefone, Papel, Rotina, Grupo).

---

## (a) Boas-vindas + login por telefone / código SMS

**Objetivo:** entrar em menos de 30 s. **Pergunta da tela:** "Qual é o seu celular?"

**Hierarquia:** 1) promessa do produto · 2) campo de telefone · 3) botão Continuar · 4) termos.

### a1. Boas-vindas
```
┌────────────────────────────────────┐
│                                    │
│            ◜◠◝ •                   │  símbolo 96 px
│            click                   │  logo
│                                    │
│   O caminho de todo dia,           │  h1
│   dividido com quem vai junto.     │
│                                    │
│   Vaga fixa no carro de quem faz   │  body, textMuted
│   o seu trajeto. Preço fechado     │
│   por mês.                         │
│                                    │
│  ╭──────────────────────────────╮  │
│  │ 🌱 Menos carros, mais tempo  │  │  Badge de impacto (opcional)
│  ╰──────────────────────────────╯  │
│                                    │
│ [        Começar                 ] │
│        ( Já tenho conta )          │  botão texto
└────────────────────────────────────┘
```

### a2. Telefone
```
┌────────────────────────────────────┐
│ ←                          ▬▭▭▭    │  progresso 1/4
│                                    │
│ Qual é o seu celular?              │  h2
│ Vamos mandar um código por SMS.    │  body muted
│                                    │
│ ┌──────┐ ┌───────────────────────┐ │
│ │🇧🇷 +55│ │ (48) 9 9999-9999      │ │  bodyLg, teclado numérico, máscara
│ └──────┘ └───────────────────────┘ │
│                                    │
│                                    │
│ Ao continuar, você aceita os       │  caption muted, links primary
│ Termos de uso e a Privacidade.     │
│ [        Continuar               ] │  desabilitado até 11 dígitos
└────────────────────────────────────┘
```

### a3. Código SMS
```
┌────────────────────────────────────┐
│ ←                          ▬▭▭▭    │
│ Digite o código                    │  h2
│ Enviamos para (48) 99999-9999.     │  body muted
│ ( Trocar número )                  │
│                                    │
│   ┌──┐ ┌──┐ ┌──┐ ┌──┐ ┌──┐ ┌──┐    │  6 caixas OTP, autofill de SMS
│   │ 4│ │ 7│ │ 1│ │  │ │  │ │  │    │
│   └──┘ └──┘ └──┘ └──┘ └──┘ └──┘    │
│                                    │
│   Reenviar código em 0:42          │  caption; vira link ao zerar
│                                    │
└────────────────────────────────────┘
```
- Valida sozinho ao completar 6 dígitos (sem botão). Sucesso → haptic + avança.
- **Erro:** caixas com borda `danger` + "Código incorreto. Confira o SMS ou peça outro." Após 5 tentativas: "Muitas tentativas. Tente de novo em 10 min."
- Carregando: spinner pequeno abaixo das caixas, "Conferindo…".
- (Fase 2) Verificação de selfie + documento entra depois do papel, antes da assinatura, nunca antes de mostrar valor.

---

## (b) Escolha de papel

**Pergunta:** "Como você quer usar o Click?" Uma escolha, editável depois no Perfil.

```
┌────────────────────────────────────┐
│ ←                          ▬▬▭▭    │
│ Como você quer usar o Click?       │  h2
│ Dá para mudar quando quiser.       │  body muted
│                                    │
│ ┌────────────────────────────────┐ │
│ │ 🧍  Vou de carona            ◉ │ │  card selecionável (radio)
│ │     Assino uma vaga fixa e     │ │  selecionado: borda 2px primary,
│ │     pago por mês.              │ │  fundo primarySoft
│ └────────────────────────────────┘ │
│ ┌────────────────────────────────┐ │
│ │ 🚗  Vou dirigindo            ○ │ │
│ │     Levo quem faz meu caminho  │ │
│ │     e divido os custos.        │ │
│ └────────────────────────────────┘ │
│ ┌────────────────────────────────┐ │
│ │ 🔁  Os dois                  ○ │ │
│ │     Alguns dias dirijo, outros │ │
│ │     vou de carona.             │ │
│ └────────────────────────────────┘ │
│                                    │
│ [        Continuar               ] │
└────────────────────────────────────┘
```
- Cards 100% largura, altura mínima 88, toque no card inteiro. `accessibilityRole="radio"`.
- Motorista / Os dois: na próxima tela aparece o bloco extra "Seu carro" (modelo, cor, placa, vagas: 1–4).

---

## (c) Minha rotina

**Pergunta:** "Qual é o seu caminho de todo dia?" **Hierarquia:** partida/destino → dias → horário de chegada.

```
┌────────────────────────────────────┐
│ ←                          ▬▬▬▭    │
│ Seu caminho de todo dia            │  h2
│                                    │
│ ┌────────────────────────────────┐ │
│ │ ●  Saindo de                   │ │  Campo de endereço duplo
│ │ ┊  Rua Lauro Linhares, 1200    │ │
│ │ ┊──────────────────────────────│ │
│ │ ■  Chegando em                 │ │
│ │    Sapiens Parque, Canasvieiras│ │
│ └────────────────────────────────┘ │
│                                    │
│ Quais dias?        ( Seg a Sex )   │  title + atalho
│ (Seg)(Ter)(Qua)(Qui)(Sex)(Sáb)(Dom)│  chips; seg–sex pré-selecionados
│                                    │
│ Quero chegar até                   │  title
│ ┌────────────────────────────────┐ │
│ │        08 : 00            ⌄    │ │  seletor de hora (passos de 5 min)
│ └────────────────────────────────┘ │
│ Aceito chegar até 15 min antes.    │  caption muted, ( Mudar )
│                                    │
│ ☐ Também quero voltar com o grupo  │  (fase 2: volta) desabilitado c/ "em breve"
│                                    │
│ [        Ver grupos              ] │
└────────────────────────────────────┘
```
- Endereço exato é privado: explicar com ⓘ "Só mostramos seu ponto de embarque, nunca seu endereço."
- **Motorista** vê ainda: "Saio de casa às" (horário) + "Seu carro" + "Até quantos minutos de desvio?" (chips 4 · 6 · **8** min).
- Validação: partida = destino → erro inline "Partida e destino precisam ser diferentes."; nenhum dia → botão desabilitado.
- "Ver grupos" → tela de carregamento com o símbolo animado: "Procurando quem passa perto de você…".

---

## (d) Resultados de match: Grupos Click

**Pergunta:** "Qual grupo combina com você?" **Hierarquia por card:** horário de passagem e preço → caminhada → desvio → vagas → motorista.

```
┌────────────────────────────────────┐
│ ←  Grupos para você                │  h2
│ Trindade → Sapiens · Seg a Sex 8h  │  caption muted ( Editar ▸ c )
│                                    │
│ 3 grupos encontrados               │  body muted
│ ┌────────────────────────────────┐ │
│ │ ⟪Melhor para você⟫             │ │  borda 2px primary
│ │ (◕) Ana S. ★4,9 ✓  · Onix prata│ │
│ │ Passa às 07:22    R$ 289/mês   │ │  h2 · h2 primary
│ │ 🚶 4 min (300 m) até o ponto   │ │
│ │ ⤳ 3 min de desvio · chega 07:52│ │
│ │ 👥 2 de 4 vagas livres         │ │
│ └────────────────────────────────┘ │
│ ┌────────────────────────────────┐ │
│ │ (◕) Bruno L. ★4,8 ✓ · HB20     │ │
│ │ Passa às 07:10    R$ 259/mês   │ │
│ │ 🚶 6 min (420 m) até o ponto   │ │  >400 m: texto warning "um pouco mais longe"
│ │ ⤳ 5 min de desvio · chega 07:45│ │
│ │ ⟪Última vaga⟫                  │ │  etiqueta warning
│ └────────────────────────────────┘ │
│ ┌────────────────────────────────┐ │
│ │ ...                            │ │
│ └────────────────────────────────┘ │
│ ─── Hoje │ Grupos │ Perfil ─────── │  (abas só depois do onboarding)
└────────────────────────────────────┘
```
- Ordem padrão = ordem do motor (desvio, caminhada, horário, nota). Filtro discreto no topo: (Mais barato) (Menos caminhada) (Chega mais cedo).
- Preço é sempre **fechado por mês**, nunca "a partir de".
- Toque no card ▸ (e).
- **Vazio:** estado "Ainda não tem um Click no seu caminho" + [Avise-me quando houver] + ( Convidar alguém ). Mostrar o mais próximo que existe: "O grupo mais perto passa a 900 m. Ver mesmo assim".
- **Carregando:** 3 skeletons de card. **Erro:** tela de erro com "Tentar de novo".

---

## (e) Detalhe do grupo + assinar pacote de 30 dias

**Pergunta:** "Quero essa vaga?" **Hierarquia:** mapa do trajeto → motorista (confiança) → horários → quem já está → preço e o que inclui → botão Assinar.

```
┌────────────────────────────────────┐
│ ←                            ⤴     │  compartilhar
│ ┌────────────────────────────────┐ │
│ │  mapa: rota primary,           │ │  altura 200, estático
│ │  🚶┄┄● seu ponto  ──── ■ destino│ │
│ └────────────────────────────────┘ │
│ (◕) Ana Souza          ★ 4,9 (86)  │  title
│     ✓ Identidade verificada        │  caption success
│     Onix prata · placa final 4B2   │
│                                    │
│ Seu trajeto                        │  title
│  ● 07:22  Ponto: R. Lauro Linhares │  timeline vertical
│  ┊        em frente ao nº 980      │
│  ┊        🚶 4 min da sua casa      │
│  ■ 07:52  Sapiens Parque           │
│                                    │
│ No carro  (◕)(◕) + você · 2 vagas  │  avatares dos passageiros (nome 1º)
│                                    │
│ ┌────────────────────────────────┐ │
│ │ Pacote de 30 dias   R$ 289/mês │ │  card primarySoft
│ │ 21 viagens · R$ 13,76 por dia  │ │
│ │ ✓ Vaga fixa  ✓ Preço fechado   │ │
│ │ ✓ Pago só pelo que acontecer   │ │
│ │ ( Regras de ausência e reembolso▸)│
│ └────────────────────────────────┘ │
│ 🌱 Com você, 3 carros a menos      │  badge impacto
│                                    │
│ Começa seg, 15/12                  │  caption
│ [     Assinar por R$ 289/mês     ] │  fixo no rodapé
└────────────────────────────────────┘
```

### e2. Pagamento (bottom sheet)
```
┌────────────────────────────────────┐
│ ▬                                  │
│ Como você quer pagar?              │  title
│ ◉ Pix          (renovação mensal)  │
│ ○ Cartão de crédito  •••• 4421     │
│ ( + Adicionar cartão )             │
│                                    │
│ Total hoje             R$ 289,00   │  bodyLg bold
│ Renova em 15/01. Cancele quando    │  caption muted
│ quiser, sem multa.                 │
│ [       Confirmar pagamento      ] │
└────────────────────────────────────┘
```
### e3. Pronto
Tela com símbolo animado (o ponto "encaixa" no arco), "Pronto! Sua vaga é sua." (h1), "Seu primeiro Click passa segunda, às 07:22, na R. Lauro Linhares, 980." e [Ver meu dia]. Botão secundário: ( Avisar alguém que vou de Click ).

- Estados: Pix aguardando ("Esperando o pagamento… a vaga fica reservada por 15 min", com QR e "Copiar código"); recusado (banner `danger` + trocar forma); grupo lotou nesse meio tempo ("Essa vaga acabou de ser preenchida. Veja grupos parecidos ▸").

---

## (f) Hoje: viagem do dia (aba padrão)

**Pergunta:** "Quando e onde meu Click passa?" **Hierarquia:** ETA → onde ir → PIN → quem vem → segurança.

```
┌────────────────────────────────────┐
│ ┌────────────────────────────────┐ │
│ │                                │ │
│ │   MAPA AO VIVO (60% da tela)   │ │  carro animado, rota primary,
│ │      🚗 ─────── ● ponto         │ │  você (pulso azul do sistema),
│ │              🚶┄┄               │ │  caminho a pé pontilhado
│ │                     (🛡) (⤴)   │ │  FABs: Segurança · Compartilhar
│ └────────────────────────────────┘ │
│ ╭────────────── ▬ ───────────────╮ │  bottom sheet (arrastável)
│ │ A Ana chega em                 │ │  body muted
│ │ 6 min · 07:22                  │ │  display (min) + h2 horário
│ │ ✓ No horário                   │ │  status success (ou ⚠ "4 min atrasada")
│ │                                │ │
│ │ ● R. Lauro Linhares, 980       │ │  ponto + caminhada
│ │   🚶 saia em 2 min (4 min a pé) │ │
│ │                                │ │
│ │ Seu PIN de embarque            │ │  caption
│ │ ┌──┐┌──┐┌──┐┌──┐               │ │
│ │ │ 4││ 7││ 1││ 9│               │ │  display tabular, fundo surfaceAlt
│ │ └──┘└──┘└──┘└──┘               │ │
│ │ (◕) Ana · Onix prata · 4B2     │ │  confere carro antes de entrar
│ │ ( 💬 Mensagem )  ( Não vou hoje )│ │
│ │ ╭ 🌱 3 carros a menos hoje ╮   │ │
│ ╰────────────────────────────────╯ │
│ ─── Hoje │ Grupos │ Perfil ─────── │
└────────────────────────────────────┘
```

**Estados do dia** (o sheet muda o título):
| Momento | Título | Destaque |
|---|---|---|
| Véspera / manhã cedo | "Seu Click de amanhã: 07:22" | ponto + ( Não vou ) |
| 30 min antes | "A Ana sai em 12 min" | horário de passagem |
| A caminho | "A Ana chega em 6 min" | ETA + PIN |
| Chegou ao ponto | "A Ana chegou! Mostre seu PIN" | PIN em tamanho máximo |
| Em viagem | "Chegando às 07:52" | destino, ( Compartilhar viagem ) |
| Concluída | "Chegou! Bom trabalho." | badge impacto + avaliar (👍/👎) |
| Sem viagem hoje | estado vazio "Hoje é dia de folga" | próximo Click |

**Segurança (sempre a 1 toque):**
- **🛡 Segurança** abre sheet: [Ligar 190] (botão `danger`, segurar 2 s para confirmar, com contagem visual), "Enviar minha localização para contatos de confiança", "Relatar problema".
- **⤴ Compartilhar viagem**: link ao vivo pelo menu nativo de compartilhar: "Estou indo de Click com Ana (Onix prata 4B2). Acompanhe: …".
- "Não vou hoje": confirmação com regra clara: "Avisando até 06:52 não conta como falta."
- Sem internet: PIN e ponto continuam visíveis (cache) + banner de conexão.

---

## (g) Perfil com impacto

**Pergunta:** "Quanto o Click já fez por mim e pela cidade?" **Hierarquia:** impacto → assinatura → conta/segurança.

```
┌────────────────────────────────────┐
│ Perfil                         ⚙   │  h2
│ (◕ 72) Mariana Costa               │  title
│        ★ 4,9 · ✓ verificada        │
│        Passageira desde set/2026   │
│                                    │
│ ┌────────────────────────────────┐ │  card primarySoft
│ │ Seu impacto                    │ │  title
│ │                                │ │
│ │   38          112        R$ 640│ │  display primary (3 colunas)
│ │ carros a    kg de CO₂  economi-│ │  caption muted
│ │ menos na rua  evitados   zados │ │
│ │                                │ │
│ │ Equivale a 5 árvores por ano.  │ │  body
│ │ ( Como calculamos ▸ )          │ │
│ └────────────────────────────────┘ │
│ ( Compartilhar meu impacto ⤴ )     │  gera imagem p/ redes
│                                    │
│ Minha assinatura                   │  title
│ ▸ Grupo da Ana · R$ 289/mês        │  lista com chevrons
│   Renova em 15/01                  │
│ ▸ Pagamento: Pix                   │
│ ▸ Minha rotina                     │
│                                    │
│ Segurança                          │
│ ▸ Contatos de confiança (2)        │
│ ▸ Verificação de identidade  ✓     │
│                                    │
│ Conta                              │
│ ▸ Como uso o Click: Os dois        │
│ ▸ Aparência: Automático            │
│ ▸ Ajuda · Termos · Privacidade     │
│ ( Sair )                           │  texto danger
│ ─── Hoje │ Grupos │ Perfil ─────── │
└────────────────────────────────────┘
```
- **Carros a menos** = viagens em que você ocupou um banco que estaria vazio (1 viagem = 1 carro a menos). **CO₂** = km compartilhados × fator de emissão médio. **Economia** = (custo estimado do trajeto de carro próprio ou por app) − valor pago. A fórmula fica em "Como calculamos".
- Motorista vê: "R$ recebidos este mês", "custos cobertos (%)", "pessoas levadas".
- Vazio (novo usuário): números em 0 com "Seu impacto começa no primeiro Click."

---

## (h) Motorista: meu grupo e rota do dia

**Pergunta:** "Quem eu pego hoje, onde e quando?" **Hierarquia:** próxima parada → sequência de paradas → ação Iniciar → grupo/ganhos.

### h1. Antes de sair (aba Grupos ou Hoje do motorista)
```
┌────────────────────────────────────┐
│ Meu grupo                          │  h2
│ Seg a Sex · chegar 08:00           │  caption muted
│ ┌────────────────────────────────┐ │
│ │ mapa: rota base (border) +     │ │  rota com desvio em primary
│ │ rota do dia (primary) + paradas│ │
│ └────────────────────────────────┘ │
│ Hoje: +6 min de desvio · 3 pessoas │  body · badge impacto
│                                    │
│ Rota do dia                        │  title
│  🏠 07:12  Sair de casa            │
│  ┊                                 │
│  ① 07:22  Mariana · R. Lauro L. 980│  avatar + nome 1º
│  ┊        ✓ confirmou              │  success
│  ② 07:27  João · Av. Madre Benv.   │
│  ┊        ✕ não vai hoje            │  textMuted, riscado
│  ③ 07:31  Paula · SC-401 km 3      │
│  ┊        ✓ confirmou              │
│  ■ 07:52  Sapiens Parque           │
│                                    │
│ Este mês: R$ 846 · 2 de 4 vagas    │  card surface ▸ detalhes
│ ( Convidar para vaga livre )       │
│ [       Iniciar rota             ] │
│ ─── Hoje │ Grupos │ Perfil ─────── │
└────────────────────────────────────┘
```

### h2. Em rota (modo direção: tela simplificada, letras grandes)
```
┌────────────────────────────────────┐
│  MAPA (75%) com rota e próxima     │
│  parada destacada         (🛡)     │
│                                    │
│ ╭──────────────────────────────╮   │
│ │ Próxima: Mariana  · 3 min    │   │  h2
│ │ R. Lauro Linhares, 980       │   │
│ │ [ Abrir no Waze / Maps ]     │   │  botão secundário (navegação externa)
│ │ [      Cheguei ao ponto     ]│   │  primário
│ ╰──────────────────────────────╯   │
└────────────────────────────────────┘
```
- "Cheguei ao ponto" → sheet **Confirmar embarque**: campo de 4 dígitos "Digite o PIN da Mariana" (teclado numérico grande). PIN certo → ✓ haptic + próxima parada. PIN errado → "PIN não confere. Confira se é a pessoa certa." Passageiro não apareceu em 3 min → ( Marcar ausência ) com confirmação.
- Mostrar só o essencial durante a direção; nenhum texto longo, sem digitação além do PIN (que é feito parado).
- Mudanças do dia (alguém avisou que não vai) chegam como notificação + rota recalculada: "João não vai hoje. Rota 2 min mais curta."
- **Vazio** (motorista sem passageiros ainda): "Seu carro está no app! Avisamos quando alguém do seu caminho assinar." + ( Convidar colegas ).

---

## Checklist rápido para implementação
- [ ] Toda tela com **um** botão primário, preso ao rodapé quando há rolagem.
- [ ] Horários, preço e PIN com `tabular-nums`.
- [ ] Segurança (🛡) e Compartilhar visíveis em Hoje e no modo direção.
- [ ] Estados vazio, carregando e erro implementados para (d), (f), (g) e (h).
- [ ] Testado com fonte 160% e com leitor de tela (VoiceOver/TalkBack).
- [ ] Tema claro e escuro trocando por `useColorScheme()` com `color` / `colorDark`.
