# Marca Click

## Conceito do símbolo: "a rota que se fecha"

O símbolo é um **arco grosso de 270°** (um "C" de *click*) com o quarto superior direito aberto e um **ponto âmbar encaixado na abertura**.

- **O arco é a rota diária** do motorista: o trajeto que ele já faz, com pontas arredondadas, macio e contínuo.
- **O ponto é o passageiro.** Ele entra no espaço que sobrava e completa o círculo. É o "click" de encaixe: com ele, a rota fica cheia e o carro deixa de rodar vazio.
- O conjunto também lembra um **pino de embarque se aproximando** e um ciclo que se repete todo dia, como a rotina.

O desenho usa só formas geométricas (um arco e um círculo), por isso continua legível em 48 px. Não usa quadrado preto, pino de mapa, balão nem seta, para não lembrar Uber, 99, BlaBlaCar ou Waze.

### Geometria (caixa 100×100)
| Elemento | Valor |
|---|---|
| Arco | centro (50, 50), raio 30, traço 14, pontas redondas, de 0° (3h) a 270° (12h) no sentido horário |
| Ponto | raio 9, centro no ângulo −45° (≈ 71,2 / 28,8) |
| Folga ponto ↔ pontas do arco | ≈ 7 unidades: **não diminuir**, é ela que mantém a leitura em tamanho pequeno |

### Cores
| Uso | Arco | Ponto | Fundo |
|---|---|---|---|
| Padrão (fundo claro) | `#0B6E5E` (primary) | `#FFC15E` (accent) | claro / transparente |
| Invertido (fundo primary) | `#FFFFFF` | `#FFC15E` | `#0B6E5E` |
| Monocromático | uma cor só, com o ponto na mesma cor | | |

O âmbar sobre o verde tem contraste de 3,8:1 (passa no mínimo de 3:1 para elementos gráficos).

## Logotipo
`logo.svg` = símbolo + palavra **click** em minúsculas, desenhada com traços geométricos de espessura uniforme e pontas redondas, sem depender de fonte instalada. Os dois "c" repetem o arco do símbolo. O pingo do "i" usa o verde primary e ecoa o ponto de encaixe.
- Área de respiro: no mínimo a altura do ponto (≈ 18% da altura do símbolo) em todos os lados.
- Tamanho mínimo: símbolo com 16 px; logo completo com 80 px de largura.
- Não fazer: girar o símbolo, mudar a posição do ponto, aplicar gradiente ou sombra, contornar.

## Arquivos
| Arquivo | Tamanho | Uso |
|---|---|---|
| `logo.svg` | vetorial | Site, materiais, tela de boas-vindas |
| `symbol.svg` | vetorial | Avatares, marca d'água, loading |
| `icon.png` | 1024×1024, fundo sólido `#0B6E5E` | `expo.icon` (iOS e padrão) |
| `adaptive-icon.png` | 1024×1024, transparente, símbolo branco dentro da área segura de 66% | `android.adaptiveIcon.foregroundImage` |
| `splash-icon.png` | 512×512, transparente, símbolo verde (~470 px) | plugin `expo-splash-screen` |
| `favicon.png` | 48×48 | `web.favicon` |
| `gerar_marca.py` | | Gera todos os arquivos acima a partir da mesma geometria: `python brand/gerar_marca.py` |

### Sugestão de `app.json` (o líder integra)
```json
{
  "expo": {
    "icon": "./assets/brand/icon.png",
    "android": {
      "adaptiveIcon": { "foregroundImage": "./assets/brand/adaptive-icon.png", "backgroundColor": "#0B6E5E" }
    },
    "web": { "favicon": "./assets/brand/favicon.png" },
    "plugins": [
      ["expo-splash-screen", {
        "image": "./assets/brand/splash-icon.png",
        "imageWidth": 160,
        "resizeMode": "contain",
        "backgroundColor": "#F7F8F6",
        "dark": { "image": "./assets/brand/splash-icon.png", "backgroundColor": "#0F1513" }
      }]
    ]
  }
}
```
O foreground do ícone adaptativo é branco e precisa de `backgroundColor` `#0B6E5E`. No tema escuro o splash usa o mesmo símbolo verde sobre `#0F1513`. Se quiserem mais destaque, dá para gerar uma variante com arco `#46D1B2`.
