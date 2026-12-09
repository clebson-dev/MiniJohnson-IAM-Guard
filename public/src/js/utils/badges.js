import { escapeHtml } from './html.js';

const RISK_CLASSES = {
  Crítico: 'badge badge-danger',
  Alto: 'badge badge-warning',
  Médio: 'badge badge-brand',
  Baixo: 'badge badge-success',
};

const DECISION_CLASSES = {
  Pendente: 'badge badge-neutral',
  Manter: 'badge badge-success',
  Reduzir: 'badge badge-warning',
  Revogar: 'badge badge-danger',
};

export function riskBadge(risk) {
  const classes = RISK_CLASSES[risk] || 'badge badge-neutral';
  return `<span class="${classes}">${escapeHtml(risk)}</span>`;
}

export function decisionBadge(decision) {
  const classes = DECISION_CLASSES[decision] || 'badge badge-neutral';
  return `<span class="${classes}">${escapeHtml(decision)}</span>`;
}
