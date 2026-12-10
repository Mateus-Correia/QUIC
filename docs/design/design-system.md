# Click: Design System

> Fonte da verdade dos valores: `docs/design/tokens.json`. Este documento explica **como e por que** usar cada um.
> Diretriz do dono: **intuitivo, simples, minimalista, que passe conforto e facilidade.**

---

## 1. Princípios visuais

1. **Uma coisa por tela.** Cada tela tem uma pergunta principal e **um único botão primário**. O resto é secundário ou fica escondido.
2. **Calma, não urgência.** Click é rotina, não corrida: nada de vermelho piscando, contador regressivo ou preço "subindo". Usamos verde-petróleo calmo, muito espaço em branco e cantos arredondados.
3. **O dado que importa, grande.** Horário de passagem, PIN e preço/mês aparecem em tamanho `display`/`h1`. O resto fica em `body`/`caption`.
4. **Confiança à vista.** Foto, nome, nota e selo "verificado" sempre perto de quem você vai encontrar. Segurança (compartilhar, emergência) fica a no máximo **1 toque** na tela Hoje.
5. **Polegar primeiro.** Ações principais no terço inferior da tela, alvos de toque com no mínimo 48×48 dp.
6. **3 toques até o Click do dia.** Abrir o app → aba Hoje (padrão) → tudo visível. Sem menus aninhados.
7. **Impacto discreto, mas constante.** O Badge de impacto (carros a menos, CO₂) aparece nos resumos para reforçar o "porquê" sem virar propaganda.

---

## 2. Paleta

