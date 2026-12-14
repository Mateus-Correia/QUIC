/**
 * Termos de Uso e Política de Privacidade exibidos no app.
 * RASCUNHO para revisão jurídica antes do lançamento. Base: docs/seguranca/lgpd-privacidade.md
 * e docs/seguranca/regulatorio.md. Os trechos entre colchetes dependem da empresa.
 *
 * Ao mudar o texto de forma relevante, publique uma nova data em LEGAL_VERSION
 * (lib/account-api.ts): todos aceitam de novo no próximo acesso.
 */
export type LegalDoc = 'terms' | 'privacy';

export type LegalText = { title: string; updated: string; sections: { heading: string; body: string[] }[] };

export const LEGAL: Record<LegalDoc, LegalText> = {
  terms: {
    title: 'Termos de Uso',
    updated: '14 de dezembro de 2026',
    sections: [
      {
        heading: 'O que é o Click',
        body: [
          'O Click aproxima pessoas que fazem o mesmo trajeto todos os dias. O motorista oferece os bancos vagos do carro no caminho que ele já faz, e o passageiro assina uma vaga por um pacote de 30 dias.',
          'É carona solidária: o valor pago divide os custos do trajeto (combustível e desgaste), sem lucro para o motorista. O Click não é empresa de transporte nem de táxi, e o motorista não é funcionário do Click.',
        ],
      },
      {
        heading: 'Quem pode usar',
        body: [
          'Pessoas com 18 anos ou mais, com celular próprio e dados verdadeiros. Cada pessoa tem uma única conta.',
          'Motoristas precisam de CNH válida, veículo regular em seu nome ou com autorização do dono, e não podem cobrar além do rateio calculado pelo app.',
        ],
      },
      {
        heading: 'Sua conta',
        body: [
          'O acesso é pelo seu celular, com um código enviado por SMS. Não compartilhe esse código com ninguém: a equipe do Click nunca pede o código.',
          'Você é responsável pelo que for feito na sua conta. Se perder o celular ou suspeitar de uso indevido, fale com o suporte.',
          'Antes da primeira viagem, pedimos a verificação de identidade (documento e selfie).',
        ],
      },
      {
        heading: 'Pacote de 30 dias e pagamento',
        body: [
          'O passageiro paga o pacote antes de começar. O valor vai para o motorista, descontada a taxa do Click mostrada antes da assinatura.',
          'Dá para cancelar a renovação a qualquer momento; a vaga continua até o fim do período pago. Regras de reembolso por faltas do motorista aparecem na tela de assinatura.',
        ],
      },
      {
        heading: 'Convivência e segurança',
        body: [
          'Respeite horários, combinados e as pessoas do grupo. Assédio, discriminação, direção perigosa e qualquer forma de violência levam à exclusão imediata.',
          'Use o PIN de embarque, o compartilhamento de viagem e o botão de emergência. Em perigo, ligue 190.',
          'Avaliações e denúncias são analisadas pela equipe. Podemos suspender contas para proteger os usuários.',
        ],
      },
      {
        heading: 'Limites de responsabilidade',
        body: [
          'O Click oferece a tecnologia que aproxima as pessoas e organiza o rateio. A condução do veículo é responsabilidade do motorista, que deve cumprir o Código de Trânsito.',
          'Nada nestes termos afasta os direitos do consumidor previstos em lei.',
        ],
      },
      {
        heading: 'Mudanças e contato',
        body: [
          'Quando estes termos mudarem de forma relevante, avisaremos no app e pediremos um novo aceite.',
          '[Razão social], CNPJ [número], [endereço]. Foro do domicílio do consumidor.',
        ],
      },
    ],
  },
  privacy: {
    title: 'Política de Privacidade',
    updated: '14 de dezembro de 2026',
    sections: [
      {
        heading: 'Resumo',
        body: [
          'Usamos seus dados para encontrar caronas no seu caminho, cobrar e repassar o pacote e manter as viagens seguras. Não vendemos seus dados e não usamos seu endereço para publicidade.',
        ],
      },
      {
        heading: 'O que coletamos',
        body: [
          'Conta: celular, nome completo, foto (opcional), e-mail (opcional) e contato de confiança (opcional).',
          'Trajeto: endereços de saída e chegada, dias e horários. Durante a viagem, a localização do carro e dos passageiros.',
          'Verificação: documento e selfie, comparados por um fornecedor especializado. Guardamos o resultado; as imagens são apagadas em até 30 dias após a decisão.',
          'Pagamento: processado por instituição de pagamento parceira. O Click não guarda o número do seu cartão.',
          'Registros de acesso (data, hora e IP), guardados por 6 meses, como exige o Marco Civil da Internet.',
        ],
      },
      {
        heading: 'Quem vê o quê',
        body: [
          'Antes de assinar, os outros veem só seu primeiro nome com a inicial do sobrenome, sua nota e o trecho do caminho em comum. Seu endereço exato e o dos outros passageiros nunca aparecem na busca.',
          'Depois da assinatura, o motorista vê o seu ponto de embarque, e o grupo vê nome, foto e o carro.',
          'Seu nome completo, e-mail, contato de confiança e documento só você vê.',
        ],
      },
      {
        heading: 'Por que podemos usar (bases legais)',
        body: [
          'Execução do contrato (art. 7º, V da LGPD): conta, trajeto, viagens e pagamento.',
          'Obrigação legal (art. 7º, II): registros de acesso e dados fiscais.',
          'Legítimo interesse e prevenção à fraude (art. 7º, IX e art. 11, II, g): verificação de identidade, avaliações e segurança das viagens.',
          'Consentimento (art. 7º, I): recursos opcionais, que você pode desligar quando quiser.',
        ],
      },
      {
        heading: 'Com quem compartilhamos',
        body: [
          'Fornecedores que operam o serviço em nosso nome: hospedagem e banco de dados (no Brasil), envio de SMS e e-mail, verificação de identidade, pagamento e relatórios de erro sem dados pessoais. Autoridades, só com ordem judicial ou em emergência com risco à vida.',
        ],
      },
      {
        heading: 'Por quanto tempo',
        body: [
          'Enquanto sua conta existir. Ao excluir a conta, apagamos seus dados em até 30 dias, exceto o que a lei manda guardar: dados financeiros por 5 anos e registros de acesso por 6 meses. Trilhas de viagem ficam 90 dias, ou mais se houver denúncia em análise.',
        ],
      },
      {
        heading: 'Seus direitos',
        body: [
          'Você pode ver, corrigir, exportar e excluir seus dados, revogar consentimentos e pedir revisão humana de decisões automáticas (como uma verificação reprovada).',
          'Encarregado de dados: [nome], [e-mail do encarregado]. Você também pode procurar a ANPD.',
        ],
      },
    ],
  },
};
