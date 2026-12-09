import { qs } from '../core/dom.js';
import { bus, EVENTS } from '../core/bus.js';
import { escapeHtml } from '../utils/html.js';
import { toast } from './toast.js';

export function createApprovalModal({ store }) {
  let current = null;

  function setOpen(isOpen) {
    const modal = qs('#modal-approval');
    if (!modal) return;
    modal.classList.toggle('hidden', !isOpen);
    modal.classList.toggle('flex', isOpen);
  }

  function close() {
    setOpen(false);
    current = null;
  }

  function open({ id, mode }) {
    const request = (store.getState()?.requests || []).find((item) => item.id === id);
    if (!request) return;
    current = { request, mode };

    const title = mode === 'reject' ? 'Rejeitar Solicitação' : 'Aprovar Solicitação';
    qs('#approval-modal-title').textContent = title;
    qs('#approval-mode').value = mode;
    qs('#approval-id').value = request.id;
    qs('#approval-justification').value =
      mode === 'reject'
        ? ''
        : `Aprovo ${request.privileged ? 'com dupla aprovação' : 'a solicitação'} por aderência ao contrato e ao menor privilégio.`;
    qs('#approval-submit').textContent = mode === 'reject' ? 'Confirmar Rejeição' : 'Confirmar Aprovação';
    qs('#approval-submit').className =
      mode === 'reject'
        ? 'btn btn-danger'
        : 'btn btn-primary';

    qs('#approval-summary').innerHTML = `
      <div class="space-y-1">
        <div class="flex flex-wrap items-center gap-2">
          <span class="badge badge-neutral mono">${escapeHtml(request.ticket)}</span>
          <strong>${escapeHtml(request.identityName)}</strong>
          ${request.privileged ? '<span class="badge badge-danger">PRIVILEGIADO</span>' : ''}
        </div>
        <div><strong>Fornecedor:</strong> ${escapeHtml(request.vendor)} • <strong>Sistema:</strong> ${escapeHtml(request.system)}</div>
        <div><strong>Permissão:</strong> ${escapeHtml(request.permission)}</div>
        <div><strong>Contrato até:</strong> ${escapeHtml(request.contractEndDateLabel)} • <strong>Proprietário:</strong> ${escapeHtml(request.owner)}</div>
        <div><strong>Justificativa:</strong> ${escapeHtml(request.justification)}</div>
      </div>
    `;

    const hint = qs('#approval-hint');
    if (request.privileged && !(request.approvals || []).some((a) => a.stage === 'OWNER' && a.decision === 'Aprovado')) {
      hint.textContent = 'Acesso privilegiado: esta aprovação do proprietário ainda exigirá a aprovação do CISO.';
      hint.classList.remove('hidden');
    } else if (request.privileged) {
      hint.textContent = 'Dupla aprovação: registre a aprovação final como CISO.';
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
    }

    setOpen(true);
  }

  return {
    render() {
      return `
        <div id="modal-approval" role="dialog" aria-modal="true" aria-labelledby="approval-modal-title" class="modal-backdrop hidden items-center justify-center">
          <div class="modal-card">
            <div class="modal-head">
              <h3 id="approval-modal-title" class="modal-title">Aprovar Solicitação</h3>
              <button type="button" id="close-modal-approval" class="btn-icon" aria-label="Fechar"><i data-lucide="x" class="w-5 h-5"></i></button>
            </div>
            <div id="approval-summary" class="modal-summary"></div>
            <div id="approval-hint" class="hidden alert alert-warning mt-3"></div>
            <form id="form-approval" method="post" action="/" class="mt-4 space-y-3 text-xs">
              <input type="hidden" id="approval-id" />
              <input type="hidden" id="approval-mode" />
              <div>
                <label for="approval-justification" class="field-label">Justificativa Obrigatória</label>
                <textarea id="approval-justification" rows="3" class="textarea" required></textarea>
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" id="cancel-modal-approval" class="btn btn-secondary">Cancelar</button>
                <button type="submit" id="approval-submit" class="btn btn-primary">Confirmar</button>
              </div>
            </form>
          </div>
        </div>
      `;
    },

    mount() {
      qs('#close-modal-approval')?.addEventListener('click', close);
      qs('#cancel-modal-approval')?.addEventListener('click', close);

      qs('#form-approval')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!current) return;

        const id = qs('#approval-id').value;
        const mode = qs('#approval-mode').value;
        const justification = qs('#approval-justification').value.trim();
        const submit = qs('#approval-submit');

        submit.disabled = true;
        submit.textContent = 'Registrando...';

        try {
          if (mode === 'reject') {
            await store.rejectRequest(id, justification);
            toast.show('Solicitação rejeitada e registrada na auditoria.');
          } else {
            const result = await store.approveRequest(id, justification);
            if (result.fullyApproved) {
              toast.show('Solicitação aprovada e identidade provisionada com TTL.');
            } else if (result.awaitingCiso) {
              toast.show('Aprovação do proprietário registrada. Aguardando aprovação do CISO.');
            } else {
              toast.show('Aprovação registrada.');
            }
          }
          close();
        } catch (error) {
          toast.show(error.message, 'error');
        } finally {
          submit.disabled = false;
          submit.textContent = mode === 'reject' ? 'Confirmar Rejeição' : 'Confirmar Aprovação';
        }
      });

      bus.on(EVENTS.OPEN_APPROVAL, open);
    },
  };
}
