# Click — Casos de teste críticos

Responsável: agente `qa`. Ver também `estrategia.md` (critérios de bloqueio) e `testids.md`.

**Prioridade:** **P0** bloqueia release se falhar ou não for executado · **P1** deve passar; exceção só por escrito do líder · **P2** desejável.
**Nível sugerido** entre colchetes: [U] unitário, [C] componente, [I] integração/backend, [DB] pgTAP/SQL, [E2E] Maestro, [M] manual/dispositivo.

Dados de referência usados nos casos (seed de dev/staging):
- Passageiro **A** — grupo **G1** (motorista **M1**, 3 vagas, 2 ocupadas). Passageiro **B** — grupo **G2** (motorista **M2**). **C** — cadastrado, sem assinatura.
- Pacote 30 dias de G1: R$ 300,00 por 22 viagens (seg–sex). Fuso oficial: `America/Sao_Paulo`.
- Telefone de teste: `48 99999-0001`, código fixo via "Test OTP" do Supabase.

> Regras de negócio ainda não fechadas pelo produto estão marcadas com **(a confirmar)**. O caso vale como está até o líder decidir; depois, atualizar o resultado esperado.

---

## 1. Login por telefone e código SMS (AUT)

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| AUT-01 [E2E] | App instalado limpo | 1) Tocar `welcome-start` 2) Digitar telefone válido 3) `phone-continue` 4) Digitar código correto 5) `code-verify` | Usuário autenticado; vai para escolha de papel (novo) ou para aba Hoje (já cadastrado). Sessão salva no SecureStore. | P0 |
| AUT-02 [C][E2E] | Código enviado | 1) Digitar código errado (ex.: 000000) 2) `code-verify` | Mensagem "Código incorreto" em português, anunciada pelo leitor de tela; campo limpo e focado; não autentica; não revela se o número existe. | P0 |
| AUT-03 [I][M] | Código enviado há mais que a validade configurada (ex.: 10 min) | 1) Digitar o código recebido (correto, porém vencido) 2) `code-verify` | Mensagem "Código expirado" + ação "Reenviar código"; não autentica. | P0 |
| AUT-04 [I] | Código enviado | 1) Errar o código 5 vezes seguidas | Bloqueio temporário com tempo restante visível; após o bloqueio o código antigo não vale mais. Backend aplica limite por telefone **e** por IP/dispositivo. | P0 |
| AUT-05 [C] | Tela de código aberta | 1) Tocar "reenviar" imediatamente 2) Esperar contagem 3) Tocar "reenviar" | Botão desabilitado com contagem regressiva (ex.: 60 s); após reenviar, só o código **mais novo** vale. Limite diário de SMS por número. | P1 |
| AUT-06 [U][C] | Tela de telefone | Digitar: 8 dígitos sem DDD; DDD inválido (00); número com +55 e espaços; número fixo | `phone-continue` desabilitado ou erro claro nos inválidos; normaliza para E.164 (`+5548999990001`) nos válidos. | P1 |
| AUT-07 [M] | Usuário logado | 1) Fechar o app 2) Reabrir depois de 1 dia 3) Sair (Perfil) 4) Reabrir | Reabre logado (refresh token); após sair, volta para boas-vindas e o token some do SecureStore. | P1 |
| AUT-08 [M] | Android com SMS real (preview) / iOS | Receber o SMS | Android: preenchimento automático (SMS Retriever/autofill) ou sugestão do teclado; iOS: sugestão "Do Mensagens" no teclado (`oneTimeCode`). | P2 |
| AUT-09 [I] | Usuário com conta excluída ou bloqueada por fraude | Fazer login com o telefone | Mensagem genérica de impedimento + canal de suporte; não cria conta nova duplicada. | P1 |

