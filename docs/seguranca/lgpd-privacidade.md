# Click — LGPD e privacidade

> Não é parecer jurídico. Base: [LGPD — Lei 13.709/2018](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm), regulamentos da ANPD e [Marco Civil da Internet — Lei 12.965/2014](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm). Revisar com advogado junto com `regulatorio.md`.

Responsável: agente `seguranca`. Última revisão: 2026-12-10.

## 0. Por que o Click é um caso sensível

O Click sabe, por definição, **onde a pessoa mora, onde trabalha, a que horas sai de casa todos os dias e com quem anda de carro**. Um vazamento desse conjunto não é "só" um incidente de dados: é um mapa para perseguição, assalto à residência vazia e violência contra mulheres. Além disso tratamos **biometria (dado sensível)** e documentos. Por isso:

- O Click é **controlador** de tratamento de **alto risco** (Res. CD/ANPD nº 2/2022, art. 4º: tratamento em larga escala ou que afete significativamente interesses dos titulares **e** uso de dados sensíveis / tecnologia inovadora / decisões automatizadas — temos os três critérios específicos).
- Consequência prática: **não podemos usar as flexibilizações de agente de pequeno porte** (art. 3º, II, da mesma resolução) mesmo sendo startup — o que inclui a dispensa de encarregado e o RIPD simplificado. Ver seções 6 e 7.

---

## 1. Inventário de dados

| # | Dado | De quem | Para quê | Sensível? | Base legal (LGPD) |
|---|---|---|---|---|---|
| D1 | Telefone celular | Todos | Login por OTP, contato em viagem (mascarado) | Não | Execução de contrato (art. 7º, V) |
| D2 | Nome, CPF, data de nascimento | Todos | Identificação, maioridade (18+), KYC do PSP | Não | Contrato (7º, V); obrigação legal/regulatória do PSP (7º, II) |
| D3 | Foto de documento (RG/CNH) | Todos | Verificação de identidade | Não (mas alto risco) | Prevenção à fraude e segurança do titular — legítimo interesse (7º, IX) com teste de balanceamento; e 11, II, "g" para a parte biométrica |
| D4 | **Selfie / prova de vida / template facial** | Todos | Comparar selfie × documento; reautenticação em troca de aparelho | **Sim — biométrico (art. 5º, II)** | **Art. 11, II, "g"**: garantia da prevenção à fraude e à segurança do titular em processos de identificação e autenticação de cadastro em sistemas eletrônicos. Não depende de consentimento, mas exige transparência e necessidade estrita. |
| D5 | CNH (número, categoria, validade, EAR) e CRLV (placa, modelo, ano, cor) | Motorista | Habilitação, veículo regular; **detectar motorista profissional** (EAR) | Não | Legítimo interesse (segurança dos passageiros) + contrato |
| D6 | Certidão de antecedentes criminais | Motorista (Fase 2) | Segurança dos passageiros | Não listado como sensível, mas de altíssimo impacto | Legítimo interesse + proteção da incolumidade física de terceiros (7º, VII). Justificável para quem transporta pessoas (jurisprudência trabalhista admite exigência quando há fidúcia especial/natureza da atividade). Coletar **só o resultado** ("nada consta"/"consta"), não a íntegra. |
| D7 | **Endereço de casa e de trabalho** (coordenadas) | Todos | Matching e rota | Não, mas altíssimo risco | Contrato (7º, V) |
| D8 | Rotina: dias, horários | Todos | Matching | Não | Contrato |
| D9 | **Localização ao vivo** (GPS) | Motorista e passageiro durante a viagem | Mapa "carro chegando", check-in automático, detecção de desvio, emergência | Não, mas pode **revelar** sensíveis (religião, saúde, orientação) | Contrato (7º, V) durante a viagem; proteção da vida (7º, VII) no modo emergência |
| D10 | Trilha da viagem (GPS histórico) | Ambos | Suporte, disputa de cobrança, denúncia de incidente | Idem | Legítimo interesse (segurança, disputas) — com retenção curta |
| D11 | Avaliações, denúncias, bloqueios | Todos | Confiança e moderação | Pode conter sensível (relato de assédio) | Legítimo interesse; exercício regular de direitos (7º, VI) |
| D12 | Gênero declarado | Opcional | Preferência "só mulheres" | **Não é sensível pela LGPD**, mas tratar como tal | **Consentimento** específico (7º, I), opcional, revogável |
| D13 | Contato de confiança (nome + telefone de terceiro) | Opcional | Compartilhar viagem / emergência | Não | Legítimo interesse do titular; o terceiro é informado na 1ª mensagem |
| D14 | Dados de pagamento | Passageiro / motorista | Cobrança e repasse | Não | Contrato. **O Click não armazena PAN de cartão** — tokenização no PSP (PCI-DSS fica com o PSP). Chave Pix do motorista: guardada pelo PSP. |
| D15 | Registros de acesso (IP, data/hora, porta) | Todos | **Obrigação legal** | Não | Marco Civil, art. 15 (guarda de 6 meses) — art. 7º, II |
| D16 | Identificador do aparelho, push token, versão do app, crash logs | Todos | Operação, segurança (vínculo de aparelho), Sentry | Não | Legítimo interesse. **Configurar Sentry para não enviar localização, telefone, CPF** (scrubbing). |

