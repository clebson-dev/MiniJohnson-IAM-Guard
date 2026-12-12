export const site = {
  name: 'MiniJohnson IAM Guard',
  title: 'Documentação',
  tagline: 'Governança, certificação e recertificação de acessos de terceiros',
  description:
    'Documentação oficial do MiniJohnson IAM Guard: conceitos, guias de uso, referência da API, modelo de dados, arquitetura, segurança e operação.',
  version: '2.1.1',
  url: 'https://minijohnsoniamguard.clebson.dev.br',
  appUrl: '/',
  simulatorUrl: '/simulator/',
  loginUrl: '/login.html',
  year: 2026,
};

export const sections = [
  {
    title: 'Começando',
    description: 'Entenda o produto, acesse a plataforma e conheça os perfis.',
    items: [
      {
        slug: 'introducao',
        title: 'Introdução',
        file: 'index.md',
        description:
          'O que é o MiniJohnson IAM Guard, qual problema resolve e como esta documentação está organizada.',
      },
      {
        slug: 'primeiros-passos',
        title: 'Primeiros passos',
        file: 'comecando/primeiros-passos.md',
        description:
          'Acesso, autenticação com TOTP, navegação pelas cinco abas e primeiras tarefas por perfil.',
      },
      {
        slug: 'perfis-permissoes',
        title: 'Perfis e permissões',
        file: 'comecando/perfis-permissoes.md',
        description:
          'Papéis RBAC, matriz de permissões, segregação de funções e regras de aprovação.',
      },
    ],
  },
  {
    title: 'Conceitos',
    description: 'O modelo de governança de terceiros por trás da interface.',
    items: [
      {
        slug: 'terceiros-identidades',
        title: 'Terceiros e identidades',
        file: 'conceitos/terceiros-identidades.md',
        description:
          'Tipos de terceiros, identidades humanas e não humanas, proprietários, contratos e evidências.',
      },
      {
        slug: 'ciclo-vida',
        title: 'Ciclo de vida',
        file: 'conceitos/ciclo-vida.md',
        description:
          'As seis etapas do ciclo de vida, eventos de mudança, provisionamento com TTL e revogação.',
      },
      {
        slug: 'abac-ttl',
        title: 'ABAC e TTL',
        file: 'conceitos/abac-ttl.md',
        description:
          'Os quatro atributos de decisão, a ordem de avaliação e o papel do TTL e do PAM.',
      },
      {
        slug: 'campanha-sla',
        title: 'Campanha, SLA e órfãos',
        file: 'conceitos/campanha-sla.md',
        description:
          'Recertificação, prazos D+5/D+7, varredura de órfãos, suspensão e escalonamento.',
      },
      {
        slug: 'xai',
        title: 'Agente XAI',
        file: 'conceitos/xai.md',
        description:
          'Política determinística, regras de recomendação, versão e o princípio da decisão humana.',
      },
      {
        slug: 'auditoria',
        title: 'Auditoria e evidências',
        file: 'conceitos/auditoria.md',
        description:
          'Trilha append-only, hash chain SHA-256, verificação de integridade e exportação CSV.',
      },
      {
        slug: 'fluxo-solicitacao-aprovacao',
        title: 'Fluxo: Solicitação e Aprovação',
        file: 'conceitos/fluxo-solicitacao-aprovacao.md',
        description:
          'Diagrama do ciclo de solicitação, aprovação com SoD, privilégio CISO/ADMIN e provisionamento com TTL.',
      },
      {
        slug: 'fluxo-recertificacao',
        title: 'Fluxo: Recertificação',
        file: 'conceitos/fluxo-recertificacao.md',
        description:
          'Diagrama do ciclo de campanha, decisão humana XAI, privilégio e jobs automáticos de TTL, Órfãos e SLA.',
      },
    ],
  },
  {
    title: 'Guias',
    description: 'Fluxos operacionais passo a passo.',
    items: [
      {
        slug: 'guia-solicitacoes',
        title: 'Solicitações e aprovações',
        file: 'guias/solicitacoes-aprovacoes.md',
        description:
          'Como criar uma solicitação, aprovar nas etapas de proprietário e CISO e acompanhar o provisionamento.',
      },
      {
        slug: 'guia-recertificacao',
        title: 'Recertificação e exceções',
        file: 'guias/recertificacao-excecoes.md',
        description:
          'Como decidir na campanha, aplicar triagem de baixo risco, tratar órfãos e exportar evidências.',
      },
    ],
  },
  {
    title: 'Referência',
    description: 'Contratos técnicos para integração e consulta.',
    items: [
      {
        slug: 'api',
        title: 'API REST',
        file: 'referencia/api.md',
        description:
          'Autenticação, endpoints, exemplos de requisição e resposta, códigos de erro e limites.',
      },
      {
        slug: 'dados-status',
        title: 'Dados e status',
        file: 'referencia/dados-status.md',
        description:
          'Tabelas, relacionamentos, enums de status, convenções de ID e rastreabilidade.',
      },
    ],
  },
  {
    title: 'Operação',
    description: 'Arquitetura, segurança, deploy e manutenção.',
    items: [
      {
        slug: 'arquitetura-seguranca',
        title: 'Arquitetura e segurança',
        file: 'operacao/arquitetura-seguranca.md',
        description:
          'Camadas, fluxo de requisição, controles de segurança, topologia e limites do MVP.',
      },
      {
        slug: 'operacao',
        title: 'Deploy e operação',
        file: 'operacao/deploy-operacao.md',
        description:
          'Docker Compose, Cloudflare Tunnel, backup, restauração, jobs, logs e diagnóstico.',
      },
    ],
  },
  {
    title: 'Apêndices',
    description: 'Consulta rápida, vocabulário e evolução do produto.',
    items: [
      {
        slug: 'faq',
        title: 'Perguntas frequentes',
        file: 'apendices/faq.md',
        description:
          'Respostas objetivas sobre escopo, dry-run, MFA, auditoria, dados e limitações.',
      },
      {
        slug: 'glossario',
        title: 'Glossário',
        file: 'apendices/glossario.md',
        description:
          'Termos de IAM, ABAC, PAM, SoD, TTL, NHI, SLA, XAI e auditoria.',
      },
      {
        slug: 'limitacoes-changelog',
        title: 'Limitações e changelog',
        file: 'apendices/limitacoes-changelog.md',
        description:
          'O que é real, o que é dry-run, o que fica para a fase 2 e o histórico de versões.',
      },
    ],
  },
];

export const flatPages = sections.flatMap((section) =>
  section.items.map((item) => ({
    ...item,
    section: section.title,
    sectionDescription: section.description,
  })),
);