## 2. Rotina inválida (ROT)

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| ROT-01 [C] | Tela Minha rotina | Origem e destino iguais (ou < 500 m entre si) | Erro "Partida e destino precisam ser diferentes"; `routine-search` não dispara busca. | P1 |
| ROT-02 [C] | Tela Minha rotina | Nenhum dia marcado | Erro "Escolha pelo menos um dia"; não busca. | P1 |
| ROT-03 [U][C] | Tela Minha rotina | Horário de chegada vazio, "25:00", "8h", "07:61" | Campo rejeita ou mostra erro; só aceita HH:MM válido. | P1 |
| ROT-04 [I] | Tela Minha rotina | Endereço fora da área atendida (ex.: Porto Alegre) | Mensagem "O Click ainda não chegou aí" + opção de entrar na lista de espera; não mostra "nenhum match" como se fosse falha de busca. | P1 |
| ROT-05 [C] | Geocoder sem resultado | Digitar endereço inexistente | "Não encontramos esse endereço"; sem travar a tela; sem enviar coordenada (0,0). | P1 |
| ROT-06 [I] | Tela Minha rotina | Chegada 03:00 de domingo (sem motoristas nesse horário) | Busca roda e cai no estado "nenhum match" (MAT-01), não em erro. | P2 |
| ROT-07 [I] | API chamada direto (sem o app) | Enviar rotina com coordenadas inválidas (lat 999), dias vazios, texto de 10 KB | Backend valida e devolve 400; nada gravado. (O app não é a única barreira.) | P0 |

## 3. Matching e "nenhum match" (MAT)

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| MAT-01 [C][E2E] | Rotina válida sem nenhum motorista compatível | `routine-search` | Estado vazio amigável: explica o motivo provável, oferece "me avise quando surgir um Click" (cria alerta) e "ajustar horário". Nenhum `match-card-*` renderizado; sem spinner infinito. | P0 |
| MAT-02 [U] | Motor com fixture | Motorista com desvio de 7:59, 8:00 e 8:01 min | 7:59 e 8:00 aparecem; 8:01 é rejeitado (limite ≤ 8 min). | P0 |
| MAT-03 [U] | Grupo com passageiro existente | Nova inserção que aumenta em 5:01 min o tempo de um passageiro já no grupo | Rejeitado (limite ≤ 5 min por passageiro existente). | P0 |
| MAT-04 [U][I] | Grupo com 0 vagas | Buscar | Grupo cheio não aparece nos resultados. | P0 |
| MAT-05 [U] | Ponto de embarque a 401 m de caminhada | Buscar | Rejeitado (limite ≤ 400 m de caminhada). | P1 |
| MAT-06 [U] | 3 grupos válidos | Buscar | Ordem: menor desvio → menor caminhada → melhor compatibilidade de horário → maior avaliação; `match-card-0` é o melhor. | P1 |
| MAT-07 [I] | OSRM fora do ar | Buscar | Mensagem "Não conseguimos buscar agora, tente de novo"; nenhum resultado parcial com desvio não calculado; erro registrado no Sentry. | P1 |
| MAT-08 [C] | Resultados abertos há > 10 min | Voltar para a lista | Lista atualizada (ou aviso "resultados podem estar desatualizados"); vaga esgotada some ou aparece como esgotada. | P2 |

## 4. Vagas esgotadas e condição de corrida (VAG)

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| VAG-01 [I] | G1 com **1** vaga livre; passageiros P e Q no detalhe do grupo | P e Q tocam `subscribe-confirm` ao mesmo tempo (20 requisições simultâneas no teste automatizado) | Exatamente 1 assinatura criada. O outro recebe "Essa vaga acabou de ser preenchida" + volta para resultados. **Nenhuma cobrança** para quem perdeu (ou estorno automático registrado em ≤ 1 min). `vagas_ocupadas` nunca passa de `vagas`. | P0 |
| VAG-02 [I][M] | Passageiro abriu o detalhe do grupo com vaga; outro assina a última vaga | Passageiro toca `group-subscribe` → `subscribe-confirm` | Reserva negada **antes** de iniciar pagamento; mensagem clara; sugere os próximos grupos compatíveis. | P0 |
| VAG-03 [I] | G1 com 3 assinaturas ativas no meio do ciclo | Motorista M1 tenta reduzir vagas para 2 | Bloqueado enquanto houver assinaturas ativas acima do novo limite ("vale a partir da próxima renovação") **ou** fluxo de saída com reembolso integral ao passageiro afetado **(a confirmar)**. Nunca há mais passageiros do que bancos. | P0 |
| VAG-04 [I][M] | G1 com assinaturas ativas, dia 12 do ciclo | M1 sai do grupo / desativa a conta | Todos os passageiros notificados na hora; reembolso proporcional dos dias restantes (100% da parte não usada, sem taxa — CAN-03); app oferece grupos alternativos; viagens futuras canceladas. | P0 |
| VAG-05 [C][I] | Detalhe do grupo | Tocar `subscribe-confirm` duas vezes rápido (ou rede lenta e o usuário repete) | Botão fica desabilitado/carregando após o 1º toque; backend usa chave de idempotência; uma única assinatura e uma única cobrança. | P0 |
| VAG-06 [I] | Reserva de vaga criada, pagamento não concluído (Pix gerado e não pago) | Esperar o tempo de expiração da reserva (ex.: 15 min) | Vaga liberada para outros; Pix cancelado; pagamento tardio é estornado automaticamente. | P1 |

