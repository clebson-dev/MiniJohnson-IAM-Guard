import { qs } from '../core/dom.js';
import { MATRIX_ROWS, THIRD_PARTY_PROFILES } from '../data/content.js';
import { escapeHtml } from '../utils/html.js';
import { riskBadge } from '../utils/badges.js';

function renderProfiles() {
  return THIRD_PARTY_PROFILES.map(
    (profile) => `
      <div class="profile-card">
        <div class="flex items-center gap-2.5 mb-2">
          <span class="profile-icon"><i data-lucide="${profile.icon}" class="w-4 h-4"></i></span>
          <div class="profile-title">${profile.title}</div>
        </div>
        <p class="text-xs muted leading-relaxed">${profile.bodyHtml}</p>
      </div>
    `,
  ).join('');
}

function renderRows(filter = 'all') {
  const rows = MATRIX_ROWS.filter((row) => filter === 'all' || row.type === filter);

  return rows
    .map(
      (row) => `
        <tr>
          <td class="cell-strong">${escapeHtml(row.type)}</td>
          <td>${escapeHtml(row.system)}</td>
          <td>${escapeHtml(row.permission)}</td>
          <td>${escapeHtml(row.controls)}</td>
          <td class="cell-brand">${escapeHtml(row.ttl)}</td>
          <td>${escapeHtml(row.approver)}</td>
        </tr>
      `,
    )
    .join('');
}

export function createMatrixPage() {
  return {
    render() {
      return `
        <section id="tab-matrix" class="tab-panel hidden space-y-6 fade-in">
          <div class="panel">
            <div class="panel-head-row mb-4">
              <div>
                <h2 class="panel-title">Etapa 1 — Inventário de Terceiros e Matriz de Acessos</h2>
                <p class="panel-subtitle">Relação oficial: Terceiro × Sistema × Permissão (Menor Privilégio) × Prazo Máximo × Aprovador Interno.</p>
              </div>
              <div class="flex flex-wrap gap-2">
                <select id="filter-matrix-type" class="select select-inline">
                  <option value="all">Todos os Tipos de Terceiros</option>
                  <option value="Consultoria de TI & Cloud">Consultoria de TI & Cloud</option>
                  <option value="Manutenção Predial & IoT">Manutenção Predial & IoT</option>
                  <option value="Suporte Técnico & Service Desk">Suporte Técnico & Service Desk</option>
                </select>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              ${renderProfiles()}
            </div>

            <div class="table-shell">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Tipo de Terceiro</th>
                    <th>Sistema Alvo</th>
                    <th>Permissão (Menor Privilégio)</th>
                    <th>Controles Obrigatórios</th>
                    <th>Prazo / Ciclo</th>
                    <th>Aprovador Interno</th>
                  </tr>
                </thead>
                <tbody id="matrix-tbody">
                  ${renderRows()}
                </tbody>
              </table>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head-row mb-4">
              <div>
                <h2 class="panel-title">Inventário Operacional Persistido (PostgreSQL)</h2>
                <p class="panel-subtitle">Registros reais que alimentam a campanha, o ABAC e a auditoria. Alterações em decisões e eventos refletem nesta tabela.</p>
              </div>
              <span class="chip chip-neutral">Fonte: tabela identities</span>
            </div>
            <div class="table-shell">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Terceiro / Identidade</th>
                    <th>Sistema</th>
                    <th>Permissão Atual</th>
                    <th>Proprietário</th>
                    <th>Contrato</th>
                    <th>TTL</th>
                    <th>Status</th>
                    <th>Risco</th>
                  </tr>
                </thead>
                <tbody id="inventory-tbody"></tbody>
              </table>
            </div>
          </div>
        </section>
      `;
    },

    mount() {
      qs('#filter-matrix-type')?.addEventListener('change', (event) => {
        const tbody = qs('#matrix-tbody');
        if (tbody) tbody.innerHTML = renderRows(event.target.value);
      });
    },

    update(state) {
      const tbody = qs('#inventory-tbody');
      if (!tbody) return;
      const rows = state.identities || [];
      const statusClasses = {
        Ativo: 'badge badge-success',
        Suspenso: 'badge badge-warning',
        Revogado: 'badge badge-danger',
        Expirado: 'badge badge-neutral',
      };
      tbody.innerHTML = rows
        .map(
          (identity) => `
            <tr>
              <td class="cell-code">${escapeHtml(identity.id)}</td>
              <td>
                <div class="cell-strong">${escapeHtml(identity.name)}</div>
                <div class="micro">${escapeHtml(identity.vendor)}${identity.isNhi ? ' • NHI' : ''}</div>
              </td>
              <td>${escapeHtml(identity.system)}</td>
              <td>${escapeHtml(identity.permission)}</td>
              <td>${escapeHtml(identity.owner)}</td>
              <td>${escapeHtml(identity.contractStatus)}</td>
              <td class="cell-brand mono">${escapeHtml(identity.validUntil || '—')}</td>
              <td><span class="${statusClasses[identity.status] || statusClasses.Expirado}">${escapeHtml(identity.status)}</span></td>
              <td>${riskBadge(identity.risk)}</td>
            </tr>
          `,
        )
        .join('');
    },
  };
}