**Menores de idade:** fora do MVP. Cadastro só para **18+** (checar data de nascimento do documento). Dados de crianças/adolescentes exigiriam art. 14 e outro desenho.

---

## 2. Minimização por desenho (regras de produto obrigatórias)

Cada regra abaixo vira critério de aceite para `backend` e `qa`.

### 2.1 Endereço e localização na busca (antes de assinar)
- **M1 — Endereço exato nunca sai do servidor antes da assinatura.** O passageiro informa o endereço; o servidor calcula o match; a resposta da busca traz só:
  - **ponto de embarque** (local público: esquina, ponto de ônibus, praça — escolhido pelo algoritmo, nunca a casa do motorista nem de outro passageiro);
  - distância a pé, horário de passagem, desvio, preço;
  - primeiro nome + inicial, foto (após verificação) e nota do motorista.
- **M2 — Rota base do motorista é ofuscada** na busca: polilinha **sem os primeiros e últimos ~500 m** e com origem/destino exibidos apenas como **bairro**. Sem isso, qualquer pessoa reconstitui a casa do motorista pela ponta da linha.
- **M3 — Coordenadas da busca são arredondadas** (ex.: grade de ~200 m) antes de qualquer log ou analytics.
- **M4 — A busca exige conta verificada** e tem limite de frequência (anti-scraping — ver `modelo-de-ameacas.md`, T4).

### 2.2 Após a assinatura
- **M5 — O motorista recebe o ponto de embarque**, não o endereço de casa do passageiro. Endereço residencial do passageiro **nunca** é mostrado ao motorista (não é necessário: o embarque é a ≤ 400 m).
- **M6 — Passageiros do mesmo grupo veem uns dos outros só primeiro nome + foto** e o próprio ponto de embarque (não o dos outros).
- **M7 — Telefone mascarado**: contato motorista↔passageiro por chat no app (ou número intermediado na Fase 2). Telefone real não é exibido.
- **M8 — Ao sair do grupo**, o acesso aos dados dos outros membros é revogado na hora (RLS por vínculo ativo).

