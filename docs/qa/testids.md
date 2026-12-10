# Click — Convenção de testIDs

Contrato entre o app (`app/`) e os testes E2E (`docs/qa/maestro/`) e de componentes (React Native Testing Library).
**Mudar um testID quebra os testes**: qualquer renomeação precisa ser feita nos dois lados no mesmo PR.

## Regras

1. Formato `tela-elemento` em kebab-case, só ASCII minúsculo, sem acento.
2. testID é estável e **não depende de texto, idioma ou dados** (exceto o índice `<n>` de listas e o dia `<dia>`).
3. No React Native, `testID` vira `resource-id` no Android e `accessibilityIdentifier` no iOS — é isso que o Maestro lê com `id:`.
4. Coloque o testID no elemento **tocável** (o `Pressable`/`TextInput`), não no `View` de fora. Em componentes do design system, repasse a prop `testID` até o nativo.
5. testID não substitui acessibilidade: todo elemento com testID tocável também precisa de `accessibilityLabel` e `accessibilityRole` (ver `estrategia.md`, seção Acessibilidade).
6. Em listas, o índice `<n>` começa em **0** e segue a ordem visual (o primeiro card no topo é `match-card-0`).

## Lista oficial

| testID | Tela | Elemento | Tipo esperado |
|---|---|---|---|
| `welcome-start` | Boas-vindas | Botão "Começar" | Pressable |
| `phone-input` | Login por telefone | Campo do número (com DDD) | TextInput (`keyboardType="phone-pad"`) |
| `phone-continue` | Login por telefone | Botão "Continuar / Enviar código" | Pressable |
| `code-input` | Código SMS | Campo do código de 6 dígitos | TextInput (`textContentType="oneTimeCode"`, `autoComplete="sms-otp"`) |
| `code-verify` | Código SMS | Botão "Verificar" | Pressable |
| `role-passenger` | Escolha de papel | Opção "Passageiro" | Pressable (radio) |
| `role-driver` | Escolha de papel | Opção "Motorista" | Pressable (radio) |
| `role-both` | Escolha de papel | Opção "Os dois" | Pressable (radio) |
| `role-continue` | Escolha de papel | Botão "Continuar" | Pressable |
| `routine-origin` | Minha rotina | Campo endereço de partida | TextInput (com autocomplete) |
| `routine-destination` | Minha rotina | Campo endereço de destino | TextInput (com autocomplete) |
| `routine-day-seg` | Minha rotina | Dia segunda | Pressable (toggle) |
| `routine-day-ter` | Minha rotina | Dia terça | Pressable (toggle) |
| `routine-day-qua` | Minha rotina | Dia quarta | Pressable (toggle) |
| `routine-day-qui` | Minha rotina | Dia quinta | Pressable (toggle) |
| `routine-day-sex` | Minha rotina | Dia sexta | Pressable (toggle) |
| `routine-day-sab` | Minha rotina | Dia sábado | Pressable (toggle) |
| `routine-day-dom` | Minha rotina | Dia domingo | Pressable (toggle) |
| `routine-arrival` | Minha rotina | Horário de chegada desejado | TextInput HH:MM (ver nota 2) |
| `routine-search` | Minha rotina | Botão "Buscar meu Click" | Pressable |
| `match-card-<n>` | Resultados de match | Card do grupo na posição n (0, 1, 2…) | Pressable |
| `group-subscribe` | Detalhe do grupo | Botão "Assinar pacote 30 dias" | Pressable |
| `subscribe-confirm` | Confirmação da assinatura | Botão "Confirmar e pagar" | Pressable |
| `tab-today` | Barra de abas | Aba "Hoje" | Tab button |
| `tab-groups` | Barra de abas | Aba "Grupos" | Tab button |
| `tab-profile` | Barra de abas | Aba "Perfil" | Tab button |
| `today-pin` | Hoje / Viagem do dia | Texto com o PIN de embarque | Text |
| `today-share` | Hoje / Viagem do dia | Botão "Compartilhar viagem" | Pressable |
| `today-emergency` | Hoje / Viagem do dia | Botão "Emergência" | Pressable |

### Notas de implementação (para o líder)

1. **Abas no Expo Router:** em `(tabs)/_layout.tsx`, use `tabBarButtonTestID: 'tab-today'` (e equivalentes) nas `options` de cada `Tabs.Screen`.
2. **`routine-arrival`:** os fluxos Maestro fazem `tapOn` + `inputText "08:00"`. Se a tela usar um seletor nativo de horário (DateTimePicker), mantenha um `TextInput` mascarado HH:MM com esse testID, ou exponha o seletor só quando `EXPO_PUBLIC_E2E=1` aceitar digitação. Seletor nativo puro não é automatizável de forma igual em Android e iOS.
3. **Autocomplete de endereço (`routine-origin`/`routine-destination`):** no build de E2E (perfil `e2e`, ver `estrategia.md`) o autocomplete deve ser determinístico (geocoder falso com endereços fixos de Florianópolis) e aceitar o texto digitado sem exigir toque em sugestão. Se exigir, adicionar o testID `routine-suggestion-<n>` e atualizar este documento.
4. **`today-pin`:** o texto do elemento deve conter só os 4 dígitos do PIN (o rótulo "PIN de embarque" fica em outro `Text`), para o teste validar o formato com regex `\d{4}`.

## testIDs sugeridos (ainda não contratados)

Úteis para os casos de `casos-criticos.md`; entram na lista oficial só depois que o líder aprovar:
`code-resend`, `code-error`, `phone-error`, `routine-error`, `match-empty`, `subscribe-error`, `today-eta`, `today-map`, `today-absent`, `driver-pin-input`, `driver-pin-confirm`, `offline-banner`, `location-denied-banner`, `profile-impact`, `subscription-cancel`.
