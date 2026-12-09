import { qs } from '../core/dom.js';
import { selectKpis } from '../core/selectors.js';

export const kpiCards = {
  render() {
    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="kpi-card">
          <div class="flex items-start justify-between gap-3">
            <span class="kpi-label">Identidades Monitoradas</span>
            <span class="kpi-icon"><i data-lucide="users" class="w-4 h-4"></i></span>
          </div>
          <div class="mt-4">
            <span id="kpi-total" class="kpi-value">0</span>
          </div>
          <p class="kpi-meta mt-2">terceiros (humanos + NHI)</p>
        </div>

        <div class="kpi-card">
          <div class="flex items-start justify-between gap-3">
            <span class="kpi-label">Pendentes de Recertificação</span>
            <span class="kpi-icon"><i data-lucide="clock" class="w-4 h-4"></i></span>
          </div>
          <div class="mt-4">
            <span id="kpi-pending" class="kpi-value kpi-alert">0</span>
          </div>
          <p class="kpi-meta mt-2">aguardando decisão</p>
        </div>

        <div class="kpi-card">
          <div class="flex items-start justify-between gap-3">
            <span class="kpi-label">Riscos / Acessos Órfãos</span>
            <span class="kpi-icon"><i data-lucide="alert-triangle" class="w-4 h-4"></i></span>
          </div>
          <div class="mt-4">
            <span id="kpi-orphans" class="kpi-value kpi-alert">0</span>
          </div>
          <p class="kpi-meta mt-2">contratos encerrados / inativos</p>
        </div>

        <div class="kpi-card">
          <div class="flex items-start justify-between gap-3">
            <span class="kpi-label">Eventos Auditáveis</span>
            <span class="kpi-icon"><i data-lucide="file-check-2" class="w-4 h-4"></i></span>
          </div>
          <div class="mt-4">
            <span id="kpi-logs" class="kpi-value">0</span>
          </div>
          <p class="kpi-meta mt-2">registros imutáveis</p>
        </div>
      </div>
    `;
  },

  update(state) {
    const { total, pending, orphans, logs } = selectKpis(state);

    const totalElement = qs('#kpi-total');
    const pendingElement = qs('#kpi-pending');
    const orphansElement = qs('#kpi-orphans');
    const logsElement = qs('#kpi-logs');

    if (totalElement) totalElement.textContent = total;
    if (pendingElement) pendingElement.textContent = pending;
    if (orphansElement) orphansElement.textContent = orphans;
    if (logsElement) logsElement.textContent = logs;
  },
};
