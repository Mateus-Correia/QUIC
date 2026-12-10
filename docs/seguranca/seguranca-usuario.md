# Click — Segurança física de passageiros e motoristas

> "Confiança é o produto" (`00-visao-do-produto.md`, princípio 2). Este documento define **o que o app faz** para que duas pessoas que não se conhecem entrem no mesmo carro todos os dias com segurança. Cada item tem fase (MVP = Fase 1, teste fechado; F2 = beta público com pagamento) e critério de aceite para `qa`.

Responsável: agente `seguranca`. Última revisão: 2026-12-10.

## 0. Particularidades do Click que mudam o risco

1. **Recorrência**: diferente da Uber, as mesmas pessoas se encontram **todo dia, no mesmo lugar, no mesmo horário**. Isso aumenta a confiança mútua com o tempo, mas também torna **perseguição e assédio continuados** muito mais fáceis. Sair de um grupo precisa ser fácil, silencioso e imediato.
2. **Motorista comum**: não é profissional treinado; também é vulnerável (passageiro que passa a saber onde ele trabalha).
3. **Grupo**: até 4 passageiros + motorista. Conflito entre passageiros também é possível.
4. **Horários de pico de manhã cedo e fim de tarde/noite**, com embarque em pontos públicos — iluminação e localização do ponto importam.

---

## 1. Verificação de identidade

| Etapa | Passageiro | Motorista | Fase | Critério de aceite |
|---|---|---|---|---|
| Telefone com OTP | Sim | Sim | MVP | Número brasileiro (+55), 1 conta por número |
| Documento com foto (RG ou CNH) + **selfie com prova de vida** (liveness) e comparação facial | Sim | Sim | MVP (manual por amostragem no teste fechado) → F2 automático por fornecedor | Selfie compatível com documento; nome e data de nascimento extraídos; **18+** |
| CPF válido e titular = documento | Sim | Sim | F2 | Exigido também pelo PSP |
| **CNH válida**, categoria B ou superior, sem suspensão | — | Sim | MVP | Validade checada; foto da CNH = selfie |
| **CRLV** do veículo (licenciamento em dia) | — | Sim | MVP | Placa, modelo, cor, ano; ano-limite do veículo (proposta: ≤ 15 anos) |
| Placa e cor exibidas ao passageiro | — | Sim | MVP | Passageiro confere antes de embarcar |
| Foto do veículo (frente com placa) | — | Sim | F2 | Revisão manual |
| **Antecedentes criminais** (certidões da Justiça Estadual/SC, Federal e Polícia Federal) | Não no MVP | Sim | F2 (antes do beta público); no teste fechado, apenas motoristas conhecidos/indicados | Guardar só o resultado; renovar a cada 12 meses (ver `lgpd-privacidade.md`, D6) |
| Detecção de motorista profissional (CNH com EAR, carro de locadora) | — | Sim | F2 | Sinaliza revisão (questão regulatória — ver `regulatorio.md`) |
| Reverificação por selfie em **troca de aparelho**, alteração de chave Pix, troca de veículo | Sim (troca de aparelho) | Sim | F2 | Bloqueia até passar |
| Selo "verificado" no perfil | Sim | Sim | MVP | Ninguém aparece na busca sem verificação completa |

**Regra:** perfil não verificado **não vê grupos nem é visto**. No teste fechado da Fase 1, a verificação pode ser manual (pessoa da equipe confere documento + selfie por vídeo), mas não pode ser pulada.

---

## 2. Embarque seguro

### 2.1 Antes de entrar no carro
- **Cartão do embarque** na tela do passageiro: foto do motorista, primeiro nome, **placa em fonte grande**, modelo e cor, nota. (MVP)
- **PIN de embarque** de 4 dígitos (MVP):
  - gerado por viagem e por passageiro, válido só na janela daquela viagem;
  - o **passageiro diz o PIN ao motorista**, o motorista digita no app → confirma que é a pessoa certa no carro certo e faz o check-in;
  - 5 tentativas erradas bloqueiam e alertam o suporte;
  - PIN não aparece em notificação na tela bloqueada.
- **Check-in automático por proximidade** (os dois aparelhos a < 50 m por > 30 s) **só complementa** o PIN, não o substitui — o PIN é o que impede que alguém entre no carro errado ou que um carro falso pare no ponto.
- **Ponto de embarque público e iluminado**: o algoritmo de pontos evita locais isolados; o passageiro pode sugerir outro ponto (sujeito ao desvio máximo). (F2: camada de pontos validados pela comunidade.)

