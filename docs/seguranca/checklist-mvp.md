# Click — Checklist de segurança, privacidade e regulatório

Responsável: agente `seguranca`. Última revisão: 2026-12-10.
Uso: cada item é **sim/não** e tem um **dono** (B = backend, A = app, L = líder/PM, S = segurança, Q = QA, M = marketing). Um item "não" na seção A bloqueia o teste fechado; na seção B bloqueia a publicação nas lojas / beta com pagamento. Evidência (link de PR, print, relatório de teste) anotada ao lado de cada item.

Documentos relacionados: `regulatorio.md`, `lgpd-privacidade.md`, `seguranca-usuario.md`, `modelo-de-ameacas.md`.

---

## A. Antes do primeiro teste com usuários reais (Fase 1 — 30–50 pessoas)

### A1. Decisão regulatória do piloto
- [ ] **(L)** O piloto da Fase 1 **não cobra pelo app** (pagamentos são Fase 2). Recomendação: piloto **gratuito/subsidiado pelo Click** ou rateio combinado fora do app, com o Click sem tocar no dinheiro. Nada de Pix para a conta do Click "para repassar depois" (ver `regulatorio.md`, seção 8).
- [ ] **(L)** Se houver qualquer valor envolvido: fórmula `custo ÷ (passageiros + 1)` com teto de R$/km aplicada e demonstrativo entregue ao motorista (`regulatorio.md`, 5.1 e 5.4).
- [ ] **(L/S)** Motoristas do piloto: 1 rota base própria (casa↔trabalho), 1 grupo por sentido, sem CNH com EAR / sem atuar como motorista de app profissional no mesmo carro.
- [ ] **(S)** Onboarding do motorista explica rateio e art. 231, VIII do CTB.
- [ ] **(L)** Termo de participação no piloto (versão simplificada dos termos de uso) aceito por todos, com versão e data registradas.

### A2. Segredos e build
- [ ] **(A)** O bundle contém **somente** a URL do Supabase e a chave anon/publishable. Nenhuma variável `EXPO_PUBLIC_*` com segredo. Verificado com busca no JS/Hermes do build gerado (`service_role`, `sk_`, `secret`, tokens de SMS/PSP).
- [ ] **(B)** `service_role` e chaves de terceiros apenas em segredos de Edge Functions (`supabase secrets`) / EAS Secrets.
- [ ] **(A/B)** gitleaks (ou equivalente) rodando no CI; histórico do git verificado; `.env*` no `.gitignore`.
- [ ] **(A)** Chave do Google Maps SDK restrita por package name + SHA-1 (Android) / bundle ID (iOS) e apenas às APIs de mapa.
- [ ] **(L)** MFA ativo em: Supabase, Expo/EAS, GitHub, provedor de SMS, Google Cloud, Apple Developer, Google Play Console. Acesso ao projeto de produção limitado a 2 pessoas.
- [ ] **(L)** Projetos Supabase separados: `dev` e `prod`. Dados reais **só** em `prod`.