## 5. Assinatura e falha de pagamento (PAG)

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| PAG-01 [E2E] | Detalhe de G1 com vaga; sandbox | `group-subscribe` → `subscribe-confirm` com método aprovado | Assinatura ativa; aba Hoje mostra viagem e `today-pin`; recibo com valor, período (30 dias, datas em horário de Brasília) e grupo. | P0 |
| PAG-02 [I][M] | Sandbox com cartão de teste "recusado" | Assinar | Mensagem "Pagamento recusado" com motivo genérico; vaga liberada; nenhuma assinatura ativa; pode tentar outro método. | P0 |
| PAG-03 [I] | Pix gerado | Não pagar até expirar | Assinatura não ativa; vaga liberada (VAG-06); mensagem "Pix expirou". | P1 |
| PAG-04 [I] | Pagamento confirmado no provedor | Webhook de confirmação chega **2 vezes** | Processado uma vez (idempotência pelo ID do evento); uma assinatura; um registro de custódia. | P0 |
| PAG-05 [I] | Pagamento confirmado e depois estornado/chargeback | Webhooks chegam fora de ordem (estorno antes da confirmação) | Estado final correto = cancelado/estornado; assinatura não fica ativa. | P1 |
| PAG-06 [I][M] | Rede cai depois de enviar o pagamento, antes da resposta | Reabrir o app | App consulta o status no servidor e mostra o estado real (ativo / pendente / falhou); não pede para pagar de novo se já pagou. | P0 |
| PAG-07 [I] | Assinatura ativa | Verificar a custódia | Dinheiro retido; liberação ao motorista proporcional às viagens **realizadas** (check-in/PIN validado); taxa Click 15% registrada separadamente; soma motorista + taxa + reembolsos = valor pago, ao centavo. | P0 |
| PAG-08 [I] | Payload alterado (preço, grupo, vagas) enviado direto para a Edge Function | Chamar com `preco=1` | Servidor ignora o preço do cliente e usa o preço do grupo no banco; ou rejeita. | P0 |

## 6. Renovação (REN)

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| REN-01 [I] | Assinatura ativa, cartão recorrente válido, último dia do ciclo | Rodar o job de renovação | Cobrança única; novo ciclo de 30 dias começa no dia seguinte ao fim do anterior (sem buraco nem sobreposição); notificação "Seu Click foi renovado". | P0 |
| REN-02 [I] | Cartão recusado na renovação | Rodar o job | Retentativas (ex.: D0, D+1, D+3) com aviso ao usuário; vaga segura durante a carência **(a confirmar: 3 dias)**; após a carência, assinatura encerra e vaga é liberada. Sem viagens grátis fora da carência. | P0 |
| REN-03 [I] | Passageiro cancelou a renovação automática durante o ciclo | Chegar ao fim do ciclo | Nenhuma cobrança; assinatura termina no último dia; vaga liberada no dia seguinte. | P0 |
| REN-04 [I] | Preço do grupo mudou (ex.: entrou mais um passageiro e o rateio caiu, ou o trajeto mudou) | Renovar | Usuário avisado com antecedência **(a confirmar: 7 dias)**; renovação usa o novo preço só se avisado; se o preço subir, exige confirmação. | P1 |
| REN-05 [I] | Motorista saiu do grupo antes da renovação | Rodar o job | Não renova; avisa o passageiro e sugere grupos; nenhuma cobrança. | P0 |
| REN-06 [I] | Job de renovação roda duas vezes (reexecução após falha) | Rodar o job 2× | Uma cobrança por assinatura (idempotência por assinatura + ciclo). | P0 |
| REN-07 [U] | Ciclos que começam em 31/01, 29/02 (ano bissexto), 30/12 | Calcular datas | 30 dias corridos sempre; datas exibidas corretas no fuso de Brasília. | P1 |

