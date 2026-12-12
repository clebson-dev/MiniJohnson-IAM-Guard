/**
 * Conteúdo estático da aplicação (tese, matriz, ciclo de vida e controles).
 * Textos com HTML são confiáveis e fazem parte do protótipo.
 */

export const THESIS_PILLARS = [
  {
    icon: 'sliders',
    title: '1. Transição RBAC → ABAC',
    tone: 'text-brand',
    bodyHtml:
      'Papéis estáticos (RBAC) não enxergam se o contrato venceu ontem. O ABAC avalia atributos dinâmicos: <code class="code-chip">contrato_ativo</code>, <code class="code-chip">mfa_ok</code>, <code class="code-chip">risco</code> e <code class="code-chip">ultimo_uso</code>.',
  },
  {
    icon: 'battery-warning',
    title: '2. Fadiga de Recertificação',
    tone: 'text-brand',
    bodyHtml:
      'Campanhas manuais geram "aprovação automática" (rubber-stamping). O agente pré-analisa telemetria, destaca anomalias e reduz o esforço humano apenas às exceções críticas.',
  },
  {
    icon: 'bot',
    title: '3. Governança de NHI & IA',
    tone: 'text-brand',
    bodyHtml:
      'Identidades Não-Humanas (chaves de API, contas de serviço de fornecedores) também têm dono humano, validade limitada e rotação automática no BeyondTrust.',
  },
  {
    icon: 'scale',
    title: '4. Explicabilidade & Accountability',
    tone: 'text-brand',
    bodyHtml:
      'A IA recomenda com justificativa rastreável (XAI), mas a responsabilidade legal (accountability) e a aprovação de privilégios sensíveis permanecem com o gestor humano.',
  },
];

export const THIRD_PARTY_PROFILES = [
  {
    icon: 'cloud-cog',
    title: '1. Consultoria de TI & Cloud',
    bodyHtml:
      'Desenvolvedores, DBAs e arquitetos externos. Requerem acesso temporário a ERP, repositórios e servidores via <strong>BeyondTrust PAM</strong> (Just-in-Time).',
  },
  {
    icon: 'wrench',
    title: '2. Manutenção Predial & IoT',
    bodyHtml:
      'Técnicos de HVAC, controle de acesso físico e sensores industriais. Acessam sistema predial BMS/SCADA e portais de OS, incluindo contas NHI de telemetria.',
  },
  {
    icon: 'headphones',
    title: '3. Suporte Técnico & Service Desk',
    bodyHtml:
      'Analistas N1/N2 terceirizados. Operam no <strong>Jira Service Management</strong> e realizam reset básico no Entra ID sem privilégios administrativos globais.',
  },
];

export const MATRIX_ROWS = [
  {
    type: 'Consultoria de TI & Cloud',
    system: 'ERP SAP S/4HANA',
    permission: 'Desenvolvedor ABAP (Ambiente QA)',
    controls: 'Conta Individual + MFA FIDO2 + ABAC',
    ttl: '90 dias (renovável)',
    approver: 'Mariana Costa (Gerente de TI)',
  },
  {
    type: 'Consultoria de TI & Cloud',
    system: 'BeyondTrust PAM',
    permission: 'Sessão Privilegiada JIT (Banco PRD)',
    controls: 'Dupla Aprovação + Cofre + Gravação de Sessão',
    ttl: '4 horas / sessão (máx 30d vínculo)',
    approver: 'Mariana Costa + Carlos Silva (CISO)',
  },
  {
    type: 'Manutenção Predial & IoT',
    system: 'Sistema Predial BMS/SCADA',
    permission: 'Operador de HVAC & Sensores (Somente Unidade SP)',
    controls: 'VPN + MFA + Janela Horária (08h-18h)',
    ttl: '60 dias',
    approver: 'Roberto Almeida (Coord. Facilities)',
  },
  {
    type: 'Manutenção Predial & IoT',
    system: 'Gateway IoT (Conta NHI)',
    permission: 'API Push Telemetria (Escrita Restrita)',
    controls: 'Token Rotacionado 30d + Dono Humano',
    ttl: '30 dias (rotação automática)',
    approver: 'Roberto Almeida (Coord. Facilities)',
  },
  {
    type: 'Suporte Técnico & Service Desk',
    system: 'Jira Service Management',
    permission: 'Agente N1/N2 (Filas de Atendimento)',
    controls: 'SSO Entra ID + MFA + Log de Ações',
    ttl: '90 dias',
    approver: 'Fernanda Lima (Líder Service Desk)',
  },
  {
    type: 'Suporte Técnico & Service Desk',
    system: 'Microsoft Entra ID',
    permission: 'Reset de Senha N1 (Sem Admin Global)',
    controls: 'Menor Privilégio + MFA + Bloqueio de Exportação',
    ttl: '90 dias',
    approver: 'Fernanda Lima + Analista IAM',
  },
];