### 2.3 Localização ao vivo
- **M9 — Localização do motorista só é transmitida na janela da viagem:** de *T − 15 min* antes da primeira coleta até o *check-out* do último passageiro (ou T + 30 min do horário previsto de chegada, o que vier primeiro). Fora da janela, o app **não envia** e o servidor **rejeita** (RLS + verificação na Edge Function).
- **M10 — Localização do passageiro** só é enviada: (a) nos ~10 min antes do embarque, para o check-in por proximidade; (b) durante a viagem, para detectar desvio e alimentar o "compartilhar viagem"; (c) no modo emergência.
- **M11 — Quem vê a localização ao vivo:** apenas membros do grupo **naquela viagem** e contatos de confiança com link temporário (expira no fim da viagem). Nunca exibida a outros usuários, nunca a terceiros.
- **M12 — Localização em segundo plano** só durante a viagem ativa, com notificação persistente ("Click em viagem — compartilhando localização") e encerramento automático. Ver exigências das lojas em `checklist-mvp.md`.
- **M13 — Precisão:** pedir precisão alta só na janela da viagem; fora dela, nada (não há "localização aproximada contínua" no Click).

### 2.4 Documentos e biometria
- **M14 — Verificação por fornecedor especializado** (ex.: serviço de KYC/liveness brasileiro) com contrato de operador (art. 39). Preferir o modelo em que **o Click recebe o resultado** (aprovado/reprovado + score) e **não guarda a imagem** além do prazo de revisão.
- **M15 — Template biométrico não é usado para nenhuma outra finalidade** (nada de reconhecimento facial em embarque, marketing, analytics).
- **M16 — Imagens de documentos** em bucket privado do Supabase Storage, criptografadas, acesso só por função de backoffice com log; nunca URL pública; URL assinada de curtíssima duração para o revisor.

---

## 3. Retenção

| Dado | Prazo | Justificativa | Depois |
|---|---|---|---|
| Endereços casa/trabalho, rotina | Enquanto a conta estiver ativa | Necessário ao serviço | Apagados em até 30 dias após exclusão da conta |
| Localização ao vivo (ponto a ponto) | **Não persistida** como histórico bruto no Realtime; trilha gravada só em tabela de viagem | — | — |
| Trilha GPS de cada viagem | **90 dias** | Disputas de cobrança (ciclo mensal + contestação), denúncias | Reduzida a resumo (km, duração, pontual sim/não) |
| Trilha de viagem com **denúncia/incidente** | Até o encerramento do caso + **5 anos** (prescrição CDC, art. 27; CC) | Exercício regular de direitos; cooperação com autoridades | Apagar ou anonimizar |
| Selfie / imagem do documento | **30 dias após a decisão** de verificação (ou o prazo contratual do fornecedor, se menor) | Revisão manual e contestação | Apagar; manter só resultado, data, fornecedor, hash |
| Template biométrico para reautenticação | Enquanto a conta estiver ativa | Antifraude (SIM swap, troca de aparelho) | Apagar com a conta |
| Resultado de antecedentes | Enquanto motorista ativo; renovar a cada 12 meses | Segurança | Apagar 6 meses após inativação |
| Registros de acesso (IP/data/hora) | **6 meses** (mínimo legal) | Marco Civil, art. 15 | Apagar (salvo ordem judicial) |
| Dados financeiros (cobranças, repasses, recibos) | **5 anos** | Obrigações fiscais/contábeis (CTN), CDC | Apagar |
| Avaliações | Enquanto a conta existir | Confiança | Anonimizar o autor ao excluir a conta |
| Conta excluída | Exclusão em até 30 dias, exceto o que tem obrigação legal acima | Art. 16 | — |
| Logs de aplicação / Sentry | 30–90 dias, **sem PII** | Operação | — |

Implementação: job agendado (pg_cron no Supabase) que aplica os prazos; teste automatizado que verifica que nenhuma trilha > 90 dias sem flag de incidente existe.

---

## 4. Direitos do titular (art. 18)

