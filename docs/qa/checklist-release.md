# Click — Checklist de release (App Store / Google Play)

Copie esta lista para o PR/issue de cada release e marque item a item. Item não marcado = release não sai (ver critérios de bloqueio em `estrategia.md` §5).

**Versão:** `____` · **Build Android (versionCode):** `____` · **Build iOS (buildNumber):** `____` · **runtimeVersion:** `____` · **Responsável QA:** `____` · **Data:** `____`

## 1. Versão e build

- [ ] `version` do `app.json`/`app.config.ts` segue SemVer (MAJOR.MINOR.PATCH) e é maior que a última publicada nas duas lojas.
- [ ] `versionCode` (Android) e `buildNumber` (iOS) incrementados (ou `autoIncrement` do EAS ligado no perfil `production`) — nunca repetidos.
- [ ] `runtimeVersion` revisado: mudou código nativo/plugin/SDK → novo runtime; OTAs antigas não chegam a este binário por engano.
- [ ] Build feito pelo perfil EAS `production`, a partir de uma **tag** no `main` (ex.: `v1.2.0`), com CI verde.
- [ ] Variáveis de ambiente de produção conferidas (URL e chave anon do `click-prod`, chave de produção do provedor de pagamento, DSN do Sentry de produção). Nenhuma chave de dev/sandbox no binário. `service_role` não está no app.
- [ ] `EXPO_PUBLIC_E2E` desligado; geocoder falso e telas de debug removidos do build de produção.
- [ ] Source maps enviados ao Sentry para esta versão (Android e iOS).
- [ ] Migrações de banco desta versão já aplicadas e testadas em staging; plano de rollback escrito.

## 2. Changelog

- [ ] Changelog técnico no repositório (o que mudou, PRs, migrações).
- [ ] Texto "Novidades" para as lojas em português, curto, sem jargão (máx. 500 caracteres no Play; "O que há de novo" no iOS).
- [ ] Mudanças em preço, regras de cancelamento/ausência ou privacidade comunicadas também no app (e por push, se afetarem assinaturas ativas).

## 3. Testes automatizados (gates)

- [ ] Unitários (Jest) e motor de matching (`node --test`) verdes.
- [ ] pgTAP: todos os testes de RLS verdes no staging (`RLS-*`).
- [ ] Teste de concorrência de vagas (`VAG-01`) verde.
- [ ] Testes de cálculo de dinheiro (`CAN-01`, `CAN-08`, `PAG-07`) verdes, ao centavo.
- [ ] Maestro 01–03 verdes em Android **e** iOS no build candidato.
- [ ] Carga do matching dentro da meta da fase (anexar relatório k6).
- [ ] Todos os casos **P0** de `casos-criticos.md` executados nesta versão (anexar planilha com resultado por ID).

## 4. Testes de fumaça em dispositivos reais

Executar no **build de loja** (TestFlight / teste interno do Play), não no dev client.

| Dispositivo | SO | Onboarding | Rotina + match | Assinar (sandbox/real de baixo valor) | Hoje (PIN, ETA, compartilhar, emergência) | Modo escuro | Fonte grande | Leitor de tela |
|---|---|---|---|---|---|---|---|---|
| Android baixo custo (A03/Moto E) | 11–12 | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] TalkBack |
| Android médio (Moto G) | 13–14 | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | — |
| Android recente | 15 | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | — |
| iPhone antigo (8/SE 2) | mínimo suportado | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] VoiceOver |
| iPhone recente | atual | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | — |

Também:
- [ ] Instalação limpa **e** atualização a partir da versão anterior da loja (sessão mantida, dados preservados, migração local OK).
- [ ] Push "seu Click passa em 10 min" recebido com o app fechado (Android com economia de bateria ligada; iOS bloqueado).
- [ ] Sem internet (modo avião) na abertura e na aba Hoje: sem crash, PIN em cache (`NET-01`, `NET-02`).
- [ ] Localização negada: app utilizável (`LOC-01`, `LOC-02`).
- [ ] Deep link do compartilhamento de viagem abre corretamente e expira após a viagem.

## 5. Estabilidade

- [ ] Crash-free **users ≥ 99,5%** no build candidato (Sentry/EAS Observe), com pelo menos 48 h e 20 usuários de teste interno.
- [ ] Nenhum crash ou erro novo no caminho login → rotina → match → assinar → Hoje.
- [ ] ANR (Android) < 0,47% e crash rate < 1,09% no Play Console (limites de "mau comportamento" do Android vitals) — idealmente bem abaixo.
- [ ] Inicialização a frio < 3 s no Android de baixo custo.
- [ ] Para OTA (EAS Update) de produção: rollout inicial de 10%, monitorar 24 h, depois 100%. Rollback (`eas update:republish` da versão anterior) testado.

## 6. Revisão de permissões