## 7. Viagem do dia (VIA)

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| VIA-01 [E2E][M] | Assinatura ativa; dia útil; 10 min antes da passagem | Abrir aba Hoje | Notificação "seu Click passa em 10 min" recebida; mapa com carro ao vivo; ETA; ponto de embarque; `today-pin` (4 dígitos); `today-share` e `today-emergency` visíveis. | P0 |
| VIA-02 [M][I] | Viagem do dia; motorista atrasado 7 min | Acompanhar | ETA atualizado em tempo real; passageiro recebe aviso de atraso; com atraso > **(a confirmar: 10 min)** o passageiro pode marcar "não vou esperar" sem penalidade e a viagem não é cobrada/repassada. | P0 |
| VIA-03 [I] | Motorista não aparece (sem check-in até o fim da janela) | Fim da janela | Viagem marcada "não realizada pelo motorista"; valor da viagem não repassado e creditado/reembolsado ao passageiro; ocorrência registrada na nota do motorista. | P0 |
| VIA-04 [M][I] | Passageiro não está no ponto | Motorista marca "passageiro ausente" após esperar o tempo de tolerância **(a confirmar: 3 min)** | Só permitido após a tolerância e com o carro perto do ponto (geofence); passageiro notificado; regra de ausência aplicada (viagem conta como realizada para repasse) **(a confirmar)**; motorista segue a rota. | P0 |
| VIA-05 [M][I] | Passageiro avisou ausência no app antes da janela | Motorista abre a viagem | Parada do passageiro removida da rota; motorista avisado; regra de aviso prévio aplicada. | P1 |
| VIA-06 [I][C] | Embarque | Motorista digita PIN errado | Rejeita com "PIN incorreto"; após 3 erros bloqueia validação por PIN e orienta confirmar identidade (foto/nome) pelo suporte; evento registrado. PIN nunca aparece para o motorista no app dele. | P0 |
| VIA-07 [I] | PIN da viagem de ontem / de outro passageiro | Motorista digita | Rejeitado: PIN é único por passageiro **e** por viagem, válido só na janela do dia. | P0 |
| VIA-08 [M][I] | Viagem em curso | Carro sai da rota prevista em > 1 km ou para > 5 min fora de parada **(a confirmar limites)** | Alerta discreto ao passageiro ("Está tudo bem?") com atalho para emergência e compartilhar; evento registrado para a central de segurança. Sem alerta falso em desvio por trânsito pequeno. | P0 |
| VIA-09 [M] | Viagem em curso | `today-share` | Abre a folha de compartilhamento nativa com link de acompanhamento ao vivo; link mostra carro, motorista (nome, foto, placa) e ETA; **expira** ao fim da viagem. | P0 |
| VIA-10 [M] | Viagem em curso | `today-emergency` | Confirmação simples (1 toque + confirmação) → liga para 190 e/ou envia localização a contatos de confiança; funciona com leitor de tela; funciona com dados móveis fracos (SMS como reserva **a confirmar**). | P0 |
| VIA-11 [I] | Feriado nacional/municipal (ex.: 23/03 aniversário de Florianópolis) | Abrir Hoje | Sem viagem no feriado (ou conforme configuração do grupo); dia não conta como viagem contratada para repasse/reembolso **(a confirmar)**. | P1 |
| VIA-12 [M] | App do passageiro morto pelo sistema (Android economia de bateria) | 10 min antes da viagem | Notificação push chega mesmo com app fechado; ao abrir, estado correto. | P1 |

