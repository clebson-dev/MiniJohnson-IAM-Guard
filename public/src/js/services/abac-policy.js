/**
 * Regras do motor ABAC isoladas da interface para facilitar testes e leitura.
 * Retorna um tom visual e as mensagens exibidas no simulador.
 */

export function evaluateAbacPolicy({ contractActive, mfaValid, ttlValid, pamAccess }) {
  if (!contractActive || !ttlValid) {
    return {
      tone: 'rose',
      title: 'ACESSO NEGADO (ABAC):',
      message: `${
        !contractActive ? 'Contrato encerrado no ERP/RH.' : 'Janela de validade (TTL) expirada.'
      } Mesmo com MFA ou papel RBAC prévio, a sessão é bloqueada automaticamente.`,
    };
  }

  if (!mfaValid) {
    return {
      tone: 'amber',
      title: 'DESAFIO MFA EXIGIDO:',
      message: 'Contrato válido, mas autenticação forte (FIDO2/Authenticator) não confirmada.',
    };
  }

  if (!pamAccess) {
    return {
      tone: 'amber',
      title: 'ACESSO RESTRITO (SEM PRIVILÉGIO):',
      message:
        'Permitido apenas em nível padrão (Jira/QA). Operações administrativas bloqueadas fora do BeyondTrust PAM.',
    };
  }

  return {
    tone: 'emerald',
    title: 'ACESSO CONCEDIDO (ABAC + PAM):',
    message:
      'Todos os atributos validados. Sessão temporária gravada no BeyondTrust e auditada no SIEM.',
  };
}