- [ ] Lista de permissões do binário final conferida (Android: `aapt dump permissions` ou Play Console > "Permissões"; iOS: `Info.plist` gerado). Nenhuma permissão nova sem aprovação de `docs/seguranca`.
- [ ] Localização: textos de `NSLocationWhenInUseUsageDescription` (e `...AlwaysAndWhenInUse...` só se usado) em português, explicando o uso real.
- [ ] Localização em segundo plano (motorista em viagem): se usada, declaração no Play Console com vídeo demonstrando o recurso; serviço em primeiro plano (`FOREGROUND_SERVICE_LOCATION`) declarado; no iOS, `UIBackgroundModes: location` justificado na revisão. Se não usada, **remover**.
- [ ] Notificações: pedido de permissão feito no momento certo (após assinar), não na primeira tela; Android 13+ `POST_NOTIFICATIONS`.
- [ ] Câmera (selfie/documento): texto `NSCameraUsageDescription` claro; sem acesso à galeria se não necessário.
- [ ] Contatos (contatos de confiança para emergência): só se usado; preferir seletor de contato do sistema em vez de ler a agenda inteira.
- [ ] Nenhuma permissão de SMS/`READ_PHONE_STATE` (o código SMS usa autofill/SMS Retriever, que não exigem permissão).

## 7. Loja: ficha, screenshots e declarações

- [ ] Screenshots atualizados com a interface desta versão: iPhone 6,9" e 6,5" (obrigatórios), iPad só se o app suportar tablet (`supportsTablet: false` se não); Android telefone (mín. 2, recomendado 4–8). Dados fictícios, **sem** endereço, telefone ou rosto real de terceiros sem autorização.
- [ ] Ícone, nome, subtítulo, descrição curta/longa e palavras-chave conferidos com `docs/marketing`.
- [ ] Classificação etária / questionário de conteúdo preenchido.
- [ ] **Apple — Privacidade (App Privacy / "nutrition label")**: declara telefone, localização precisa, nome, foto, documento, dados de pagamento, identificadores, dados de uso e falhas, conforme realmente coletados.
- [ ] **Google — Segurança dos dados (Data safety)**: mesmo conteúdo, coerente com o da Apple e com a política de privacidade.
- [ ] Exclusão de conta disponível **dentro do app** (exigência Apple e Google) e URL de exclusão informada no Play Console.
- [ ] Pagamentos: assinatura é de **serviço físico de transporte** (fora da compra no app da Apple/Google — diretriz 3.1.3(e)/3.1.5 da Apple e política de pagamentos do Play para bens/serviços físicos). Texto da revisão explica isso para evitar rejeição.
- [ ] Declaração de conformidade de criptografia (iOS `ITSAppUsesNonExemptEncryption: false` se só HTTPS padrão).
- [ ] Target API do Android dentro do exigido pelo Play no período (ex.: API 35); SDK iOS mínimo exigido pela Apple.

## 8. Política de privacidade e termos

- [ ] Política de privacidade publicada em URL pública e estável (HTTPS), em português, linkada na ficha das duas lojas **e** dentro do app (Perfil).
- [ ] Política cobre: dados coletados, finalidade, base legal LGPD, compartilhamento (motorista/passageiro, provedor de pagamento, mapas, Sentry), retenção, direitos do titular, contato do encarregado (DPO). Revisada por `docs/seguranca`.
- [ ] Termos de uso com regras de cancelamento, reembolso proporcional, ausência, atraso e caráter de **divisão de custos** (não transporte remunerado profissional).
- [ ] Aceite dos termos registrado no cadastro (com versão e data).

## 9. Conta de teste para revisores (Apple e Google)

- [ ] Conta de revisão no ambiente de **produção**, isolada (marcada como `reviewer` no banco, fora de métricas e de pagamentos reais).
- [ ] Login por telefone: número de revisor com código fixo configurado só para esse número (Supabase "Test OTP" ou regra equivalente), informado no campo "Informações de login" do App Store Connect e em "Acesso ao app" do Play Console. Nenhuma outra conta aceita código fixo.
- [ ] Dados de demonstração para a conta: rotina pronta em Florianópolis, pelo menos 1 grupo com vaga, motorista de demonstração, viagem do dia com PIN visível em qualquer horário de revisão.
- [ ] Pagamento da conta de revisão: modo sem cobrança real (assinatura de demonstração ou valor estornado automaticamente) — explicado nas notas de revisão.
- [ ] Notas para o revisor em inglês e português: o que é o app, passo a passo para ver o fluxo principal, por que pede localização, por que o pagamento é externo (serviço físico), como acionar emergência sem ligar de verdade para 190 (modo demonstração).
- [ ] Conta de revisão testada pelo QA no build final, do zero, seguindo exatamente as notas.
- [ ] Senha/código da conta de revisão guardados no cofre do time, não no repositório.

## 10. Depois de publicar

- [ ] Lançamento em etapas: Play com rollout escalonado (ex.: 10% → 50% → 100%); iOS com "lançamento gradual" de 7 dias.
- [ ] Monitorar por 72 h: crash-free, erros do Sentry, falhas de pagamento, avaliações nas lojas, tickets de suporte.
- [ ] Critério de parar o rollout: crash-free < 99,5%, qualquer S1, ou taxa de falha de pagamento > 2× a da versão anterior.
- [ ] Tag, changelog e resultado dos testes arquivados; lições registradas para a próxima release.
