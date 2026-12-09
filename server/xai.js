import { daysSince, isPrivilegedPermission, isPastDate } from './utils.js';

/**
 * Motor XAI determinístico. Não é um LLM: aplica uma política versionada e
 * explica a recomendação com os atributos que dispararam a regra.
 * A decisão final continua sendo humana (accountability).
 */
export const XAI_POLICY_VERSION = '2026.12-v1';

export function assessIdentity(identity) {
  const lastLoginDays = daysSince(identity.last_login_at);
  const contractEnded =
    identity.contract_status === 'Encerrado' || isPastDate(identity.contract_ends_on);
  const privileged = isPrivilegedPermission(identity.permission);
  const inactive = lastLoginDays !== null && lastLoginDays > 30;

  if (contractEnded) {
    return {
      recommendation: 'Revogar',
      risk: 'Crítico',
      reason: `Acesso órfão: contrato encerrado em ${formatDate(
        identity.contract_ends_on,
      )}, porém a conta segue ativa. Revogação imediata e quarentena de credenciais.`,
      policy: XAI_POLICY_VERSION,
    };
  }

  if (inactive) {
    return {
      recommendation: 'Revogar',
      risk: 'Alto',
      reason: `Inatividade superior a 30 dias (${lastLoginDays} dias sem login). Provável mudança de função no fornecedor ou conta esquecida.`,
      policy: XAI_POLICY_VERSION,
    };
  }

  if (identity.is_nhi && privileged) {
    return {
      recommendation: 'Reduzir',
      risk: 'Médio',
      reason:
        'Identidade Não-Humana com permissão de escrita ampla e rotação de credencial pendente. Recomenda-se restringir escopo e rotacionar o token no PAM.',
      policy: XAI_POLICY_VERSION,
    };
  }

  if (privileged && !identity.mfa) {
    return {
      recommendation: 'Reduzir',
      risk: 'Alto',
      reason:
        'Permissão privilegiada em identidade sem MFA válido. Aplicar menor privilégio e exigir autenticação forte antes de renovar.',
      policy: XAI_POLICY_VERSION,
    };
  }

  if (privileged) {
    return {
      recommendation: 'Reduzir',
      risk: 'Alto',
      reason:
        'Permissão administrativa em produção. Manter apenas o escopo mínimo comprovadamente usado; revisão exige dupla aprovação (owner + CISO).',
      policy: XAI_POLICY_VERSION,
    };
  }

  if (lastLoginDays !== null && lastLoginDays <= 7) {
    return {
      recommendation: 'Manter',
      risk: 'Baixo',
      reason: `Uso consistente com a função (${lastLoginDays} dia(s) desde o último login), MFA ativo e contrato vigente.`,
      policy: XAI_POLICY_VERSION,
    };
  }

  return {
    recommendation: 'Manter',
    risk: 'Médio',
    reason:
      'Contrato vigente e uso compatível com o escopo, mas a frequência de acesso merece revisão do proprietário.',
    policy: XAI_POLICY_VERSION,
  };
}

function formatDate(value) {
  if (!value) return 'data desconhecida';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(date);
}