## 8. Cancelamento e reembolso proporcional (CAN)

Fórmula de referência **(a confirmar com produto/financeiro)**: `reembolso = valor_pago × viagens_não_realizadas ÷ viagens_contratadas`, arredondado ao centavo pela regra definida (sugestão: a favor do passageiro), com a condição de que **repasse + taxa + reembolso = valor pago** exatamente.

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| CAN-01 [U][I] | Pacote R$ 300,00 / 22 viagens; 10 realizadas | Passageiro cancela | Reembolso de 12/22 × 300 = **R$ 163,64**; assinatura encerrada; vaga liberada; recibo do reembolso. Soma fecha em R$ 300,00. | P0 |
| CAN-02 [I] | Assinou há < 7 dias (compra pela internet — direito de arrependimento, CDC art. 49) | Cancelar | Reembolso conforme a regra jurídica definida por `docs/seguranca` **(a confirmar: integral ou descontando viagens usadas)**. | P0 |
| CAN-03 [I] | Motorista cancela/sai do grupo (VAG-04) | — | Passageiro recebe 100% do valor das viagens não realizadas, **incluindo a taxa Click** proporcional. | P0 |
| CAN-04 [I] | Pago via Pix | Cancelar | Reembolso via Pix para a mesma conta de origem (devolução Pix), sem pedir dados bancários no app. | P1 |
| CAN-05 [I] | Pago via cartão | Cancelar | Estorno parcial no cartão; prazo informado ao usuário. | P1 |
| CAN-06 [U] | Cancelar no último dia, sem viagens restantes | Cancelar | Reembolso R$ 0,00; renovação automática desligada; mensagem clara. | P1 |
| CAN-07 [I] | Cancelamento solicitado 2× (duplo toque / retry) | — | Um único reembolso. | P0 |
| CAN-08 [U] | Valores que geram dízima (R$ 199,90 / 21 viagens, 7 realizadas) | Calcular | Valores ao centavo; nenhum centavo "some" ou "sobra" no fechamento. | P0 |

## 9. Permissões de localização (LOC)

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| LOC-01 [E2E] | App limpo, permissão negada (fluxo 01 roda assim) | Onboarding e rotina | Fluxo completa sem pedir localização à força; rotina aceita endereço digitado. | P0 |
| LOC-02 [M] | Passageiro, viagem do dia, permissão negada | Abrir Hoje | Mostra PIN, ETA e ponto de embarque normalmente; banner explicando o que melhora com localização + botão para Ajustes. Nada trava. | P0 |
| LOC-03 [M] | Motorista, viagem do dia, permissão negada ou "só durante o uso" | Iniciar viagem | Explica que a localização em tempo real é necessária para a viagem; oferece Ajustes; não inicia rastreamento sem permissão; passageiros veem "localização do motorista indisponível" em vez de carro parado no mapa. | P0 |
| LOC-04 [M] | Android 12+/iOS 14+ com localização **aproximada** | Viagem do dia | App detecta precisão reduzida e pede precisa só quando necessário (motorista em viagem), com explicação. | P1 |
| LOC-05 [M] | Permissão revogada durante a viagem (Ajustes → negar) | Voltar ao app | Detecta a mudança, para o rastreamento sem crash, mostra banner. | P1 |
| LOC-06 [M] | GPS do aparelho desligado | Viagem do dia | Mensagem "Ative a localização do aparelho" (diferente de permissão negada). | P2 |
| LOC-07 [M] | Revisão de loja | Textos de permissão (`NSLocationWhenInUseUsageDescription`, etc.) | Em português, explicam o uso real; localização em segundo plano só se realmente usada e justificada. | P0 |