export const LIFECYCLE_STEPS = [
  {
    navLabel: '1. Solicitação',
    navTitle: 'Ticket no Jira',
    navHint: 'Justificativa + Contrato',
    title: '1. Solicitação Estruturada (Jira)',
    description:
      'O funcionário solicitante (Sponsor) abre um ticket no Jira Service Management informando empresa terceirizada, CPF/identidade individual, sistema, justificativa de negócio e número do contrato. Tickets sem data de término de contrato são bloqueados automaticamente.',
  },
  {
    navLabel: '2. Aprovação',
    navTitle: 'ABAC + Gestor',
    navHint: 'Menor Privilégio',
    title: '2. Aprovação (ABAC + Gestor + PAM)',
    description:
      'O motor ABAC valida atributos iniciais (contrato ativo no RH/Compras). O Proprietário do Sistema aprova a necessidade de negócio. Se envolver acesso privilegiado, exige dupla aprovação (Gestor + Segurança/CISO).',
  },
  {
    navLabel: '3. Provisionamento',
    navTitle: 'Entra ID / PAM',
    navHint: 'Conta Individual + TTL',
    title: '3. Provisionamento com TTL (Entra ID / BeyondTrust)',
    description:
      'Criação de conta nominal (proibido contas compartilhadas) com Data de Expiração (TTL) automática vinculada ao fim do contrato. Credenciais sensíveis ficam no cofre BeyondTrust PAM.',
  },
  {
    navLabel: '4. Uso Monitorado',
    navTitle: 'MFA + BeyondTrust',
    navHint: 'Gravação de Sessão',
    title: '4. Uso Monitorado (MFA + Sessão Gravada)',
    description:
      'Todo acesso exige MFA. Acessos privilegiados ocorrem via sessão isolada e gravada no BeyondTrust. A telemetria alimenta o motor de risco contínuo (ABAC).',
  },
  {
    navLabel: '5. Recertificação',
    navTitle: 'Agente IA + Dono',
    navHint: 'Revisão Periódica',
    title: '5. Campanha de Recertificação (Agente Autônomo + Humano)',
    description:
      'Periodicamente (ou por gatilho de risco), o Agente Autônomo analisa uso real, status de contrato e anomalias, gerando recomendações explicáveis para o gestor decidir: Manter, Reduzir ou Revogar.',
  },
  {
    navLabel: '6. Revogação',
    navTitle: 'Corte Automático',
    navHint: 'Log Imutável',
    title: '6. Alteração / Revogação & Auditoria Imutável',
    description:
      'Decisões de revogação ou redução são executadas automaticamente via API no Entra ID/BeyondTrust. Todo o histórico (quem aprovou, quando, justificativa e evidência) vai para o log imutável.',
  },
];

export const LIFECYCLE_EVENTS = {
  fim_contrato:
    '<strong class="text-danger">Evento Fim de Contrato:</strong> ERP/Compras envia webhook para o Entra ID & BeyondTrust. Atributo ABAC <code>contrato_ativo</code> vira <code>false</code>, sessões ativas são encerradas e a conta entra em quarentena para auditoria.',
  mudanca_funcao:
    '<strong class="text-warning">Evento Mudança de Função:</strong> Ticket de movimentação no Jira dispara campanha de recertificação extraordinária em até 48h para evitar acúmulo de privilégios.',
  inatividade:
    '<strong class="text-danger">Evento Inatividade (&gt;30 dias):</strong> Agente Autônomo detecta zero logins em 30 dias, suspende preventivamente a conta e notifica o gestor no Jira.',
};

export const IAM_CONTROLS = [
  '<strong>Contas Individuais:</strong> Proibido uso de logins compartilhados (ex.: <code>suporte_terceiro@</code>); cada CPF/identidade tem conta única vinculada ao contrato.',
  '<strong>Data de Expiração (TTL):</strong> Todo acesso nasce com data de expiração automática (30 a 90 dias, alinhada ao contrato).',
  '<strong>Acessos Privilegiados (BeyondTrust PAM):</strong> Credenciais nunca são entregues em texto; acesso Just-in-Time com aprovação dupla e gravação integral de sessão.',
  '<strong>Identidades Não-Humanas (NHI):</strong> Tokens e service accounts de terceiros possuem proprietário humano responsável e rotação automatizada.',
];