### 2.2 Durante a viagem
- **Compartilhar viagem ao vivo** (MVP): link temporário para contato de confiança (WhatsApp/SMS), com mapa, placa, nome do motorista e ETA; **expira no check-out**; não exige que o contato tenha o app; não mostra endereço de casa de ninguém.
- **Compartilhamento automático** (F2): opção "compartilhar todas as minhas viagens com [contato]" — útil para rotina.
- **Detecção de desvio de rota** (MVP, versão simples):
  - compara a posição ao vivo com a rota planejada do grupo;
  - gatilhos: afastamento > 500 m da rota por > 2 min, **parada não prevista > 5 min**, ou ETA ao destino piorando > 10 min sem trânsito que explique;
  - ação: notificação ao passageiro "Tudo certo com sua viagem?" com botões **"Sim"** / **"Preciso de ajuda"**; sem resposta em 60 s → alerta ao contato de confiança e à central (F2);
  - motorista também recebe "Você saiu da rota prevista" (pode ser desvio por obra/trânsito — registrar motivo).
- **Botão de emergência** (MVP), sempre visível durante a viagem:
  1. toque longo de 2 s (evita acidente) → abre a tela de emergência;
  2. **"Ligar 190"** (discagem nativa; mostra na tela placa, modelo, cor, endereço aproximado atual para ler à polícia);
  3. envio automático de SMS/WhatsApp ao contato de confiança com link de localização ao vivo (modo emergência estende a janela de localização por até 2 h);
  4. registro do evento para a central de segurança (F2: atendimento humano em horário de pico);
  5. motorista tem o mesmo botão.
  - Atalho para **180** (Central de Atendimento à Mulher) e **192** (SAMU) na mesma tela.
- **Chat no app com telefone mascarado** (MVP) e mensagens rápidas ("Cheguei no ponto", "Atrasado 3 min").

### 2.3 Depois da viagem
- **Check-out** por proximidade do destino ou manual; a localização para de ser enviada.
- **Avaliação semanal** (não a cada viagem — é rotina, avaliar todo dia cansa): 1–5 estrelas + tags ("pontual", "direção segura", "respeitoso", "desconfortável").
- **Pergunta discreta de segurança** a cada 2 semanas, separada da avaliação: "Você se sentiu seguro(a) no seu Click?" → "Não" abre o fluxo de denúncia.

---

## 3. Preferência "só mulheres"

- **O que é:** passageira ou motorista que se declara mulher pode marcar "quero grupos só com mulheres". O matching só mostra/oferece grupos em que **motorista e todos os passageiros** se declararam mulheres e aceitam essa regra. (F2; no MVP, se o teste fechado tiver volume, pode ser filtro manual.)
- **Como declarar:** gênero autodeclarado, coletado com **consentimento específico** (ver `lgpd-privacidade.md`, D12). Mulheres trans são mulheres para esta funcionalidade — autodeclaração, sem exigir documento com sexo (alinhado com a jurisprudência do STF sobre identidade de gênero). Denúncia de uso de má-fé vai para o protocolo da seção 5.
- **Proteção contra abuso:** a preferência **não é visível para outros usuários** fora do grupo; nenhum filtro "só homens" ou por qualquer outro critério (evita discriminação).
- **Transparência:** avisar que grupos só de mulheres podem ter menos opções/horários.
- Referência de mercado: as grandes plataformas de transporte no Brasil já oferecem preferência por mulheres (motoristas e passageiras), o que torna a funcionalidade esperada pelo público.

---

## 4. Avaliações mútuas, bloqueio e saída de grupo

- **Bloqueio** (MVP): qualquer usuário pode bloquear outro. Efeito imediato e **silencioso**: nunca mais serão colocados no mesmo grupo; se já estão, o bloqueador escolhe "sair do grupo" (com reembolso proporcional da cota restante, **sem multa**) ou "reportar e pedir remoção do outro".
- **Sair de grupo por segurança não custa nada** e não exige justificativa pública. A pessoa que saiu **não aparece mais** para os membros; o motorista vê só "uma vaga foi liberada".
- **Avaliação baixa recorrente** (média < 4,0 em 3 semanas com ≥ 5 avaliações) → revisão pelo suporte; < 3,5 → suspensão até revisão.
- **Avaliações não são exibidas individualmente** ao avaliado (evita retaliação no dia seguinte, já que se encontram de novo); só a média e tags agregadas após ≥ 3 avaliações.
- **Anti-retaliação:** se A denuncia B, B não é informado de quem denunciou; quando o grupo é só de 2 pessoas, a ação do suporte é desenhada para não expor (ex.: B é realocado "por reotimização de rota").