## 10. Sem internet (NET)

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| NET-01 [M] | Modo avião | Abrir o app logado | Abre sem crash; banner "Sem conexão"; mostra último estado salvo da aba Hoje. | P0 |
| NET-02 [M] | Assinatura ativa; PIN de hoje já carregado | Perder a rede antes do embarque | `today-pin` continua visível (cache local do dia) para o embarque acontecer; ETA mostra "atualizando…". | P0 |
| NET-03 [M][I] | Na confirmação de assinatura | Ativar modo avião logo após `subscribe-confirm` | Ver PAG-06: sem cobrança dupla; estado real ao reconectar. | P0 |
| NET-04 [M] | Tela de código SMS | Sem rede ao tocar `code-verify` | Mensagem de rede (não "código incorreto"); permite tentar de novo sem gastar tentativa. | P1 |
| NET-05 [M] | Viagem em curso; rede oscila (túnel, 3G) | Acompanhar | Realtime reconecta sozinho; posição do carro não "teleporta" para posições antigas; sem duplicar eventos de check-in. | P1 |
| NET-06 [M] | Rede lenta (perfil 3G) | Fluxo 01–03 | Indicadores de carregamento; nenhuma tela em branco > 3 s sem feedback; nenhuma ação repetida por toque duplo. | P1 |

## 11. Fuso horário e horário de verão (FUS)

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| FUS-01 [U][M] | Aparelho configurado em outro fuso (ex.: `America/Manaus` ou `Europe/Lisbon`) | Ver rotina, resultados, Hoje | Horários do Click exibidos no fuso **da cidade do grupo** (`America/Sao_Paulo`), com indicação se diferente do aparelho; "chegar 8h00" continua sendo 8h00 de Florianópolis. | P0 |
| FUS-02 [U][I] | Horário de verão reinstituído (tzdata de teste com DST em `America/Sao_Paulo`) | Viagens na semana da troca | Horário de passagem continua "07:30 local" antes e depois da troca; notificação "10 min antes" dispara na hora local certa; nenhuma viagem duplicada ou perdida na hora repetida/pulada. Backend guarda horário local + fuso, não UTC fixo. | P1 |
| FUS-03 [M][I] | Relógio do aparelho adiantado 2 h manualmente | Abrir Hoje | Janela da viagem, validade do PIN e expiração de código usam a hora do **servidor**; app não mostra PIN de amanhã nem considera a viagem encerrada. | P1 |
| FUS-04 [U] | Viagem às 23:50 / virada de dia; ciclo que cruza mudança de mês | Calcular | Viagem pertence ao dia certo; contagem de 30 dias e de viagens do ciclo corretas. | P1 |
| FUS-05 [U] | Testes com relógio | Rodar a suíte em CI com `TZ=UTC` e `TZ=America/Sao_Paulo` | Mesmo resultado nos dois (sem dependência do fuso da máquina). | P1 |

## 12. Privacidade — endereço exato antes da assinatura (PRV)

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| PRV-01 [E2E][C] | Passageiro C sem assinatura | Ver resultados e detalhe de G1 (fluxo 02) | Só aparecem: primeiro nome + inicial do motorista, foto, nota, carro (modelo/cor, **sem placa**), bairro, ponto de embarque público (esquina/ponto de referência), horário e preço. **Nenhum** número de casa, rua de origem do motorista ou de outros passageiros. | P0 |
| PRV-02 [I] | Passageiro C sem assinatura | Interceptar a resposta da API do match e do detalhe (proxy/mitm no build de dev, ou teste de contrato) | JSON **não contém** endereço exato, coordenadas da casa (só do ponto de embarque, ou coordenadas arredondadas a ≥ 300 m), telefone ou sobrenome. Esconder só na tela não basta. | P0 |
| PRV-03 [I] | C sem assinatura | Chamar a polilinha/rota do motorista | Rota retornada (se houver) começa e termina **fora** de um raio de ≥ 300 m da casa e do trabalho do motorista; ou só mostra o trecho compartilhado. | P0 |
| PRV-04 [I] | A assinou G1 | Ver detalhe | Agora vê o necessário para a viagem (ponto de embarque exato, placa, nome); **ainda não** vê o endereço de casa dos outros passageiros nem do motorista. | P0 |
| PRV-05 [I] | A cancelou G1 | Consultar G1 | Perde acesso imediato a placa, localização ao vivo, PINs e lista de membros. | P0 |
| PRV-06 [I] | Telefone dos membros | Contato motorista ↔ passageiro | Telefone real nunca exposto; contato via chat/ligação mascarada **(a confirmar)**. | P1 |
| PRV-07 [I][M] | Logs e Sentry | Executar fluxos 01–03 com erro forçado | Sentry/logs sem telefone, endereço, coordenadas precisas, PIN ou token (scrubbing configurado). | P0 |
| PRV-08 [M] | Link de compartilhamento (VIA-09) | Abrir link após o fim da viagem | Link expirado; não mostra trajeto histórico nem ponto de origem. | P1 |
| PRV-09 [C] | Screenshots e notificações | Notificação na tela bloqueada | Notificação não mostra endereço nem PIN na tela bloqueada. | P1 |

