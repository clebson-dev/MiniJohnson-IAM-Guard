import { delegate, qs } from '../core/dom.js';
import { bus, EVENTS } from '../core/bus.js';
import { refreshIcons } from '../core/icons.js';
import { campaignCard } from '../components/campaign-card.js';
import { toast } from '../components/toast.js';
import { escapeHtml } from '../utils/html.js';

function approvalTrail(approvals = []) {
  if (!approvals.length) return '';
  return `
    <div class="mt-2 flex flex-wrap gap-2">
      ${approvals
        .map(
          (approval) => `
            <span class="badge ${
              approval.decision === 'Aprovado' ? 'badge-success' : 'badge-danger'
            }" title="${escapeHtml(approval.justification)}">
              <strong>${approval.stage === 'CISO' ? 'CISO' : 'Proprietário'}:</strong>
              ${escapeHtml(approval.decision)} • ${escapeHtml(approval.approver)} • ${escapeHtml(approval.createdAt)}
            </span>
          `,
        )
        .join('')}
    </div>
  `;
}

function requestStage(request) {
  const ownerApproved = (request.approvals || []).some(
    (approval) => approval.stage === 'OWNER' && approval.decision === 'Aprovado',
  );
  const cisoApproved = (request.approvals || []).some(
    (approval) => approval.stage === 'CISO' && approval.decision === 'Aprovado',
  );
  if (request.status === 'Provisionada') return { label: 'Provisionada', tone: 'emerald' };
  if (request.status === 'Rejeitada') return { label: 'Rejeitada', tone: 'rose' };
  if (!ownerApproved) return { label: 'Aguardando proprietário', tone: 'amber' };
  if (request.privileged && !cisoApproved) return { label: 'Aguardando CISO (dupla aprovação)', tone: 'amber' };
  return { label: 'Aprovada', tone: 'emerald' };
}

const STAGE_CLASSES = {
  emerald: 'badge badge-success',
  amber: 'badge badge-warning',
  rose: 'badge badge-danger',
  slate: 'badge badge-neutral',
};

function requestCard(request, state) {
  const stage = requestStage(request);
  const user = state.user;
  const ownerApproved = (request.approvals || []).some(
    (approval) => approval.stage === 'OWNER' && approval.decision === 'Aprovado',
  );
  const cisoApproved = (request.approvals || []).some(
    (approval) => approval.stage === 'CISO' && approval.decision === 'Aprovado',
  );
  const isRequester = request.requesterId === user?.id;
  const isOwner = request.ownerId === user?.id;
  const canOwnerAct = !ownerApproved && (isOwner || user?.role === 'ADMIN');
  const canCisoAct =
    ownerApproved &&
    request.privileged &&
    !cisoApproved &&
    (user?.role === 'CISO' || user?.role === 'ADMIN');
  const canAct = !isRequester && (canOwnerAct || canCisoAct) && request.status === 'Pendente';

  const actionButtons = canAct
    ? `
      <div class="flex gap-2 shrink-0">
        <button type="button" data-action="approve-request" data-id="${escapeHtml(request.id)}"
          class="btn btn-primary btn-xs">
          Aprovar${canCisoAct ? ' (CISO)' : ''}
        </button>
        <button type="button" data-action="reject-request" data-id="${escapeHtml(request.id)}"
          class="btn btn-danger-outline btn-xs">
          Rejeitar
        </button>
      </div>
    `
    : `<div class="micro max-w-[180px] text-right">${
        isRequester
          ? 'Você é o solicitante (SoD bloqueia decisão).'
          : request.status === 'Pendente'
            ? `Sem ação disponível para ${escapeHtml(user?.roleLabel || 'seu perfil')}.`
            : ''
      }</div>`;

  return `
    <div class="request-card">
      <div class="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
        <div class="space-y-1.5 flex-1 text-xs">
          <div class="flex flex-wrap items-center gap-2">
            <span class="badge badge-neutral mono">${escapeHtml(request.ticket)}</span>
            <span class="text-sm font-semibold strong">${escapeHtml(request.identityName)}</span>
            ${request.privileged ? '<span class="badge badge-danger">PRIVILEGIADO</span>' : ''}
            <span class="${STAGE_CLASSES[stage.tone]}">${escapeHtml(stage.label)}</span>
            ${request.status === 'Provisionada' ? '<span class="badge badge-brand">TTL ativo</span>' : ''}
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1 muted">
            <div><strong>Fornecedor:</strong> ${escapeHtml(request.vendor)}</div>
            <div><strong>Sistema:</strong> ${escapeHtml(request.system)}</div>
            <div><strong>Permissão:</strong> ${escapeHtml(request.permission)}</div>
            <div><strong>Solicitante:</strong> ${escapeHtml(request.requester)}</div>
            <div><strong>Proprietário:</strong> ${escapeHtml(request.owner)}</div>
            <div><strong>Fim do contrato:</strong> ${escapeHtml(request.contractEndDateLabel)}</div>
          </div>
          <div class="muted"><strong>Justificativa:</strong> ${escapeHtml(request.justification)}</div>
          ${approvalTrail(request.approvals)}
        </div>
        ${actionButtons}
      </div>
    </div>
  `;
}

