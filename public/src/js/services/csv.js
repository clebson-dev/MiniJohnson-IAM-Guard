export function exportAuditLogsToCsv(auditLogs) {
  const headers = ['DataHora', 'Identidade', 'Acao', 'Responsavel', 'Justificativa', 'Evidencia'];
  const rows = auditLogs.map((log) =>
    [log.timestamp, log.identity, log.action, log.actor, log.justification, log.evidence]
      .map((value) => `"${String(value).replace(/"/g, '""')}"`)
      .join(','),
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = 'minijohnson_auditoria_iam.csv';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
