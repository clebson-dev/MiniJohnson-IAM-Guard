/**
 * Seletores derivados do estado. Concentram as regras de negócio usadas por
 * mais de um componente (KPIs, gráficos, cabeçalho).
 */

export function selectKpis(state) {
  const total = state.identities.length;
  const pending = state.identities.filter((identity) => identity.decision === 'Pendente').length;
  const orphans = state.identities.filter(
    (identity) => identity.risk === 'Crítico' && identity.decision !== 'Revogar',
  ).length;

  return {
    total,
    pending,
    orphans,
    logs: state.auditLogs.length,
  };
}

export function selectDecisionCounts(state) {
  const counts = {
    Pendente: 0,
    Manter: 0,
    Reduzir: 0,
    Revogar: 0,
  };

  state.identities.forEach((identity) => {
    if (Object.hasOwn(counts, identity.decision)) {
      counts[identity.decision] += 1;
    }
  });

  return counts;
}

/**
 * Critério da varredura manual de órfãos: contrato encerrado ou inatividade
 * superior a 30 dias, desde que o acesso ainda não tenha sido revogado.
 */
export function selectOrphansForScan(state) {
  return state.identities.filter(
    (identity) =>
      (identity.contractStatus.includes('Encerrado') || identity.lastLogin.includes('Inativo')) &&
      identity.decision !== 'Revogar',
  );
}
