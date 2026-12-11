import { qs } from '../core/dom.js';
import { bus, EVENTS } from '../core/bus.js';
import { escapeHtml } from '../utils/html.js';
import { toast } from './toast.js';

export function createDecisionModal({ store }) {
  let currentId = null;

  function setOpen(isOpen) {
    const modal = qs('#modal-decision');
    if (!modal) return;

    modal.classList.toggle('hidden', !isOpen);
    modal.classList.toggle('flex', isOpen);
  }

  function close() {
    setOpen(false);
    currentId = null;
  }

  function open(id) {
    const state = store.getState();
    const identity = state?.identities?.find((item) => item.id === id);
    if (!identity) return;

    currentId = id;
    const privileged = /admin|root|global|privilegiad|superuser/i.test(identity.permission || '');
    const user = state.user;

    qs('#decision-id').value = identity.id;
    qs('#decision-action').value =
      identity.decision === 'Pendente' ? identity.aiRecommendation : identity.decision;
    qs('#decision-deadline').value =
      identity.decision === 'Pendente' || !identity.deadline || identity.deadline === 'Pendente'
        ? '90 dias'
        : identity.deadline;
    qs('#decision-justification').value = identity.justification || identity.aiReason;
    qs('#decision-evidence').value = identity.evidence || `JIRA-REC-${identity.id} + Log BeyondTrust`;
    qs('#modal-identity-summary').innerHTML = `
      <div class="space-y-1">
        <div><strong>${escapeHtml(identity.name)}</strong> (${escapeHtml(identity.vendor)}) — ${escapeHtml(identity.system)}</div>
        <div>Permissão atual: <strong>${escapeHtml(identity.permission)}</strong> | Proprietário: ${escapeHtml(identity.owner)}</div>
        <div>Status: ${escapeHtml(identity.status)} • Validade: ${escapeHtml(identity.validUntil || '—')} • Risco: ${escapeHtml(identity.risk)}</div>
      </div>
    `;

    const hint = qs('#decision-privilege-hint');
    if (hint) {
      if (privileged && !['CISO', 'ADMIN'].includes(user?.role)) {
        hint.textContent = 'Acesso privilegiado: qualquer decisão (Manter, Reduzir ou Revogar) exige CISO ou ADMIN. O proprietário não decide sozinho sobre privilégio.';
        hint.classList.remove('hidden');
      } else if (privileged) {
        hint.textContent = 'Acesso privilegiado: você está autenticado como CISO/Admin; a decisão será auditada com dupla responsabilidade.';
        hint.classList.remove('hidden');
      } else {
        hint.classList.add('hidden');
      }
    }

    setOpen(true);
  }

  return {
    render() {
      return `
        <div id="modal-decision" role="dialog" aria-modal="true" aria-labelledby="decision-modal-title" class="modal-backdrop hidden items-center justify-center">
          <div class="modal-card">
            <div class="modal-head">
              <h3 id="decision-modal-title" class="modal-title">Registrar Decisão de Recertificação</h3>
              <button type="button" id="close-modal-decision" class="btn-icon" aria-label="Fechar"><i data-lucide="x" class="w-5 h-5"></i></button>
            </div>
            <div id="modal-identity-summary" class="modal-summary"></div>
            <div id="decision-privilege-hint" class="hidden alert alert-warning mt-3"></div>
            <form id="form-decision" method="post" action="/" class="mt-4 space-y-3 text-xs">
              <input type="hidden" id="decision-id" />
              <div>
                <label for="decision-action" class="field-label">Decisão Final</label>
                <select id="decision-action" class="select">
                  <option value="Manter">Manter Acesso (Renovar Prazo)</option>
                  <option value="Reduzir">Reduzir Privilégios (Menor Privilégio)</option>
                  <option value="Revogar">Revogar Acesso Imediatamente</option>
                </select>
              </div>
              <div>
                <label for="decision-deadline" class="field-label">Novo Prazo / Validade</label>
                <input type="text" id="decision-deadline" class="input" placeholder="Ex: 90 dias (até 04/03/2027)" required />
              </div>
              <div>
                <label for="decision-justification" class="field-label">Justificativa Obrigatória</label>
                <textarea id="decision-justification" rows="3" class="textarea" placeholder="Descreva o motivo técnico ou contratual..." required minlength="10"></textarea>
              </div>
              <div>
                <label for="decision-evidence" class="field-label">Evidência Anexada (Jira / BeyondTrust / Contrato)</label>
                <input type="text" id="decision-evidence" class="input" required minlength="3" />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" id="cancel-modal-decision" class="btn btn-secondary">Cancelar</button>
                <button type="submit" id="decision-submit" class="btn btn-primary">Confirmar & Auditar</button>
              </div>
            </form>
          </div>
        </div>
      `;
    },

    mount() {
      qs('#close-modal-decision')?.addEventListener('click', close);
      qs('#cancel-modal-decision')?.addEventListener('click', close);

      qs('#form-decision')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!currentId) return;

        const submit = qs('#decision-submit');
        const payload = {
          action: qs('#decision-action').value,
          deadline: qs('#decision-deadline').value.trim(),
          justification: qs('#decision-justification').value.trim(),
          evidence: qs('#decision-evidence').value.trim(),
        };

        submit.disabled = true;
        submit.textContent = 'Registrando...';

        try {
          const identity = await store.recordDecision(currentId, payload);
          close();
          toast.show(`Decisão "${payload.action}" registrada para ${identity.name} e gravada na auditoria.`);
        } catch (error) {
          toast.show(error.message, 'error');
        } finally {
          submit.disabled = false;
          submit.textContent = 'Confirmar & Auditar';
        }
      });

      bus.on(EVENTS.OPEN_DECISION, open);
    },
  };
}