### Tema claro (`color`)
| Token | Hex | Uso | Contraste |
|---|---|---|---|
| `primary` | `#0B6E5E` | Botão primário, links, ícone da aba ativa, rota no mapa | 6,2:1 sobre branco |
| `primaryPressed` | `#085548` | Estado pressionado do primário | 8,7:1 |
| `primarySoft` | `#E3F2EE` | Fundo de chip selecionado, destaque de card, banner informativo | texto primary sobre ele: 5,3:1 |
| `onPrimary` | `#FFFFFF` | Texto e ícone sobre `primary` | 6,2:1 |
| `bg` | `#F7F8F6` | Fundo das telas (off-white levemente quente) | |
| `surface` | `#FFFFFF` | Cards, folhas (bottom sheets), campos | |
| `surfaceAlt` | `#EEF1EF` | Campos desabilitados, linhas alternadas, skeleton | |
| `text` | `#1C2321` | Texto principal (quase preto esverdeado, menos duro que #000) | 15:1 sobre `bg` |
| `textMuted` | `#5C6764` | Legendas, metadados, placeholders | 5,5:1 sobre `bg`; 5,2:1 sobre `surfaceAlt` |
| `border` | `#DCE2DF` | Divisórias e contorno de card/campo (decorativo) | |
| `success` | `#1B7F45` | Confirmado, embarcou, pago | 5,0:1 |
| `warning` | `#9A5800` | Atraso, última vaga, renovação próxima | 5,6:1 |
| `danger` | `#C0362F` | Erro, cancelamento, botão de emergência | 5,2:1 |
| `accent` | `#FFC15E` | **Só preenchimento**: ponto do logo, Badge de impacto, destaque de "novo". Texto sobre accent é sempre `text` (9,9:1). **Nunca** usar accent como cor de texto sobre claro. | |

### Tema escuro (`colorDark`)
| Token | Hex | Observação |
|---|---|---|
| `primary` | `#46D1B2` | Verde-água luminoso; 8,6:1 sobre `surface` |
| `primaryPressed` | `#2FB596` | |
| `primarySoft` | `#12332C` | primary sobre ele: 7,2:1 |
| `onPrimary` | `#0B1A16` | Texto escuro sobre o botão claro (9,4:1) |
| `bg` / `surface` / `surfaceAlt` | `#0F1513` / `#182120` / `#222D2A` | Profundidade por luminosidade, não por sombra |
| `text` / `textMuted` | `#E8EEEC` / `#9AA6A2` | 14:1 / 5,6:1 (sobre `surfaceAlt`) |
| `border` | `#2C3835` | |
| `success` / `warning` / `danger` | `#5FD68E` / `#FFB547` / `#FF8A80` | Todos ≥ 7:1 sobre `surface` |
| `accent` | `#FFC15E` | Igual ao claro (é cor de marca) |

### Por que verde-petróleo + âmbar
- **Verde-petróleo (`#0B6E5E`)** passa calma, confiança e sustentabilidade (menos carros, menos CO₂) sem cair no verde-limão "eco" genérico. Fica longe do preto da Uber, do amarelo da 99, do azul-claro da BlaBlaCar e do ciano do Waze.
- **Âmbar (`#FFC15E`)** é o "sol da manhã": calor humano, o ponto do passageiro no logo, o toque de alegria nos números de impacto. Usado com parcimônia: **no máximo um elemento âmbar por tela**.
- Neutros com leve tom verde deixam a interface coesa e menos "hospitalar" que o cinza puro.

---

## 3. Tipografia

**Plus Jakarta Sans** (`@expo-google-fonts/plus-jakarta-sans`): sem serifa geométrica e humanista, com formas abertas e amigáveis e números muito legíveis (bom para horário, PIN e preço).

```ts
import { useFonts, PlusJakartaSans_400Regular, PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans';
```
| Token | Tamanho | Peso | Altura de linha | Uso |
|---|---|---|---|---|
| `display` | 40 | Bold | 48 | Horário de passagem, PIN, número de impacto |
| `h1` | 30 | Bold | 38 | Título de tela de onboarding |
| `h2` | 24 | Bold | 32 | Título de tela interna, preço no card |
| `title` | 20 | Bold | 28 | Título de card/seção |
| `bodyLg` | 18 | Regular | 26 | Texto de destaque, campos de formulário |
| `body` | 16 | Regular | 24 | Texto padrão (nunca menor para conteúdo lido) |
| `caption` | 12 | Regular | 16 | Metadados, rótulos de aba, legendas |

Regras:
- Altura de linha ≈ 1,2× (títulos) e 1,5× (texto). Usar `fontVariant: ['tabular-nums']` em horários, preços e PIN.
- Só dois pesos (Regular e Bold). Hierarquia por tamanho e cor (`text` vs `textMuted`), não por mais pesos.
- Respeitar o tamanho de fonte do sistema (`allowFontScaling`), com limite `maxFontSizeMultiplier={1.6}` em títulos `display`.

---

## 4. Espaço, raio e sombra

- **Espaço** (grade de 4/8): `xs 4 · sm 8 · md 16 · lg 24 · xl 32 · xxl 48`. Margem lateral de tela = `lg` (24). Espaço entre cards = `md`. Padding interno de card = `md`–`lg`.
- **Raio**: `sm 8` (chips pequenos, campos de PIN), `md 14` (campos, botões), `lg 22` (cards, bottom sheet), `pill 999` (chips, badges, botão flutuante).
- **Sombra** `card`: preto, opacidade 0,06, raio 12, offsetY 4, `elevation` 2. Só em cards sobre `bg` e na barra inferior. No tema escuro, **sem sombra**: usar `surface` mais claro que `bg`.

---

## 5. Componentes

### 5.1 Botão primário
```
┌──────────────────────────────────┐
│          Assinar por R$ 289      │   altura 56 · raio md · largura total
└──────────────────────────────────┘
```
- Fundo `primary`, texto `onPrimary` `bodyLg` Bold, centralizado. Ícone opcional à esquerda (20 px).
- Estados: **pressionado** `primaryPressed` + escala 0,98; **desabilitado** `surfaceAlt` com texto `textMuted`; **carregando** spinner `onPrimary` no lugar do texto, largura mantida; **perigo** fundo `danger` (só para Emergência e Cancelar assinatura).
- Um por tela, preso ao rodapé (acima da área segura) quando a tela rola.
- Texto = verbo + objeto ("Ver grupos", "Confirmar rotina"). Nunca "OK" ou "Enviar".

### 5.2 Botão secundário
- **Contorno**: fundo transparente, borda 1,5 px `primary`, texto `primary`, altura 56.
- **Texto (terciário)**: só texto `primary` Bold, altura mínima 48, para "Agora não", "Editar", "Ver detalhes".

### 5.3 Card de grupo / match
```
┌────────────────────────────────────────────┐
│ (foto) Ana Souza  ★ 4,9 · ✓ verificada     │
│        Onix prata · 2 vagas                 │
│                                             │
│  Passa às  07:22        R$ 289 /mês         │
│  🚶 4 min (300 m) até o ponto               │
│  ⤳ desvio de 3 min para a Ana               │
│ ───────────────────────────────────────────│
│  Seg Ter Qua Qui Sex · chega 07:52          │
└────────────────────────────────────────────┘
```
- `surface`, raio `lg`, padding `md`, sombra `card`. Toque no card inteiro abre o detalhe.
- Linha 1: avatar 48 px, nome `title`, nota e selo em `caption`.
- Linha principal: horário de passagem em `h2` Bold (à esquerda) e preço/mês em `h2` Bold `primary` (à direita).
- Metadados em `body` `textMuted` com ícones de 16 px: caminhada, desvio, vagas.
- **Melhor match** ganha borda 2 px `primary` + etiqueta pill `primarySoft` "Melhor para você".
- "Última vaga" vira etiqueta `warning`. Grupo cheio não aparece na lista.

### 5.4 Chip de dia da semana
```
 (Seg) (Ter) (Qua) (Qui) (Sex)  ( Sáb ) ( Dom )
  ███   ███   ███   ███   ███    ░░░░░   ░░░░░
```
- Pill, altura 44, largura mínima 48, texto `body` Bold.
- **Selecionado**: fundo `primary`, texto `onPrimary`. **Não selecionado**: fundo `surface`, borda `border`, texto `text`.
- Atalhos acima: "Seg a Sex" · "Todos os dias".
- Acessibilidade: `accessibilityRole="checkbox"`, `accessibilityState={{checked}}`, rótulo por extenso ("Segunda-feira").

### 5.5 Campo de endereço
```
┌────────────────────────────────────────────┐
│ ●  Saindo de                                │
│    Rua Lauro Linhares, 1200 – Trindade   ✕  │
├────────────────────────────────────────────┤
│ ■  Chegando em                              │
│    Busque o endereço do trabalho            │
└────────────────────────────────────────────┘
```
- Dupla empilhada (partida/destino) num card com linha pontilhada vertical ligando os marcadores (● origem `primary`, ■ destino `text`): a mesma ideia de trajeto do logo.
- Rótulo `caption` `textMuted` sempre visível acima do valor (nunca só placeholder).
- Ao tocar, abre busca em tela cheia: campo com foco, "Usar minha localização" como 1ª opção, depois "Casa"/"Trabalho" salvos e sugestões.
- Erro ("Não encontramos esse endereço") em `caption` `danger` abaixo, com ícone.

### 5.6 Barra de navegação inferior (3 abas)
```
┌──────────────┬──────────────┬──────────────┐
│     ◉        │     ◎◎       │     ◯        │
│    Hoje      │   Grupos     │   Perfil     │
└──────────────┴──────────────┴──────────────┘
```
- Abas: **Hoje** (padrão ao abrir), **Grupos**, **Perfil**. Ícones de traço 24 px e rótulo `caption` sempre visível.
- Ativa: ícone preenchido + rótulo `primary` Bold. Inativa: `textMuted`.
- Fundo `surface`, borda superior `border`, altura 64 + área segura.
- Badge numérico (pill `danger`, 16 px) só para ações pendentes (ex.: pagamento falhou), nunca para marketing.

### 5.7 Badge de impacto
```
╭──────────────────────────────────────╮
│ 🌱  3 carros a menos na rua hoje     │
╰──────────────────────────────────────╯
```
- Pill com fundo `accent`, texto `text` `body` Bold, ícone folha/carro 18 px.
- Versão **grande** (Perfil): card `primarySoft` com 3 colunas de números `display` `primary` (carros tirados da rua · kg de CO₂ evitados · R$ economizados) e legenda `caption`.
- Sempre com número real e unidade. Toque abre "Como calculamos" (transparência).

### 5.8 Outros componentes de apoio
- **Campo de código (OTP/PIN)**: 6 caixas (código SMS) ou 4 (PIN), 56×64, raio `sm`, `h2` tabular. Colar preenche tudo; `textContentType="oneTimeCode"` / `autoComplete="sms-otp"`.
- **Bottom sheet**: `surface`, raio `lg` no topo, alça 36×4 `border`. Usada no Hoje sobre o mapa.
- **Banner**: faixa `primarySoft` (info), `warning` com 12% de opacidade (aviso), `danger` com 12% (erro), com ícone e uma ação de texto.
- **Avatar**: círculo 40/48/72; sem foto, iniciais sobre `primarySoft` em `primary`.

---

## 6. Estados

### Vazio
Ilustração simples (o símbolo do Click em linha, 96 px, `border`) + título `title` + frase `body` `textMuted` + **uma** ação.
| Contexto | Título | Texto | Ação |
|---|---|---|---|
| Sem match | Ainda não tem um Click no seu caminho | Avisamos assim que um motorista da sua região entrar. Quem indica, acelera. | Convidar alguém |
| Hoje sem viagem | Hoje é dia de folga | Seu próximo Click é amanhã, às 07:22. | Ver meu grupo |
| Sem grupo | Você ainda não tem um grupo | Conte sua rotina e a gente encontra quem faz o mesmo caminho. | Encontrar grupo |

### Carregando
- **Skeleton** (blocos `surfaceAlt` com brilho suave de 1,2 s) no formato do conteúdo final: cards de match, bottom sheet do Hoje.
- Busca de match pode levar alguns segundos: mostrar o símbolo animado (o ponto "clicando" no arco, loop de 1,2 s) + frase "Procurando quem passa perto de você…".
- Nunca bloquear a tela inteira com spinner modal para ações de menos de 1 s.
- Respeitar "Reduzir movimento": trocar animações por fade.

### Erro
- **Inline** (campo): texto `danger` em `caption` abaixo do campo, borda `danger`.
- **Tela**: ícone, "Algo não saiu como esperado", explicação humana do que aconteceu e **o que fazer**, botão "Tentar de novo".
- **Sem internet**: banner fixo no topo "Sem conexão. Mostrando as últimas informações salvas." (PIN e dados do dia ficam em cache).
- **Pagamento recusado**: banner `danger` no Hoje e no Perfil + ação "Atualizar pagamento". Nunca derrubar a vaga sem aviso prévio de 48 h.

---

## 7. Acessibilidade

- Contraste: texto ≥ 4,5:1 (AA) em todos os pares de tokens acima; elementos gráficos ≥ 3:1.
- Alvos de toque ≥ 48×48 dp, com 8 dp entre alvos.
- **Cor nunca sozinha**: status sempre com ícone + texto (ex.: ✓ "Embarcou", ⚠ "Atrasado 4 min").
- Leitores de tela: todo ícone-botão com `accessibilityLabel` ("Compartilhar viagem", "Emergência, ligar 190"). Card de match lido como frase única: "Ana Souza, nota 4,9, passa às 7 e 22, 4 minutos de caminhada, 289 reais por mês, 2 vagas".
- Fonte dinâmica até 160% sem cortar texto: cards crescem na vertical, nada de altura fixa com texto.
- Mapa nunca é a única fonte de informação: ETA e endereço do ponto também em texto.
- PIN lido dígito a dígito ("4, 7, 1, 9").
- Tema escuro automático (segue o sistema) com troca manual no Perfil.
- Haptics leves (`impactLight`) na confirmação de PIN, assinatura e seleção de chip.

---

## 8. Microcopy e tom de voz

**Personalidade:** um vizinho prestativo que faz o mesmo caminho que você. **Caloroso, direto, tranquilo.**

| Faça | Evite |
|---|---|
| Frases curtas, voz ativa, "você" | Jargão ("matching", "pool", "algoritmo") |
| Números concretos ("passa às 07:22", "4 min a pé") | Vago ("em breve", "perto") |
| Dizer o próximo passo em todo erro | "Erro 500", "Falha na requisição" |
| Chamar pessoas pelo primeiro nome ("A Ana chega em 3 min") | "O motorista", "O usuário" |
| "Grupo Click", "seu Click", "vaga" | "Corrida", "tarifa", "passageiro nº 3" |
| Celebrar com moderação ("Pronto! Sua vaga é sua.") | Exclamações em excesso, emojis no meio de frases |

Vocabulário padrão:
- **Click**: a viagem do dia ("Seu Click passa em 10 min").
- **Grupo Click**: motorista + passageiros com vaga fixa no mês.
- **Ponto**: onde você embarca. **Desvio**: minutos extras do motorista.
- **Pacote de 30 dias**: a assinatura. Preço sempre "R$ X/mês", sem centavos quando inteiros.
- **PIN de embarque**: os 4 dígitos que o passageiro mostra ao motorista.

Exemplos:
- Notificação: "Seu Click passa em 10 min. A Ana está a 2,1 km do ponto."
- Confirmação: "Pronto! Sua vaga no grupo da Ana começa segunda, 07:22."
- Ausência: "Não vai hoje? Avise até 06:52 para não contar como falta."
- Emergência: "Precisa de ajuda? Ligamos para o 190 e enviamos sua localização para seus contatos."