## 13. RLS — isolamento entre grupos (RLS)

Todos [DB] em pgTAP, com `set local role authenticated` e `request.jwt.claims` do usuário. Ver matriz completa em `estrategia.md` §2.4.

| ID | Pré-condição | Passos | Resultado esperado | Prior. |
|---|---|---|---|---|
| RLS-01 | A em G1, B em G2 | Como A: `select` em membros/assinaturas/rotinas de G2 | 0 linhas (não erro que revele existência). | P0 |
| RLS-02 | A em G1 | Como A: `select` viagens do dia e PINs de G2 | 0 linhas. | P0 |
| RLS-03 | A em G1 | Como A: assinar o canal Realtime de localização de G2 | Nenhum evento recebido (Realtime Authorization/RLS em `realtime.messages`). | P0 |
| RLS-04 | A em G1 | Como A: `update`/`delete` em grupo, viagem ou assinatura de G2; `update` de `vagas`/`preco`/`motorista_id` em G1 | Negado / 0 linhas afetadas. | P0 |
| RLS-05 | A em G1 | Como A: ler o PIN de **outro passageiro** de G1 | 0 linhas — cada um vê só o próprio PIN. | P0 |
| RLS-06 | M1 motorista de G1 | Como M1: ler PINs dos passageiros | Negado; validação só via RPC `validar_pin(viagem, pin)` que retorna verdadeiro/falso, com limite de tentativas. | P0 |
| RLS-07 | anon | `select` em qualquer tabela do schema `public` | 0 linhas / permissão negada (exceto conteúdo público explícito). | P0 |
| RLS-08 | Schema atual | Consultar `pg_class.relrowsecurity` para todas as tabelas de `public` | Todas com RLS ligada; teste falha se surgir tabela nova sem RLS. | P0 |
| RLS-09 | Funções `security definer` | Chamar cada RPC como A passando ids de G2 | Funções checam `auth.uid()`; não devolvem dados de G2. `search_path` fixado. | P0 |
| RLS-10 | Storage (selfie, documento) | Como A: baixar arquivo de B pelo caminho | Negado; documentos só legíveis pelo próprio usuário e pelo serviço de verificação. | P0 |
| RLS-11 | Assinatura de A cancelada | Como A: ler dados de G1 | Mesmo resultado de não-membro (PRV-05). | P0 |

---

## Rastreabilidade

| Área | IDs P0 | Automação principal |
|---|---|---|
| Login | AUT-01..04 | E2E 01 + integração Auth |
| Rotina | ROT-07 | Integração |
| Match | MAT-01..04 | node:test + E2E 02 |
| Vagas/corrida | VAG-01..05 | Integração concorrente |
| Pagamento/renovação | PAG-01,02,04,06,07,08; REN-01,02,03,05,06 | Integração com sandbox + E2E 03 |
| Viagem do dia | VIA-01..04, 06..10 | Manual/campo + integração |
| Cancelamento | CAN-01..03, 07, 08 | Unitário + integração |
| Localização / rede | LOC-01..03, 07; NET-01..03 | Manual em dispositivo + E2E 01 |
| Fuso | FUS-01 | Unitário |
| Privacidade / RLS | PRV-01..05, 07; RLS-01..11 | pgTAP + contrato + E2E 02 |