function renderRequests(state) {
  const list = qs('#approvals-list');
  if (!list) return;
  const requests = state.requests || [];

  if (!requests.length) {
    list.innerHTML = '<div class="empty-state">Nenhuma solicitação registrada.</div>';
    return;
  }

  list.innerHTML = requests.map((request) => requestCard(request, state)).join('');
  refreshIcons();
}

export function createCampaignPage({ store }) {
  function renderList(state) {
    const list = qs('#campaign-list');
    if (!list) return;

    const filter = qs('#filter-campaign-status')?.value ?? 'all';
    const items = state.identities.filter(
      (identity) => filter === 'all' || identity.decision === filter,
    );

    if (items.length === 0) {
      list.innerHTML = `<div class="empty-state">Nenhuma identidade encontrada para o filtro selecionado.</div>`;
      return;
    }

    list.innerHTML = items.map(campaignCard).join('');
    refreshIcons();
  }

  async function handleTriage(button) {
    button.disabled = true;
    button.classList.add('opacity-60');
    button.innerHTML = '<i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i> Triando...';
    refreshIcons();
    try {
      const result = await store.applyLowRiskTriage();
      toast.show(result.message || 'Triagem concluída.');
    } catch (error) {
      toast.show(error.message, 'error');
    } finally {
      button.disabled = false;
      button.classList.remove('opacity-60');
      button.innerHTML = '<i data-lucide="sparkles" class="w-3.5 h-3.5"></i> Aplicar Triagem do Agente (Baixo Risco)';
      refreshIcons();
    }
  }

  return {
    render() {
      return `
        <section id="tab-campaign" class="tab-panel hidden space-y-5 fade-in">
          <div class="panel">
            <div class="panel-head-row mb-4">
              <div>
                <h2 class="panel-title">Fila de Aprovações — Segregação de Funções (Jira → ABAC)</h2>
                <p class="panel-subtitle">Solicitante não aprova a própria solicitação. Acesso privilegiado exige proprietário + CISO. A aprovação final provisiona a identidade com TTL.</p>
              </div>
              <span class="chip chip-warning">Provisionamento dry-run: Entra ID + BeyondTrust</span>
            </div>
            <div id="approvals-list" class="space-y-3"></div>
          </div>

          <div class="panel">
            <div class="panel-head-row mb-4">
              <div>
                <h2 class="panel-title">Etapa 4 — Campanha de Recertificação Q4/2026 (7 Identidades Fictícias)</h2>
                <p class="panel-subtitle">Revise cada acesso usando a recomendação explicável do Agente Autônomo. Toda decisão exige justificativa e gera evidência auditável.</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <select id="filter-campaign-status" class="select select-inline">
                  <option value="all">Todos os Status</option>
                  <option value="Pendente">Pendentes</option>
                  <option value="Manter">Decisão: Manter</option>
                  <option value="Reduzir">Decisão: Reduzir</option>
                  <option value="Revogar">Decisão: Revogar</option>
                </select>
                <button type="button" id="btn-ai-assist" class="btn btn-primary btn-sm">
                  <i data-lucide="sparkles" class="w-3.5 h-3.5"></i> Aplicar Triagem do Agente (Baixo Risco)
                </button>
              </div>
            </div>

            <div class="mb-4 flex flex-wrap gap-2">
              <span class="chip chip-neutral">7 identidades • 6 humanas + 1 NHI</span>
              <span class="chip chip-neutral">SLA D+5: alerta • D+7: suspensão</span>
              <span class="chip chip-brand">Política XAI determinística e versionada</span>
            </div>

            <div id="campaign-list" class="space-y-3"></div>
          </div>
        </section>
      `;
    },

    mount() {
      qs('#filter-campaign-status')?.addEventListener('change', () => {
        renderList(store.getState());
      });

      qs('#btn-ai-assist')?.addEventListener('click', (event) => handleTriage(event.currentTarget));

      const approvals = qs('#approvals-list');
      if (approvals) {
        delegate(approvals, 'click', '[data-action="approve-request"]', (_event, button) => {
          bus.emit(EVENTS.OPEN_APPROVAL, { id: button.dataset.id, mode: 'approve' });
        });
        delegate(approvals, 'click', '[data-action="reject-request"]', (_event, button) => {
          bus.emit(EVENTS.OPEN_APPROVAL, { id: button.dataset.id, mode: 'reject' });
        });
      }

      const list = qs('#campaign-list');
      if (list) {
        delegate(list, 'click', '[data-action="review"]', (_event, button) => {
          bus.emit(EVENTS.OPEN_DECISION, button.dataset.id);
        });
      }
    },

    update(state) {
      renderRequests(state);
      renderList(state);
    },
  };
}
