# Click — Análise regulatória (Brasil / Florianópolis)

> **Aviso importante:** este documento é uma análise técnica de produto feita pela equipe, com base em legislação e decisões públicas consultadas em dezembro de 2026. **Não é parecer jurídico.** Antes de cobrar o primeiro real de um usuário real, ele precisa ser revisado por advogado(a) com experiência em mobilidade urbana, direito do consumidor e meios de pagamento. As perguntas para essa revisão estão na seção 10.

Responsável: agente `seguranca`. Última revisão: 2026-12-10.

---

## 1. Veredito resumido

1. **O Click pode operar como "carona com rateio de custos"** — mesma tese que sustenta o BlaBlaCar no Brasil e que já foi aceita por tribunais (TJ-SP 2020, Turma Recursal Fazendária do RJ 2024, TJ-PR). A linha que separa carona de transporte clandestino é **o motorista não ter lucro**: ele divide o custo de um trajeto que faria de qualquer jeito.
2. **Dois traços do nosso modelo puxam para o lado errado da linha:** (a) **habitualidade** — a viagem é diária e por assinatura; (b) **o dinheiro do passageiro é repassado ao motorista pelo app** (no caso do BlaBlaCar julgado pelo TJ-SP, um dos argumentos foi justamente que a assinatura cobrada *não* era repassada ao motorista).
3. Se o Click for enquadrado como **transporte remunerado privado individual** (Lei 12.587/2012, art. 4º, X, incluído pela Lei 13.640/2018), passam a valer regras que nossos motoristas não cumprem (CNH com "exerce atividade remunerada", INSS, regras municipais, credenciamento). O risco direto para o motorista é a autuação do **CTB art. 231, VIII** (gravíssima, R$ 293,47, 7 pontos e **remoção do veículo**).
4. **Conclusão:** risco **médio, mitigável pelo desenho do produto.** O preço precisa ser *demonstravelmente* um rateio de custo (com teto por km e com o motorista arcando com a sua cota), o motorista só pode oferecer o trajeto que já faz, e o Click deve ser remunerado por uma taxa de plataforma separada e explícita. Sem isso, o risco vira alto.

---

## 2. O que diz a lei

### 2.1 Política Nacional de Mobilidade Urbana — Lei 12.587/2012 (com a Lei 13.640/2018)
Fonte: [Lei 12.587/2012 (Planalto)](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2012/lei/l12587.htm) · [Lei 13.640/2018 (Planalto)](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13640.htm)

| Dispositivo | O que diz (resumo) | Relevância para o Click |
|---|---|---|
| Art. 4º, X (1º inciso X) | **Transporte motorizado privado**: viagens individualizadas em veículos particulares. | É onde a carona sem lucro se encaixa: uso privado do carro. |
| Art. 4º, X (2º inciso X, Lei 13.640) | **Transporte remunerado privado individual de passageiros**: serviço **remunerado**, não aberto ao público, para viagens **individualizadas ou compartilhadas**, solicitadas por usuários cadastrados em aplicativos. | A descrição "compartilhadas, via app, usuários cadastrados" bate com o Click. O que nos separa é **não ser "serviço remunerado"** — só rateio de custo. |
| Art. 11-A | Município regulamenta e fiscaliza; diretrizes: tributos municipais, seguro **APP** (e DPVAT), motorista contribuinte do INSS. | Se enquadrado, Florianópolis pode exigir tudo isso. |
| Art. 11-B | Motorista precisa de CNH B+ com observação de **atividade remunerada (EAR)**, veículo nos requisitos municipais, CRLV, certidão negativa de antecedentes. Parágrafo único: sem isso é **transporte ilegal de passageiros**. | Nossos motoristas comuns não têm EAR. Enquadramento = ilegalidade. |

