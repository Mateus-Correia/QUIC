# Click — Visão do produto

> Carona recorrente por assinatura. O trajeto que você faz todo dia, dividido com quem faz o mesmo caminho.

## O problema
- Milhões de pessoas fazem o **mesmo trajeto todo dia** (casa → trabalho/faculdade), quase sempre sozinhas no carro: 4 bancos vagos por viagem.
- Uber/99 resolvem a viagem **avulsa e rápida**, mas são caros para uso diário.
- BlaBlaCar resolve a viagem **longa e eventual** (Florianópolis → Lages), não a rotina.
- Ônibus é barato mas lento, com baldeações e horários rígidos.

## A solução
O Click junta o melhor dos dois:
- **Da Uber:** trajeto urbano curto, embarque perto de casa, rota calculada pelo app, acompanhamento ao vivo.
- **Do BlaBlaCar:** divisão de custo entre pessoas que já iam fazer o caminho, motorista comum (não profissional).
- **Novo:** **pacote mensal (30 dias)**. O passageiro assina uma vaga fixa num "Grupo Click"; o valor é pago no app e repassado ao motorista. O app monta a rota com **desvio mínimo** para o motorista.

## Para quem
| Perfil | O que ganha |
|---|---|
| **Passageiro** (sem carro ou sem querer dirigir) | Trajeto diário mais barato que Uber e muitas vezes que ônibus; previsível; porta a porta (ou quase). |
| **Motorista** (já faz o trajeto) | Paga combustível, pedágio e estacionamento com os bancos vagos; desvio de poucos minutos. |
| **Empresas/faculdades** (fase 2) | Benefício de mobilidade, menos vagas de estacionamento, meta ESG. |
| **Cidade** | Menos carros na rua. 1 carro com 4–5 pessoas = até 4 carros a menos no trânsito. |

## Como funciona (fluxo principal)
1. **Cadastro rápido:** telefone (código SMS), selfie + documento (verificação), papel: passageiro, motorista ou os dois.
2. **Minha rotina:** endereço de partida, destino, dias da semana e horário de chegada desejado (ex.: seg–sex, chegar 8h00).
3. **Match:** o app mostra os Grupos Click compatíveis — motorista, horário de passagem, ponto de embarque a pé (≤ 400 m), desvio do motorista (≤ 8 min), preço do mês.
4. **Assinar pacote:** paga o mês (Pix ou cartão recorrente). O dinheiro fica retido e é liberado ao motorista conforme as viagens acontecem.
5. **Dia a dia:** notificação "seu Click passa em 10 min", mapa ao vivo, **PIN de embarque**, check-in automático. Faltou? Avisa no app; regras claras de ausência.
6. **Fim do mês:** renova automático, avalia o grupo, troca se quiser.

## Princípios de produto
1. **Simples antes de completo.** 3 toques para ver o seu Click do dia.
2. **Confiança é o produto.** Verificação de identidade, avaliação mútua, compartilhar viagem ao vivo, botão de emergência.
3. **Rotina, não corrida.** Nada de leilão de preço ou tarifa dinâmica: preço do mês fixo e transparente.
4. **Rateio justo.** O preço cobre o custo do trajeto (combustível + desgaste + taxa do app), sem transformar o motorista em profissional — ver `docs/seguranca` (análise regulatória).
5. **Menos carros.** Cada tela de resumo mostra o impacto: carros tirados da rua, CO₂ evitado.

## Métricas que importam
- **Taxa de ocupação** dos carros (meta: ≥ 3 pessoas/carro).
- **Retenção mensal** de assinaturas (meta: ≥ 80% renovam).
- **Desvio médio** do motorista (meta: ≤ 6 min).
- **Pontualidade** (meta: ≥ 95% das viagens no horário ± 5 min).
- Carros evitados/mês por cidade.

## Fora do escopo do MVP
Viagens avulsas sob demanda, viagens intermunicipais longas, motoristas profissionais, carteira/saldo pré-pago, plano corporativo (fase 2).