### A3. Autenticação e sessão
- [ ] **(B)** OTP por SMS restrito a números **+55**.
- [ ] **(B)** **Rate limit de SMS** ajustado no Supabase Auth (por número e global) e **CAPTCHA** (hCaptcha ou Turnstile) antes do envio de OTP ([rate limits](https://supabase.com/docs/guides/auth/rate-limits); [phone login](https://supabase.com/docs/guides/auth/phone-login)).
- [ ] **(B)** Alerta de gasto diário no provedor de SMS.
- [ ] **(B)** Resposta idêntica no login para número cadastrado ou não (sem enumeração).
- [ ] **(A)** Sessão (access + refresh token) guardada com **`expo-secure-store`** (Keychain/Keystore), via adaptador de storage do `supabase-js` — **nunca** AsyncStorage em texto puro ([Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/)). Atenção ao limite de tamanho por item do SecureStore: se a sessão exceder, cifrar com chave guardada no SecureStore e salvar o blob cifrado.
- [ ] **(A/B)** Notificação "novo login neste aparelho" no aparelho anterior + botão "Não fui eu" que revoga todas as sessões.
- [ ] **(B)** Logout revoga o refresh token no servidor.

### A4. Banco, RLS e APIs
- [ ] **(B)** **RLS habilitado em todas as tabelas** de `public` (teste de CI que falha se `relrowsecurity = false` em alguma tabela).
- [ ] **(B/Q)** **Suíte de testes de RLS com dois usuários (A e B) e um ex-membro**, cobrindo no mínimo:
  - [ ] A não lê `profiles`, `routines`, endereços, documentos de B;
  - [ ] A não lê `driver_routes` brutas de nenhum motorista (só via RPC ofuscada);
  - [ ] A não altera `verified`, `role`, `rating`, `banned` nem do próprio perfil;
  - [ ] ex-membro de um grupo não lê mais o grupo, viagens nem localização;
  - [ ] não-membro não se inscreve no canal Realtime da viagem;
  - [ ] fora da janela da viagem, nem membros recebem localização.
- [ ] **(B)** Views com `security_invoker = true`; funções `SECURITY DEFINER` revisadas (`set search_path = ''`, checagem de `auth.uid()`, `revoke execute from anon, public` nas internas).
- [ ] **(B)** Edge Functions: todas validam JWT; nenhuma consulta com `service_role` usa ID vindo do corpo sem checar vínculo com `auth.uid()` (revisão de código item a item).
- [ ] **(B)** Rate limit na busca de grupos (por usuário e IP) e busca só para contas verificadas.
- [ ] **(B)** Erros de API não devolvem SQL/stack.
- [ ] **(B)** Supabase **Security Advisor** (linter) sem alertas críticos.

### A5. Localização e minimização
- [ ] **(B/Q)** Resposta da busca **não contém** endereço nem coordenada de casa de ninguém; rota do motorista sem os ~500 m das pontas; distâncias/horários arredondados.
- [ ] **(B/Q)** Motorista nunca recebe o endereço residencial do passageiro, só o ponto de embarque.
- [ ] **(A/B)** Localização enviada **apenas na janela da viagem**; servidor rejeita fora dela.
- [ ] **(A)** Localização em segundo plano: notificação persistente durante a viagem e desligamento automático no check-out.
- [ ] **(B)** Job de retenção: trilhas GPS > 90 dias sem flag de incidente são reduzidas a resumo.
- [ ] **(A/B)** Sentry com scrubbing: sem telefone, CPF, coordenadas, tokens nos eventos e breadcrumbs.

### A6. Segurança do usuário (mínimo para o piloto)
- [ ] **(S/L)** Todos os participantes verificados (documento + selfie; motorista + CNH + CRLV), mesmo que manualmente.
- [ ] **(A/B)** PIN de embarque funcionando (gerado por viagem, 5 tentativas, não aparece na tela bloqueada).
- [ ] **(A)** Cartão do embarque com foto, nome, placa, modelo, cor.
- [ ] **(A)** Compartilhar viagem ao vivo com link que expira no check-out.
- [ ] **(A)** Botão de emergência: 190 + mensagem ao contato de confiança com localização.
- [ ] **(A/B)** Bloqueio de usuário e saída de grupo sem custo.
- [ ] **(L)** Canal de denúncia + **plantão** definido para N1 (nome e telefone de quem atende) durante todo o piloto.

### A7. Privacidade (LGPD)
- [ ] **(L)** **Encarregado (DPO) indicado** + substituto; contato publicado.
- [ ] **(S)** Política de privacidade v1 publicada em URL pública e acessível no app sem login.
- [ ] **(S)** RIPD v1 escrito e assinado pelo encarregado (`lgpd-privacidade.md`, seção 7).
- [ ] **(L)** Supabase na região **São Paulo**; DPAs dos operadores levantados (SMS, Sentry, Expo, KYC), com status das cláusulas-padrão da ANPD.
- [ ] **(A)** Consentimentos específicos e não pré-marcados (gênero para "só mulheres", marketing).
- [ ] **(S)** Plano de resposta a incidente de 1 página (quem decide, quem comunica, prazo de 3 dias úteis para ANPD/titulares).

---

## B. Antes da publicação nas lojas / beta público com pagamento (Fase 2)

### B1. Regulatório e financeiro
- [ ] **(L)** Parecer do advogado sobre as perguntas de `regulatorio.md`, seção 10, recebido e decisões registradas em `01-equipe-e-plano.md`.
- [ ] **(B/L)** Pagamentos via **PSP autorizado** com **subconta por motorista e split na origem**; Click nunca recebe a cota do motorista na própria conta; custódia/retenção feita pelo PSP (contrato revisado).
- [ ] **(B)** Teto de rateio por km e teto mensal por motorista aplicados no código, com teste automatizado ("motorista com 4 passageiros nunca recebe ≥ custo do trajeto").
- [ ] **(B/A)** Recibo com duas linhas (taxa da plataforma × rateio repassado) e demonstrativo do motorista com "sua cota".
- [ ] **(L)** **Seguro APP coletivo** contratado (seguradora SUSEP), cobrindo passageiros e motorista na janela da viagem.
- [ ] **(L)** Termos de uso finais (plataforma de intermediação de carona; rateio sem lucro; regras de ausência/estorno; código de conduta) revisados pelo advogado.
- [ ] **(M/L)** Material de marketing e textos das lojas **sem** "ganhe dinheiro", "renda extra", "corrida", "tarifa".
- [ ] **(L)** Situação do PLC de Florianópolis sobre aplicativos verificada na Câmara Municipal.

### B2. Pagamentos — segurança
- [ ] **(B)** Webhook do PSP: assinatura/token validados, confirmação via API, idempotência, sem confiar em status vindo do app.
- [ ] **(B)** Cartão com 3-D Secure; Pix como padrão.
- [ ] **(B)** Repasse por viagem realizada (PIN + proximidade); motoristas novos com D+7 e reserva.
- [ ] **(B)** Troca de chave Pix: reautenticação por selfie + carência de 72 h + notificação; chave obrigatoriamente no CPF do motorista.
- [ ] **(B)** Regras antifraude mínimas (mesmo cartão/aparelho/Pix em várias contas; velocidade de assinaturas).

### B3. Conta e identidade
- [ ] **(B)** Verificação de identidade automatizada com liveness (fornecedor com contrato de operador); imagens apagadas em 30 dias após a decisão.
- [ ] **(B)** Antecedentes criminais de motoristas (resultado apenas, renovação anual).
- [ ] **(A/B)** Login em aparelho novo exige selfie de reautenticação.
- [ ] **(A/B)** **Exclusão de conta dentro do app** (exigida pela Apple, guideline 5.1.1(v), e pelo Google Play), com efeito real no backend em até 30 dias ([Apple — account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app)).
- [ ] **(A/B)** Exportação de dados ("Meus dados") e pedido de revisão humana de decisão automatizada.

### B4. App — endurecimento
- [ ] **(A)** **Code signing de EAS Update** habilitado (app só aplica updates assinados).
- [ ] **(A)** Deep links via **App Links (Android) / Universal Links (iOS)** verificados — nada de esquema customizado para ações sensíveis (ex.: link de convite para grupo).
- [ ] **(A)** Telas com PIN e documentos com proteção contra captura no Android (`FLAG_SECURE` via `expo-screen-capture`) e ocultação no app switcher.
- [ ] **(A)** Logs de produção sem PII (`console.log` removido/no-op no build de produção).
- [ ] **(A)** *(Opcional)* **Certificate pinning** para o domínio do Supabase/Edge Functions. Avaliar custo × benefício: protege contra proxy MITM em aparelho com CA instalada, mas quebra o app se o certificado mudar sem atualização. Se adotar: pinar a **chave pública (SPKI) da CA intermediária**, com pin reserva, e mecanismo de desligar via configuração remota. Recomendação: **não bloquear o lançamento** por isso; priorizar RLS e segredos fora do bundle.
- [ ] **(A)** *(Opcional F3)* Atestação de app (Play Integrity / App Attest) nas Edge Functions de pagamento e check-in.
- [ ] **(S)** Pentest externo ou revisão de segurança independente focada em RLS, Edge Functions e Realtime.

### B5. App Store (Apple)
- [ ] **(A)** Textos de permissão no `Info.plist` (via `app.config`) claros e específicos:
  - `NSLocationWhenInUseUsageDescription`: "O Click usa sua localização para mostrar o carro chegando e confirmar seu embarque."
  - `NSLocationAlwaysAndWhenInUseUsageDescription`: "Durante a viagem do seu Click, a localização continua ativa com o app em segundo plano para acompanhar o trajeto e acionar a segurança. Ela é desligada ao final da viagem."
  - `NSCameraUsageDescription` (selfie e documento).
- [ ] **(A)** `UIBackgroundModes: location` usado só durante a viagem (justificar na revisão; a Apple rejeita localização em background sem benefício claro ao usuário).
- [ ] **(S/A)** **App Privacy ("nutrition label")** preenchido no App Store Connect, coerente com a política: Localização precisa (vinculada ao usuário, funcionalidade do app), Informações de contato (telefone), Identificadores, Conteúdo do usuário (fotos — selfie/documento), Informações financeiras (via PSP), Diagnósticos (Sentry). "Usado para rastreamento" = **Não** ([Apple — App privacy details](https://developer.apple.com/app-store/app-privacy-details/)).
- [ ] **(A)** Privacy manifest (`PrivacyInfo.xcprivacy`) com as "required reason APIs" declaradas (o Expo gera parte; conferir SDKs de terceiros).
- [ ] **(L)** URL da política de privacidade e conta de teste para o revisor (com dados fictícios e rota de demonstração).
- [ ] **(L)** Categoria e descrição sem prometer "renda".

### B6. Google Play
- [ ] **(S/A)** **Data Safety** preenchido, coerente com a política e com o SDK real (localização precisa, telefone, fotos, IDs, dados financeiros via PSP, diagnósticos; criptografia em trânsito = sim; usuário pode pedir exclusão = sim) ([Google — Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)).
- [ ] **(A/L)** **Permissão de localização em segundo plano** (`ACCESS_BACKGROUND_LOCATION`): formulário de declaração em *App content → Sensitive app permissions → Location permissions*, **vídeo** mostrando a divulgação e o fluxo de recusa, e **divulgação proeminente no app** antes do pedido do sistema, usando as palavras "localização" e "em segundo plano/quando o app está fechado" ([Google — background location](https://support.google.com/googleplay/android-developer/answer/9799150)). Avaliar alternativa: **foreground service do tipo `location`** com notificação durante a viagem — o Google trata uso equivalente a background da mesma forma, então a declaração provavelmente será necessária de qualquer jeito.
- [ ] **(A)** Foreground service type `location` declarado (Android 14+), com notificação persistente.
- [ ] **(L)** Link web de **exclusão de conta** informado no Play Console (exigência para apps com criação de conta).
- [ ] **(A)** `targetSdkVersion` atual exigido pela Play; permissões não usadas removidas do manifesto (revisar o que o Expo adiciona por padrão).

### B7. Operação
- [ ] **(L)** Central de segurança com SLA de 1 h para N1 (24/7) ou horário de operação do serviço coberto integralmente.
- [ ] **(S)** Simulação (tabletop) de incidente de vazamento feita.
- [ ] **(S)** RIPD v2 atualizado com pagamentos, KYC automatizado e antecedentes.
- [ ] **(L)** Processo de atendimento a autoridades (requisições, ordens judiciais) documentado.