> Observação: o DPVAT/SPVAT citado no art. 11-A **não existe hoje** — a LC 211/2024 revogou o SPVAT a partir de 31/12/2024 ([parecer AGU/PFE-SUSEP](https://www.gov.br/agu/pt-br/composicao/procuradoria-geral-federal-1/subprocuradoria-federal-de-consultoria-juridica/parecer-referencial-no-0002-2025-cgaad-pfe-susep-sede-pgf-agu.pdf); [Migalhas](https://www.migalhas.com.br/quentes/422306/lula-sanciona-lei-que-impede-retomada-do-dpvat-em-2025)). Vítimas de acidente só têm cobertura se houver **seguro privado** — mais um motivo para o Click contratar APP (seção 6).

### 2.2 Código de Trânsito Brasileiro — art. 231, VIII
Fonte: [CTB compilado (Planalto)](https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm)

- Infração: "efetuando transporte remunerado de pessoas ou bens, quando não for licenciado para esse fim" (redação da Lei 13.855/2019).
- **Gravíssima** → multa **R$ 293,47** (art. 258, I), **7 pontos** (art. 259, I), medida administrativa **remoção do veículo**.
- Na prática, a fiscalização (blitz, denúncia de taxistas/motoristas de app) olha para **habitualidade, organização e lucro**; carona com rateio esporádico e sem lucro em regra não é autuada ([Doutor Multas — art. 231, VIII](https://doutormultas.com.br/?p=48149)).
- **Quem paga a conta é o motorista**, não o Click. Uma autuação com remoção do carro destrói a confiança no produto em uma semana. Isso precisa entrar no onboarding do motorista (seção 7).

### 2.3 Código Civil — carona "gratuita" × contrato de transporte
- **Art. 736:** não se subordina às regras do contrato de transporte o feito **gratuitamente, por amizade ou cortesia**; o parágrafo único diz que **não é gratuito** quando o transportador aufere vantagens indiretas.
- **Súmula 145 do STJ:** no transporte de simples cortesia, o transportador só responde por dano ao passageiro com dolo ou culpa grave.
- **Consequência para o Click:** carona com rateio **não é "cortesia"**. Em um acidente, é provável que se aplique a responsabilidade **objetiva** do transportador (art. 734) ao motorista, e o Click pode ser chamado como integrante da cadeia de fornecimento pelo **CDC** (arts. 7º, parágrafo único, e 14). Isso não torna a carona ilegal, mas **exige seguro** e termos de uso bem escritos.

### 2.4 Jurisprudência sobre carona com rateio (BlaBlaCar e similares)

| Decisão | Resultado | Critério que importa para nós |
|---|---|---|
| TJ-SP, 1ª Câm. Dir. Público, Ap. 1044455-44.2018.8.26.0053 (2020) — empresa de ônibus × Artesp/BlaBlaCar ([Migalhas](https://www.migalhas.com.br/quentes/318634/app-de-carona-solidaria-blablacar-nao-se-confunde-com-transporte-publico-intermunicipal); [ConJur](https://www.conjur.com.br/?p=422751)) | Carona solidária **não é transporte intermunicipal** nem "carona paga". | (1) **ausência de lucro**; (2) valor é **divisão de custos**, não tarifa; (3) a assinatura cobrada pela plataforma **não era repassada ao motorista**. O Click repassa — precisamos compensar com prova de custo. |
| 2ª Turma Recursal Fazendária do RJ (dez/2024) (ConJur, 11/12/2024, "Carona por meio de aplicativo não é transporte irregular de passageiros" — o link curto do buscador não abriu a matéria; localizar o número do processo antes de citar externamente) | Anulou multa de motorista parado em blitz com passageiros de app de carona. | Valor simbólico de divisão de despesas; o valor **não ia para a plataforma**. |
| TJ-PR (2026) — BlaBlaCar mantido no estado ([Bem Paraná](https://www.bemparana.com.br/noticias/economia/justica-do-parana-confirma-legalidade-da-blablacar-e-assegura-continuacao-das-caronas-no-estado/)) | Mantida a operação; mérito pendente; a decisão **não** chancelou "caronas comerciais". | Fronteira = caráter comercial. |
| Detro-RJ trata o serviço como ilegal ([Diário do Rio](https://diariodorio.com/alta-nas-passagens-impulsiona-blablacar-no-rio-mas-detro-trata-servico-como-ilegal/)); ANTT (nota de 2014) considera ilegal app que **fixa valor** ([ANTT](https://www.gov.br/antt/pt-br/assuntos/noticias/antt-esclarece-sobre-uso-de-aplicativos-conhecidos-como-carona)) | Posição de órgãos fiscalizadores. | Mostra que **a tese não é pacífica**; a posição do fiscal na rua pode ser mais dura que a dos tribunais. ANTT cuida de interestadual — não é nosso caso, mas o raciocínio pode ser copiado por órgão municipal. |
| STF — ADPF 449 e RE 1.054.110 (Tema 967) ([análise FGV](https://periodicos.fgv.br/rda/article/download/85150/80518/186928)) | Município **não pode proibir** o transporte individual por aplicativo; pode regulamentar dentro dos parâmetros federais. | Protege contra proibição pura; não protege contra exigências regulatórias se formos enquadrados como transporte remunerado. |

**Referência internacional útil (França):** o Code des transports, art. L3132-1, define covoiturage como uso comum de veículo **sem remuneração além do partage des frais**, com duas condições cumulativas: o trajeto é feito **por conta do próprio motorista** e o valor se limita ao custo; o baremo quilométrico fiscal serve de teto ([economie.gouv.fr/DGCCRF](https://www.economie.gouv.fr/dgccrf/covoiturage-reglementation-applicable); [ecologie.gouv.fr](https://www.ecologie.gouv.fr/politiques-publiques/covoiturage-france-ses-avantages-reglementation-vigueur)). **É exatamente o desenho que recomendamos copiar como autorregulação** (seção 5).

### 2.5 Florianópolis
- A Prefeitura enviou à Câmara, por volta de **junho/2026**, um projeto de lei complementar que atualiza as regras dos aplicativos de transporte: **credenciamento das plataformas** no município, dados de motoristas e veículos atualizados, **recibos detalhados**, cadastro municipal do motorista, CNH com EAR, certidões e curso ([O Povo](https://opovo.com.br/trends/uber-e-99-podem-ter-novas-regras-no-brasil-com-mudancas-para-motoristas-passageiros-e-plataformas/); [TNH1](https://www.tnh1.com.br/tnh1-variedades/depois-de-4-anos-novas-regras-podem-mudar-completamente-o-transporte-por-app-no-brasil/); [Portal de Prefeitura](https://portaldeprefeitura.com.br/trends/novas-regras-podem-impactar-diretamente-o-transporte-por-aplicativo-no-brasil/)). A ACIF se manifestou contra ([ACIF](https://www.acif.org.br/?p=10914)).
- **Não encontramos confirmação de aprovação** até a data deste documento, nem menção a carona/rateio no texto divulgado. **Ação:** acompanhar a tramitação na Câmara Municipal de Florianópolis e no Diário Oficial do Município; pedir ao advogado que leia o texto integral e verifique se há definição de "carona" ou exceção para compartilhamento sem lucro.
- Táxi é regido pela LC municipal 729/2022 ([Normas Brasil](https://www.normasbrasil.com.br/norma/lei-complementar-729-2022-florianopolis_433257.html)) — não se aplica a nós, mas sindicatos de táxi e de motoristas de app são os denunciantes mais prováveis.

### 2.6 Legislação federal em tramitação
- **PLP 12/2024** (trabalho de motoristas de aplicativo): até mar/2026 estava em comissão especial na Câmara, sem confirmação de votação ([Câmara — PLP 12/2024](https://www.camara.leg.br/propostas-legislativas/2419243); [Senado](https://www12.senado.leg.br/noticias/infomaterias/2025/05/sem-consenso-regulacao-de-motoristas-de-aplicativo-e-desafio-para-o-congresso)). Trata de motoristas **profissionais**; se aprovado, a definição de "trabalhador de plataforma" deve ser lida com atenção para garantir que motorista de carona sem lucro fique fora.
- No Senado (CCT, mai/2026) houve aprovação de medidas de segurança para usuários e motoristas de app ([Senado](https://www12.senado.leg.br/noticias/videos/2026/05/cct-aprova-medidas-de-seguranca-para-usuarios-e-motoristas-de-aplicativo)) — bom insumo para `seguranca-usuario.md`.

---

## 3. Carona com rateio × transporte remunerado: o teste prático

Usaremos este teste interno em toda decisão de produto. Se alguma resposta cair na coluna da direita, a funcionalidade **não sai**.

| Pergunta | Carona com rateio (OK) | Transporte remunerado (proibido para nós) |
|---|---|---|
| O motorista faria a viagem mesmo sem passageiros? | Sim — é o trajeto casa↔trabalho dele. | Não — ele sai para buscar passageiro. |
| Quem define o destino? | O motorista (é o destino dele). | O passageiro. |
| Quanto o motorista recebe? | **Menos ou igual ao custo** do trajeto, já descontada a cota dele. | Custo + margem / "ganho". |
| O preço varia com demanda/horário? | Não. Fórmula de custo, fixa e pública. | Sim (dinâmica, leilão). |
| Quantas viagens por dia? | 1 ida + 1 volta (a rotina dele). | Várias, sob demanda. |
| Comunicação do app ao motorista | "Divida os custos do seu trajeto." | "Ganhe dinheiro dirigindo." |
| Onde vai o dinheiro do Click? | Taxa de plataforma separada, paga pelo passageiro. | Percentual sobre a "corrida" do motorista. |

---

## 4. Como enquadrar a assinatura mensal

A assinatura é o diferencial do produto e também o ponto mais sensível. Proposta de enquadramento:

1. **O que o passageiro compra do Click:** acesso à plataforma (match, rota, segurança, suporte, seguro) durante 30 dias → **taxa de plataforma** (receita do Click, com nota fiscal de serviço).
2. **O que o passageiro paga ao motorista (via Click, como intermediário de pagamento):** a **cota de rateio** dos custos do trajeto compartilhado nos dias úteis do período → **não é receita do Click** e não é "tarifa"; é ressarcimento de despesa entre particulares.
3. **No checkout e no recibo, as duas parcelas aparecem separadas**, com a memória de cálculo da cota (km compartilhados × custo/km × dias ÷ ocupantes).
4. **Repasse por viagem realizada:** a cota do dia só é liberada ao motorista quando a viagem acontece (check-in com PIN). Se o motorista não vai (férias, doença), a cota volta como crédito/estorno ao passageiro. Isso reforça que o pagamento é *pela divisão de um custo que existiu*, e não um "salário" mensal.
5. **Nunca** chamar de "mensalidade do motorista", "salário", "ganhos", "corrida", "tarifa", "passagem". Vocabulário obrigatório: **"rateio"**, **"cota"**, **"divisão de custos"**, **"taxa da plataforma"**.

---

## 5. Recomendações concretas de produto

Prioridade: **[P0]** obrigatório antes de cobrar qualquer valor · **[P1]** antes do beta público · **[P2]** desejável.

### 5.1 Preço = custo (teto por km)
- **[P0]** **Fórmula corrigida** (a do `01-equipe-e-plano.md` divide por "ocupantes" sem dizer se o motorista conta): a cota de cada passageiro deve ser

  `cota_mensal = custo_km × km_compartilhados × dias_com_viagem ÷ (passageiros + 1)`

  O **"+1" é o motorista**, que paga a própria parte. Assim o motorista, mesmo com o carro cheio (4 passageiros), recupera no máximo **4/5 do custo** do trecho compartilhado — e **nunca lucra**. Este é o argumento mais forte que podemos levar a um juiz ou fiscal.
- **[P0]** **`custo_km` com teto público e auditável**, composto de combustível (preço médio da ANP em Florianópolis ÷ consumo médio da categoria do carro) + desgaste (pneus, óleo, manutenção) + pedágio/estacionamento quando houver. Exemplo de ordem de grandeza: gasolina ~R$ 6,30/L ÷ 12 km/L ≈ R$ 0,53/km + desgaste ~R$ 0,25/km ≈ **R$ 0,78/km**. Proposta de **teto rígido: R$ 0,90/km** (revisado trimestralmente pelo índice ANP, nunca por demanda). Publicar a metodologia numa página "Como calculamos o preço".
- **[P0]** **Sem preço livre definido pelo motorista.** No máximo um botão "cobrar menos" (desconto), nunca "cobrar mais".
- **[P0]** **Km compartilhados**, não o trajeto inteiro do motorista: o passageiro paga só a parte em que está no carro (+ fração do desvio).
- **[P1]** **Teto de valor mensal por motorista**: soma das cotas recebidas ≤ custo total estimado do trajeto mensal dele (ida+volta). Se a soma ultrapassar, o app reduz as cotas automaticamente. Alarme interno se um motorista se aproximar do teto.
- **[P0]** **Taxa Click (15%) cobrada do passageiro, separada**, e não descontada do motorista. Isso evita a leitura de que o Click "intermedia uma corrida e tira comissão".

### 5.2 Motorista só oferece o trajeto que já faz
- **[P0]** **Uma rota base por motorista** (casa → trabalho/faculdade, e volta), com endereço de origem e destino verificados por **comprovante simples** (comprovante de residência + crachá, holerite, declaração do empregador ou matrícula). No MVP, autodeclaração + checagem manual por amostragem.
- **[P0]** **Máximo de 1 grupo por sentido** (ida e volta) e **até 4 passageiros** por grupo. Nada de "segundo turno".
- **[P0]** **Desvio máximo de 8 min** (já está no plano) — também é argumento regulatório: o motorista não "vai buscar" o passageiro.
- **[P1]** **Trocas de rota base limitadas** (ex.: 1 a cada 60 dias, com novo comprovante). Motorista que troca rota toda semana está procurando passageiro, não dividindo custo.
- **[P1]** **Detecção de padrão profissional:** CNH com EAR, carro com placa de aluguel, conta também ativa como motorista Uber/99 informada, múltiplas rotas, horários "de pico" fora da própria rotina → revisão manual e, se preciso, bloqueio (motoristas profissionais estão fora do escopo do MVP, conforme `00-visao-do-produto.md`).
- **[P0]** **Sem viagens avulsas sob demanda** no MVP (já fora do escopo — manter).

### 5.3 Termos de uso e comunicação
- **[P0]** Termos de uso com cláusulas explícitas: (a) o Click é **plataforma de intermediação de caronas** entre particulares, não empresa de transporte; (b) o motorista declara que **faz o trajeto por conta própria** e que **não exerce transporte remunerado** pelo Click; (c) o valor é **rateio de custos**, sem lucro; (d) proibição de cobrar valor adicional por fora; (e) responsabilidades e seguro; (f) foro e canal de atendimento (CDC).
- **[P0]** **Marketing alinhado:** proibido "ganhe dinheiro", "renda extra", "seja motorista Click" (o agente `marketing` precisa receber esta lista). Permitido: "divida os custos do seu trajeto", "seu carro, seu caminho, menos gasto".
- **[P1]** Tela de onboarding do motorista explicando, em linguagem simples, por que existe o teto e o que é o art. 231, VIII.

### 5.4 Recibo como "rateio"
- **[P0]** Recibo mensal ao passageiro com **duas linhas separadas**: "Taxa de serviço da plataforma Click" (com NFS-e) e "Rateio de custos do trajeto — repassado a [primeiro nome do motorista]" com memória de cálculo.
- **[P0]** Demonstrativo mensal ao motorista: "Rateio recebido: R$ X · Custo estimado do seu trajeto: R$ Y · Sua cota: R$ Y − X". **A linha "sua cota" sempre positiva** é a prova documental de ausência de lucro.
- **[P1]** O projeto de lei de Florianópolis prevê "recibos detalhados" — nosso recibo já atende ao espírito disso.

---

## 6. Seguro

| Seguro | Situação | Recomendação |
|---|---|---|
| **APP — Acidentes Pessoais de Passageiros** | Obrigatório por lei só para transporte remunerado (art. 11-A, II). Para carona, não há obrigação legal, mas há exposição: CC art. 734/736 + CDC. Uber mantém apólice APP coletiva (Chubb, SUSEP) cobrindo todas as viagens ([Uber](https://www.uber.com/pt-BR/drive/insurance/)). | **[P0]** **Click contrata APP coletivo** (morte acidental, invalidez, DMHO) cobrindo **passageiros e motorista** durante a janela da viagem (check-in → check-out). Custo embutido na taxa de plataforma. Seguradora autorizada pela SUSEP. Antes da Fase 2 (primeira cobrança). |
| **Seguro auto do motorista** | Muitas apólices de auto **excluem uso para transporte remunerado** ou exigem declaração de uso. O enquadramento de rateio provavelmente não é "remunerado", mas a seguradora pode discordar após um sinistro. | **[P1]** No onboarding: alerta para o motorista **informar sua seguradora** que faz carona solidária com rateio. Fase 2: buscar parceria com seguradora para endosso "carona com rateio". |
| **RCF-V** (responsabilidade civil facultativa) | Cobre danos a terceiros. | **[P2]** Incentivar (não exigir) que o motorista tenha. |
| **DPVAT/SPVAT** | Extinto (LC 211/2024). | Não há cobertura pública → reforça a necessidade do APP. |
| **Responsabilidade civil da plataforma** (E&O / cyber) | — | **[P2]** Fase 3, ao escalar. |

---

## 7. Tributação do repasse

> Tema para **contador + advogado tributarista**. Não encontramos manifestação da Receita Federal específica sobre rateio de carona entre pessoas físicas.

- **Motorista (pessoa física):** se o valor for **ressarcimento de despesa** (≤ custo efetivo), a tese é de que **não há acréscimo patrimonial** e, portanto, não há renda tributável pelo IRPF. Rateio bem documentado é tratado como ressarcimento, não receita, no âmbito de pessoas jurídicas ([Jus — rateio de despesas](https://jus.com.br/artigos/17765/rateio-de-despesas-e-incidencia-tributaria)); a extensão para PF é **interpretação**, não regra. Por isso o demonstrativo "custo × rateio" (5.4) é também peça tributária. Se houver lucro, o excedente seria rendimento sujeito a carnê-leão, como ocorre com motoristas de aplicativo ([Contábeis](https://www.contabeis.com.br/noticias/57239/motoristas-de-aplicativos-precisam-pagar-o-carne-leao/)).
- **INSS:** contribuinte individual só se houver atividade remunerada. Mais um motivo para o teto.
- **Click (pessoa jurídica):** a **taxa de plataforma** é receita de serviço → **ISS** (provável enquadramento LC 116/2003, item 10.02 — intermediação — ou 1.03/1.09; enquadramento discutido; município competente pode ser o do estabelecimento prestador) ([LC 116/2003](https://planalto.gov.br/ccivil_03/leis/lcp/lcp116.htm); [ConJur — ISS sobre apps](https://www.conjur.com.br/2018-set-18/opiniao-iss-servicos-transporte-via-appe-pls49317//?print=1)) + IRPJ/CSLL/PIS/COFINS conforme regime (Simples Nacional provavelmente).
- **Cota de rateio repassada:** **não deve ser contabilizada como receita do Click** (é valor de terceiro em trânsito). Isso só se sustenta se o fluxo de pagamento for split (seção 8). Se o dinheiro passar pela conta do Click, o Fisco pode tributar o bruto.
- **Reforma tributária (LC 214/2025 — IBS/CBS):** a reforma traz regras específicas para **plataformas digitais**, inclusive responsabilidade pelo recolhimento em operações intermediadas. **Pergunta aberta para o tributarista:** a cota de rateio entre particulares não contribuintes é "operação com bens/serviços" para IBS/CBS? A plataforma terá obrigação acessória de informar os repasses? (ver a menção à LC 214/2025 na [versão atualizada da LC 116 na Câmara](https://www2.camara.leg.br/legin/fed/leicom/2003/leicomplementar-116-31-julho-2003-492028-normaatualizada-pl.html)).

---

## 8. Intermediação de pagamentos (split, custódia, Banco Central)

**Risco:** o fluxo "passageiro paga o mês → dinheiro fica retido → é liberado ao motorista conforme as viagens" é, na prática, **custódia de recursos de terceiros**. Se o Click receber o dinheiro na própria conta e depois repassar, ele passa a agir como **instituição de pagamento / subcredenciador**, atividade regulada pelo Banco Central (Lei 12.865/2013; Resoluções BCB 80/2021 e 150/2021, esta alterada pela Res. BCB 522/2025, que define subcredenciador). O BC passou a tratar marketplaces que intermedeiam pagamentos como subcredenciadores e há mudanças em discussão na Res. BCB 80 ([Consumidor Moderno](https://consumidormoderno.com.br/banco-central-marketplace/); [Voto BCB 111/2025](https://normativos.bcb.gov.br/Votos/BCB/2025111/Voto_do_BC_111_2025.pdf); [Res. BCB 522/2025](https://www.legisweb.com.br/legislacao/?id=486238); [Res. BCB 80/2021](https://www.legisweb.com.br/legislacao/?id=411674)).

**Recomendação:**
1. **[P0]** **O Click nunca toca no dinheiro.** Usar PSP **autorizado pelo BC** (Asaas, Pagar.me ou equivalente — decisão da Fase 2) com **subconta para cada motorista** e **split na origem**: no momento do pagamento, a cota do motorista já nasce na subconta dele e a taxa do Click na conta do Click.
2. **[P0]** **Retenção/custódia feita pelo PSP**, com o recurso dele (liberação agendada/condicional, escrow do PSP), e não por saldo mantido na conta do Click. Confirmar contratualmente com o PSP quem é o custodiante e que o Click não é "titular" dos recursos.
3. **[P0]** **Sem carteira/saldo pré-pago no Click** (já está fora do escopo do MVP — manter; carteira é o gatilho clássico de instituição emissora de moeda eletrônica).
4. **[P1]** **KYC do motorista é do PSP** (CPF, conta/chave Pix em nome do próprio motorista). Proibir chave Pix de terceiro (antifraude e antilavagem).
5. **[P1]** **Estornos e ausências:** regra clara (ex.: ausência do motorista → estorno da cota do dia ao passageiro; ausência do passageiro sem aviso até X h antes → cota é devida, porque o custo do motorista existiu). Publicar nos termos (CDC, art. 6º, III).
6. **[P1]** Antes de escalar o volume, pedir ao advogado uma leitura da Res. BCB 80/2021 atualizada para confirmar se o arranjo (subcontas do PSP) dispensa o Click de autorização própria.

---

## 9. Matriz de riscos regulatórios

| # | Risco | Probabilidade | Impacto | Mitigação principal |
|---|---|---|---|---|
| R1 | Motorista autuado pelo art. 231, VIII (blitz/denúncia) com remoção do carro | Média | Alto (motorista e reputação) | Teto de preço + demonstrativo de custo; motorista carrega o "comprovante de rateio" no app; suporte jurídico ao motorista (modelo de recurso administrativo) na Fase 2. |
| R2 | Município (Florianópolis) enquadrar o Click como plataforma de transporte remunerado e exigir credenciamento | Média (PLC em tramitação) | Alto | Acompanhar o PLC; contato institucional com a Prefeitura (pauta ESG / menos carros); pleitear exceção expressa para carona sem lucro. |
| R3 | Motorista "vira profissional" (várias rotas, lucro) | Média | Alto | 1 rota base, 1 grupo por sentido, teto mensal, detecção de padrão. |
| R4 | Click caracterizado como instituição de pagamento sem autorização | Baixa (se split no PSP) / Alta (se conta própria) | Alto | Split na origem, custódia do PSP, sem carteira. |
| R5 | Ação de responsabilidade civil por acidente (CC 734 + CDC) | Baixa | Alto | Seguro APP coletivo; termos; verificação de motorista e veículo. |
| R6 | Questionamento tributário (repasse tratado como receita do Click ou renda do motorista) | Baixa/Média | Médio | Split + recibos separados + demonstrativo custo × rateio. |
| R7 | Ação de sindicatos de táxi/app ou de empresas de ônibus (concorrência desleal) | Média | Médio | Mesmos argumentos do TJ-SP 2020; documentação de custo. |
| R8 | Reclassificação trabalhista (vínculo) | Muito baixa | Médio | Motorista não é remunerado, define a própria rota e horário. |

---

## 10. Perguntas para o advogado

1. Com a assinatura mensal e o repasse ao motorista pela plataforma, a tese de "carona com rateio" ainda se sustenta à luz do art. 4º, X, da Lei 12.587/2012 e das decisões do TJ-SP (2020) e TJ-RJ (2024)? O que no nosso desenho mais enfraquece a tese?
2. A fórmula `custo ÷ (passageiros + 1)` com teto por km é suficiente como prova de ausência de lucro? Qual metodologia de custo/km (ANP, tabela de desgaste, baremo) é mais defensável?
3. O habitual (diário, recorrente) desnatura a carona? Há precedente sobre carona recorrente casa–trabalho (vanpool/carpool corporativo) no Brasil?
4. O texto do PLC de Florianópolis (2026) alcança plataformas de carona sem lucro? Vale propor emenda com exceção expressa? Qual órgão municipal fiscaliza?
5. O Click deve se credenciar no município de forma preventiva, ou isso seria confissão de que é transporte remunerado?
6. Qual a responsabilidade civil do Click em acidente (CDC × CC 736)? Que cláusulas dos termos de uso são válidas e quais seriam consideradas abusivas?
7. O APP coletivo contratado pela plataforma cobre adequadamente? Que capitais segurados são razoáveis? Precisamos de RC da plataforma já no beta?
8. O split com subcontas no PSP, com retenção até a viagem, dispensa o Click de autorização como instituição de pagamento (Res. BCB 80/2021 e alterações)? Quais cláusulas exigir no contrato com o PSP?
9. A cota repassada é renda tributável do motorista (IRPF/INSS) se ≤ custo? Como fica sob IBS/CBS (LC 214/2025)? Há obrigação acessória de informar repasses à Receita?
10. Qual código de serviço (LC 116) e município para o ISS da taxa de plataforma?
11. Podemos exigir certidão de antecedentes criminais de motoristas (e de passageiros?) sem violar LGPD e a jurisprudência do TST sobre antecedentes?
12. Regras de ausência/cancelamento (cota devida se o passageiro faltar sem aviso) são válidas perante o CDC?
13. Como responder a uma autuação do art. 231, VIII contra um motorista nosso? O Click pode/deve oferecer defesa?
14. Plano corporativo (Fase 3): se a empresa paga o rateio pelo funcionário, muda o enquadramento?
