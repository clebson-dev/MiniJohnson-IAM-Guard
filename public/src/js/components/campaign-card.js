import { escapeHtml } from '../utils/html.js';
import { decisionBadge, riskBadge } from '../utils/badges.js';

/**
 * Card de uma identidade na campanha. O botão usa data-attributes para que a
 * página trate o clique por delegação de eventos.
 */
export function campaignCard(identity) {
  const decisionBlock =
    identity.decision !== 'Pendente'
      ? `
        <div class="decision-note">
          <strong>Decisão Registrada:</strong> ${escapeHtml(identity.decision)} (${escapeHtml(identity.deadline)}) — <em>"${escapeHtml(identity.justification)}"</em> • Evidência: <span class="text-danger font-medium">${escapeHtml(identity.evidence)}</span>
        </div>
      `
      : '';

  return `
    <div class="identity-card">
      <div class="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div class="space-y-1.5 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-sm font-semibold strong">${escapeHtml(identity.name)}</span>
            <span class="text-xs muted">• ${escapeHtml(identity.vendor)}</span>
            ${riskBadge(identity.risk)}
            ${decisionBadge(identity.decision)}
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1 text-xs muted pt-1">
            <div><strong>Sistema:</strong> ${escapeHtml(identity.system)}</div>
            <div><strong>Permissão:</strong> ${escapeHtml(identity.permission)}</div>
            <div><strong>Proprietário:</strong> ${escapeHtml(identity.owner)}</div>
            <div><strong>Contrato:</strong> ${escapeHtml(identity.contractStatus)}</div>
            <div><strong>Último Uso:</strong> ${escapeHtml(identity.lastLogin)}</div>
            <div><strong>MFA:</strong> ${identity.mfa ? 'Ativo (FIDO2)' : 'N/A (Conta NHI)'}</div>
          </div>
          <div class="ai-note">
            <i data-lucide="bot" class="w-4 h-4 text-danger shrink-0 mt-0.5"></i>
            <div>
              <strong>Recomendação do Agente (${escapeHtml(identity.aiRecommendation)}):</strong> ${escapeHtml(identity.aiReason)}
            </div>
          </div>
          ${decisionBlock}
        </div>

        <div class="flex sm:flex-row lg:flex-col gap-2 shrink-0">
          <button type="button" data-action="review" data-id="${escapeHtml(identity.id)}" class="btn btn-primary btn-sm">
            <i data-lucide="edit-3" class="w-3.5 h-3.5"></i> ${identity.decision === 'Pendente' ? 'Revisar Acesso' : 'Alterar Decisão'}
          </button>
        </div>
      </div>
    </div>
  `;
}