| Direito | Como o Click atende | Prazo |
|---|---|---|
| Confirmação e acesso | Tela "Meus dados" no app + exportação em JSON/PDF (perfil, rotina, viagens, pagamentos, avaliações recebidas sem identificar o autor) | Formato simplificado imediato; completo em até 15 dias (art. 19) |
| Correção | Edição no app; documento/nome exigem nova verificação | Imediato |
| Anonimização, bloqueio, eliminação | **Excluir conta no app** (exigência também da Apple e do Google) | 30 dias, salvo retenções legais |
| Portabilidade | Exportação estruturada | 15 dias |
| Informação sobre compartilhamento | Lista de operadores na política de privacidade | — |
| Revogação de consentimento | Toggle de "gênero para preferência só mulheres", marketing | Imediato |
| **Revisão de decisão automatizada (art. 20)** | Verificação de identidade reprovada e **bloqueio automático por antifraude** → botão "pedir revisão humana" | Resposta em até 5 dias úteis |
| Oposição | Canal do encarregado | 15 dias |

Canal: **privacidade@click.app** (placeholder — domínio a definir) + formulário no app. Toda solicitação registrada com protocolo.

---

## 5. Compartilhamento com terceiros (operadores)

| Operador | Dados | Observação |
|---|---|---|
| Supabase (banco, auth, storage, realtime) | Todos | **Região São Paulo (sa-east-1)** para evitar transferência internacional do banco. Contrato/DPA. |
| Provedor de SMS (via Supabase Auth: Twilio/MessageBird/Vonage) | Telefone, conteúdo do OTP | Provável transferência internacional |
| Fornecedor de KYC/liveness | Documento, selfie | Preferir fornecedor com processamento no Brasil |
| PSP (Asaas/Pagar.me) | Nome, CPF, e-mail, telefone, dados de pagamento, chave Pix do motorista | O PSP é controlador próprio para KYC/PLD |
| Sentry, EAS (Expo) | Crash logs, device | Configurar scrubbing de PII; transferência internacional |
| Google Maps (Android) / Apple Maps | Coordenadas exibidas no mapa | Enviar o mínimo; OSRM próprio para cálculo de rota (não sai dos nossos servidores) |
| Seguradora (APP) | Dados do sinistro | Só quando houver sinistro |
| Autoridades | Mediante ordem judicial ou requisição legal; em emergência com risco à vida, proativamente | Registrar cada entrega |