---

## 5. Protocolo de denúncia

### 5.1 Canais
- Botão "Reportar" em perfil, viagem e chat (MVP).
- Após botão de emergência (automático).
- E-mail/WhatsApp de segurança (MVP, enquanto não houver central).

### 5.2 Classificação e prazos

| Nível | Exemplos | Ação imediata (automática) | Prazo de 1ª resposta humana |
|---|---|---|---|
| **N1 — Crítico** | Violência física, assédio/abuso sexual, ameaça, arma, sequestro, direção sob efeito de álcool | **Suspensão preventiva** do denunciado; preservação da trilha GPS e chat (flag de incidente); orientação a procurar a polícia (190 / Delegacia da Mulher) | **≤ 1 h** (24/7 a partir da F2; no teste fechado, plantão do líder) |
| **N2 — Grave** | Assédio verbal, perseguição fora da viagem, direção perigosa, pessoa diferente da foto, cobrança por fora, discriminação | Ocultação mútua no matching; preservação de evidências | ≤ 24 h |
| **N3 — Conduta** | Atrasos recorrentes, falta de higiene, música alta, desrespeito às regras do grupo | Registro; feedback | ≤ 72 h |

### 5.3 Fluxo
1. Recebe denúncia → protocolo para o denunciante.
2. Preserva evidências (trilha, chat, avaliações, histórico) **antes** de qualquer contato com o denunciado.
3. Ouve as partes separadamente (exceto N1: suspensão primeiro).
4. Decide: advertência / suspensão temporária / **banimento permanente** (com bloqueio de documento, CPF e aparelho para impedir nova conta).
5. Informa o denunciante do desfecho em termos gerais ("tomamos providências"), sem expor dados do outro.
6. Coopera com autoridades mediante requisição formal; em risco iminente à vida, fornece dados proativamente (LGPD art. 7º, VII) e registra.
7. Revisão mensal dos casos N1/N2 para encontrar padrões (ponto de embarque perigoso, motorista com várias N3).

### 5.4 Suporte à vítima
- Linguagem acolhedora no fluxo (não culpabilizar), opção de falar com uma mulher da equipe (F2).
- Reembolso integral e realocação prioritária em outro grupo.
- Lista de serviços: 190, 180, Delegacia de Proteção à Criança, Adolescente, Mulher e Idoso (DPCAMI) de Florianópolis, CREAS.

---

## 6. Segurança do motorista

- Passageiros também são verificados (documento + selfie) — o motorista sabe que quem entra no carro é quem diz ser.
- O motorista **não precisa ir até a casa** de ninguém (embarque em ponto público).
- Endereço de casa do motorista nunca exposto (rota ofuscada — `lgpd-privacidade.md`, M2); o grupo vê só o bairro de saída e o destino como "região" (ex.: "Centro"), não o nome da empresa.
- Botão de emergência e denúncia iguais aos do passageiro.
- Pode remover passageiro do grupo por segurança, sem penalidade.
- Orientação no onboarding sobre **art. 231, VIII do CTB** e como mostrar o demonstrativo de rateio em uma blitz (ver `regulatorio.md`).

---

## 7. Regras do grupo (código de conduta)

Publicado no app e aceito no 1º grupo: respeito, sem assédio, sem álcool/drogas, cinto obrigatório para todos, motorista não usa celular dirigindo (o app tem modo motorista com tela mínima e leitura por voz), pontualidade (tolerância de espera definida pelo grupo, padrão 3 min), sem cobrança por fora, sem carona para terceiros não cadastrados.

---

## 8. Resumo por fase

| Funcionalidade | MVP (teste fechado) | F2 (beta público) |
|---|---|---|
| OTP + documento + selfie | Sim (verificação manual) | Automatizado com liveness |
| CNH + CRLV do motorista | Sim | + foto do veículo |
| Antecedentes do motorista | Motoristas indicados/conhecidos | **Obrigatório** |
| PIN de embarque | Sim | Sim |
| Compartilhar viagem | Sim (link manual) | + automático |
| Botão de emergência (190 + contato) | Sim | + central humana |
| Desvio de rota | Alerta ao passageiro | + escalonamento automático |
| Só mulheres | Manual, se houver volume | Sim |
| Avaliação + bloqueio | Sim | Sim |
| Denúncia | Canal + plantão | Fluxo completo no app, SLA 24/7 para N1 |
