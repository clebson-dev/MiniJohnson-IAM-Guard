import { qs } from '../core/dom.js';
import { escapeHtml } from '../utils/html.js';
import { toast } from '../components/toast.js';
import { refreshIcons } from '../core/icons.js';

function auditLogRow(log) {
  return `
    <tr>
      <td class="cell-code whitespace-nowrap">${escapeHtml(log.timestamp)}</td>
      <td class="cell-strong">${escapeHtml(log.identity)}</td>
      <td class="cell-brand">${escapeHtml(log.action)}</td>
      <td>${escapeHtml(log.actor)}</td>
      <td>${escapeHtml(log.justification)}</td>
      <td class="cell-code">${escapeHtml(log.evidence)}</td>
      <td class="cell-code" title="${escapeHtml(log.hash || '')}">${escapeHtml((log.hash || '').slice(0, 12))}…</td>
    </tr>
  `;
}

function setBusy(button, busy, idleLabel) {
  if (!button) return;
  button.disabled = busy;
  button.classList.toggle('opacity-60', busy);
  if (busy) {
    button.innerHTML = '<i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i> Executando...';
  } else {
    button.innerHTML = idleLabel;
  }
  refreshIcons();
}

export function createAuditPage({ store }) {
  async function runScan(button) {
    const idle = '<i data-lucide="scan-line" class="w-3.5 h-3.5"></i> Executar Varredura Agora';
    setBusy(button, true, idle);
    try {
      const orphans = await store.runOrphanScan();
      const box = qs('#orphan-scan-result');
      if (!box) return;

      if (orphans.length === 0) {
        box.className = 'alert alert-success';
        box.innerHTML = '<strong>Varredura concluída:</strong> Nenhum acesso órfão ativo encontrado no momento.';
        toast.show('Varredura de órfãos concluída: nenhum desvio ativo.');
      } else {
        box.className = 'alert alert-danger';
        box.innerHTML =
          `<strong>${orphans.length} Acesso(s) Órfão(s) Detectado(s):</strong> ` +
          orphans
            .map(
              (orphan) =>
                `<span class="badge badge-danger mr-1 mt-1">${escapeHtml(orphan.name)} (${escapeHtml(orphan.system)})</span>`,
            )
            .join('') +
          `<div class="mt-2">Ação recomendada: Revogar na aba <strong>Campanha de Recertificação</strong>. Evento gravado na trilha imutável.</div>`;
        toast.show(`${orphans.length} acesso(s) órfão(s) detectado(s) e auditado(s).`, 'error');
      }
    } catch (error) {
      toast.show(error.message, 'error');
    } finally {
      setBusy(button, false, idle);
    }
  }

  async function runSla(button) {
    const idle = '<i data-lucide="alarm-clock" class="w-3.5 h-3.5"></i> Simular SLA Vencido';
    setBusy(button, true, idle);
    try {
      const result = await store.escalatePendingSla();
      const box = qs('#sla-sim-result');
      if (!box) return;
      box.className = 'alert alert-warning';
      box.innerHTML = `<strong>SLA D+7 aplicado:</strong> ${escapeHtml(result.message)} Escalonamento para o CISO e evento de auditoria registrados.`;
      toast.show(`SLA D+7: ${result.count} conta(s) suspensa(s) preventivamente.`);
    } catch (error) {
      toast.show(error.message, 'error');
    } finally {
      setBusy(button, false, idle);
    }
  }

  async function verifyChain(button) {
    const idle = '<i data-lucide="shield-check" class="w-3.5 h-3.5"></i> Verificar Integridade';
    setBusy(button, true, idle);
    try {
      const result = await store.verifyAudit();
      const box = qs('#audit-verify-result');
      if (!box) return;
      if (result.valid) {
        box.className = 'alert alert-success mt-3';
        box.innerHTML = `<strong>Cadeia íntegra:</strong> ${result.checked} registro(s) verificados. Hash head: <span class="mono text-[10px]">${escapeHtml((result.head || '').slice(0, 20))}…</span>`;
        toast.show('Cadeia de auditoria verificada: íntegra.');
      } else {
        box.className = 'alert alert-danger mt-3';
        box.innerHTML = `<strong>Falha de integridade:</strong> divergência no registro ${escapeHtml(result.brokenAt)}.`;
        toast.show('Falha de integridade detectada na auditoria.', 'error');
      }
      box.classList.remove('hidden');
    } catch (error) {
      toast.show(error.message, 'error');
    } finally {
      setBusy(button, false, idle);
    }
  }

  return {
    render() {
      return `
        <section id="tab-audit" class="tab-panel hidden space-y-6 fade-in">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="panel">
              <div class="flex items-start justify-between gap-3 mb-2">
                <h3 class="section-title flex items-center gap-2">
                  <i data-lucide="user-x" class="w-4 h-4 text-danger"></i> Detecção de Acessos Órfãos
                </h3>
                <button type="button" id="btn-scan-orphans" class="btn btn-primary btn-xs">
                  Executar Varredura Agora
                </button>
              </div>
              <p class="text-xs muted mb-3">Cruza base de contratos encerrados e telemetria de último login (&gt;30 dias) com contas ainda ativas. A varredura lê o PostgreSQL e grava evento na trilha imutável.</p>
              <div id="orphan-scan-result" class="alert alert-neutral">
                Clique em "Executar Varredura Agora" para identificar contas órfãs na base sintética.
              </div>
            </div>

            <div class="panel">
              <div class="flex items-start justify-between gap-3 mb-2">
                <h3 class="section-title flex items-center gap-2">
                  <i data-lucide="alarm-clock" class="w-4 h-4 text-warning"></i> Resposta a Aprovação Atrasada (SLA)
                </h3>
                <button type="button" id="btn-simulate-sla" class="btn btn-secondary btn-xs">
                  Simular SLA Vencido
                </button>
              </div>
              <p class="text-xs muted mb-3">Se o aprovador não revisar até D+5: alerta no Jira → suspensão preventiva em D+7 → escalonamento para CISO/Auditor. A simulação suspende de verdade as identidades pendentes.</p>
              <div id="sla-sim-result" class="alert alert-neutral">
                Clique em "Simular SLA Vencido" para testar a política de escalonamento e suspensão preventiva.
              </div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head-row mb-4">
              <div>
                <h2 class="panel-title">Etapa 5 — Modelo de Registro de Auditoria Imutável</h2>
                <p class="panel-subtitle">Trilha append-only com hash chain SHA-256 (quem aprovou/revisou, justificativa, decisão, evidência e ticket). WORM externo de 5 anos via exportação para S3/MinIO fica na fase 2.</p>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" id="btn-verify-chain" class="btn btn-primary btn-xs">
                  <i data-lucide="shield-check" class="w-3.5 h-3.5"></i> Verificar Integridade
                </button>
                <button type="button" id="btn-export-csv" class="btn btn-secondary btn-xs">
                  <i data-lucide="download" class="w-3.5 h-3.5"></i> Exportar Logs (CSV)
                </button>
              </div>
            </div>

            <div id="audit-verify-result" class="hidden"></div>

            <div class="table-shell mt-3">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Data/Hora</th>
                    <th>Identidade</th>
                    <th>Ação / Decisão</th>
                    <th>Responsável / Ator</th>
                    <th>Justificativa</th>
                    <th>Evidência / Ticket</th>
                    <th>Hash</th>
                  </tr>
                </thead>
                <tbody id="audit-tbody"></tbody>
              </table>
            </div>
            <p class="micro mt-2">O CSV inclui hash anterior e hash atual de cada registro, permitindo recalcular a cadeia fora da plataforma.</p>
          </div>
        </section>
      `;
    },

    mount() {
      const scanButton = qs('#btn-scan-orphans');
      scanButton?.addEventListener('click', () => runScan(scanButton));

      const slaButton = qs('#btn-simulate-sla');
      slaButton?.addEventListener('click', () => runSla(slaButton));

      const verifyButton = qs('#btn-verify-chain');
      verifyButton?.addEventListener('click', () => verifyChain(verifyButton));

      qs('#btn-export-csv')?.addEventListener('click', () => {
        window.location.href = '/api/audit/export.csv';
        toast.show('Exportação CSV iniciada (hash chain incluída).');
      });
    },

    update(state) {
      const tbody = qs('#audit-tbody');
      if (tbody) tbody.innerHTML = state.auditLogs.map(auditLogRow).join('');
    },
  };
}