**Transferência internacional:** desde 23/08/2025 os contratos com operadores no exterior que usem cláusulas-padrão precisam ter **as cláusulas-padrão da ANPD (Res. CD/ANPD nº 19/2024, Anexo II) incorporadas** ([Mayer Brown](https://www.mayerbrown.com/pt/insights/publications/2025/08/end-of-grace-period-implementation-of-brazils-standard-contractual-clauses-in-international-transfers-of-personal-data); [Migalhas — fiscalização](https://www.migalhas.com.br/quentes/449475/envio-de-dados-ao-exterior-entra-no-radar-fiscalizatorio-da-anpd)). Ação: levantar, para cada fornecedor (SMS, Sentry, Expo, KYC), se o DPA já contém as cláusulas da ANPD; se não, priorizar fornecedores com hospedagem no Brasil.

**Nunca:** vender dados, compartilhar rotas/endereços para publicidade, ou entregar dados de localização a "parceiros" de mobilidade/varejo. Dados agregados de impacto (carros evitados, CO₂) só **anonimizados e agregados** por bairro com k ≥ 20.

---

## 6. Encarregado (DPO)

- A Res. CD/ANPD nº 18/2024 regulamenta o encarregado ([DOU 17/07/2024 via TSE](https://sintse.tse.jus.br/documentos/2024/Jul/17/diario-oficial-da-uniao-secao-1/autoridade-nacional-de-protecao-de-dados-resolucao-no-18-de-16-de-julho-de-2024-aprova-o-regulamento); [texto](https://www.tjba.jus.br/extrajudicial/wp-content/uploads/2024/08/RESOLUCAO-ANPD-No-18-Encarregado-de-Dados.pdf)). Agentes de pequeno porte podem ser dispensados (Res. 2/2022), **mas a dispensa não vale para quem faz tratamento de alto risco** — que é o nosso caso ([Migalhas — quem pode ser DPO](https://www.migalhas.com.br/depeso/417144/quem-pode-ser-meu-dpo-duvidas-de-empresarios-sobre-a-lgpd)).
- **Decisão recomendada:** indicar encarregado **antes do primeiro teste com usuários reais** (Fase 1). Pode ser um sócio com treinamento ou um serviço de DPO externo ("DPO as a service"), com **substituto formalmente designado** (exigência da Res. 18/2024).
- Divulgar nome (ou nome do serviço) e canal de contato **na política de privacidade e no app** (art. 41, §1º).
- Atribuições mínimas no Click: responder titulares; ser o ponto de contato com a ANPD; revisar RIPD a cada nova funcionalidade que use localização, biometria ou dado de terceiros; coordenar resposta a incidentes.

---

## 7. RIPD — Relatório de Impacto à Proteção de Dados

Obrigatório na prática (alto risco + dado sensível; ANPD pode exigir — art. 38). Fazer **versão 1 antes do teste da Fase 1** e atualizar antes do beta público.

Estrutura proposta (preencher em `docs/seguranca/ripd.md` quando o backend estiver definido):

1. **Descrição do tratamento:** fluxos D1–D16, sistemas (app Expo, Supabase, Edge Functions, OSRM, PSP, KYC), operadores, transferências.
2. **Necessidade e proporcionalidade:** por que cada dado é necessário; alternativas menos invasivas consideradas (ex.: ponto de embarque em vez de endereço; resultado de antecedentes em vez da certidão inteira; não guardar selfie).
3. **Riscos aos titulares** (probabilidade × impacto):
   - Perseguição/stalking a partir de rota e horários (alto × alto)
   - Vazamento de endereços em massa via falha de RLS / scraping (médio × alto)
   - Uso indevido de biometria / vazamento de documentos (baixo × alto)
   - Discriminação em avaliações / preferência "só mulheres" mal implementada (médio × médio)
   - Exposição de contatos de confiança (baixo × médio)
   - Decisão automatizada injusta (bloqueio antifraude) (médio × médio)
4. **Medidas:** remeter às seções 2 e 3 deste documento e a `modelo-de-ameacas.md`.
5. **Risco residual e aceite** pelo encarregado e pelo líder técnico.

---

## 8. Incidentes de segurança

- Res. CD/ANPD nº 15/2024 (comunicação de incidente): comunicar à ANPD e aos titulares **em até 3 dias úteis** quando o incidente puder acarretar risco ou dano relevante — vazamento de endereço/localização/documento/biometria **sempre** entra nessa categoria para o Click.
- Plano mínimo: (1) conter (revogar chaves, desligar endpoint); (2) avaliar escopo pelos logs; (3) comunicar ANPD + titulares com orientação prática ("mude o horário/ponto de embarque", "fique atento a contatos que citem seu endereço"); (4) registro do incidente guardado por 5 anos.
- Ensaiar uma vez (tabletop) antes do beta público.

---

## 9. Política de privacidade — conteúdo obrigatório

Linguagem simples, em camadas (resumo de 1 tela + texto completo), publicada em URL pública (exigida pelas duas lojas) e acessível no app sem login:

- Quem é o controlador (razão social, CNPJ, endereço) e o encarregado.
- Cada dado da tabela D1–D16, com finalidade e base legal.
- **Seção destacada sobre localização**: quando é coletada (só na janela da viagem), quem vê, por quanto tempo fica guardada.
- **Seção destacada sobre biometria**: para que serve, que não é usada para mais nada, prazo de exclusão, fornecedor.
- Operadores e transferência internacional.
- Retenção (tabela da seção 3).
- Direitos e como exercê-los; revisão de decisão automatizada.
- Data da última atualização e histórico de versões.

Consentimentos específicos (telas separadas, nunca pré-marcados): gênero para "só mulheres"; marketing; contato de confiança (aviso).
