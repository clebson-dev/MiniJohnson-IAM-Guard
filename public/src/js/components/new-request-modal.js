import { qs } from '../core/dom.js';
import { bus, EVENTS } from '../core/bus.js';
import { escapeHtml } from '../utils/html.js';
import { refreshIcons } from '../core/icons.js';
import { toast } from './toast.js';

export function createNewRequestModal({ store }) {
  function setOpen(isOpen) {
    const modal = qs('#modal-new-request');
    if (!modal) return;

    modal.classList.toggle('hidden', !isOpen);
    modal.classList.toggle('flex', isOpen);
  }

  function fillSelect(select, options, placeholder) {
    if (!select) return;
    select.innerHTML = [
      `<option value="">${placeholder}</option>`,
      ...options.map((option) => `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`),
    ].join('');
  }

  function updateTypeLabel() {
    const state = store.getState();
    const vendorId = qs('#new-vendor')?.value;
    const vendor = state?.vendors?.find((item) => item.id === vendorId);
    const label = qs('#new-type-display');
    if (label) label.textContent = vendor?.type || '—';
  }

  function open() {
    const state = store.getState();
    if (!state) return;

    fillSelect(
      qs('#new-vendor'),
      (state.vendors || []).map((vendor) => ({ value: vendor.id, label: vendor.name })),
      'Selecione o fornecedor',
    );
    fillSelect(
      qs('#new-system'),
      (state.systems || []).map((system) => ({ value: system.id, label: system.name })),
      'Selecione o sistema',
    );

    const owners = (state.users || [])
      .filter((user) => ['APPROVER', 'CISO', 'ADMIN'].includes(user.role) && user.id !== state.user?.id)
      .map((user) => ({ value: user.id, label: `${user.name} — ${user.title || user.roleLabel}` }));
    fillSelect(qs('#new-owner'), owners, 'Selecione o proprietário interno');

    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const dateInput = qs('#new-contract-end');
    if (dateInput) {
      dateInput.min = tomorrow;
      dateInput.value = '2027-06-30';
    }

    updateTypeLabel();
    setOpen(true);
    refreshIcons();
  }

  function close() {
    setOpen(false);
  }

  return {
    render() {
      return `
        <div id="modal-new-request" role="dialog" aria-modal="true" aria-labelledby="new-request-modal-title" class="modal-backdrop hidden items-center justify-center">
          <div class="modal-card modal-card-wide">
            <div class="modal-head">
              <div>
                <h3 id="new-request-modal-title" class="modal-title">Nova Solicitação de Acesso</h3>
                <p class="field-hint">Ticket Jira simulado → validação ABAC → aprovação com SoD → provisionamento com TTL.</p>
              </div>
              <button type="button" id="close-modal-new" class="btn-icon" aria-label="Fechar"><i data-lucide="x" class="w-5 h-5"></i></button>
            </div>
            <form id="form-new-request" method="post" action="/" class="space-y-3 text-xs">
              <div>
                <label for="new-name" class="field-label">Nome do Terceiro / Identidade</label>
                <input type="text" id="new-name" class="input" placeholder="Ex: Rafael Mendes (Consultoria Alpha)" required minlength="3" />
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="new-vendor" class="field-label">Fornecedor</label>
                  <select id="new-vendor" class="select" required></select>
                </div>
                <div>
                  <label class="field-label">Tipo de Terceiro</label>
                  <div id="new-type-display" class="input muted">—</div>
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="new-system" class="field-label">Sistema Alvo</label>
                  <select id="new-system" class="select" required></select>
                </div>
                <div>
                  <label for="new-owner" class="field-label">Proprietário Interno (aprovador)</label>
                  <select id="new-owner" class="select" required></select>
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="new-perm" class="field-label">Permissão Solicitada (Menor Privilégio)</label>
                  <input type="text" id="new-perm" class="input" placeholder="Ex: Leitura de Logs / Operador N1" required minlength="3" />
                </div>
                <div>
                  <label for="new-contract-end" class="field-label">Data de Término do Contrato *</label>
                  <input type="date" id="new-contract-end" class="input" required />
                  <p class="field-hint">Obrigatória. O TTL do acesso será limitado a esta data e a 90 dias.</p>
                </div>
              </div>
              <div>
                <label for="new-justification" class="field-label">Justificativa de Negócio</label>
                <textarea id="new-justification" rows="3" class="textarea" placeholder="Descreva a necessidade, o escopo e a janela de uso..." required minlength="10"></textarea>
              </div>
              <div class="alert alert-warning">
                Provisionamento <strong>dry-run</strong>: a aprovação registra a intenção e cria a concessão com TTL no banco; nenhuma conta real é criada no Entra ID/PAM nesta fase.
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" id="cancel-modal-new" class="btn btn-secondary">Cancelar</button>
                <button type="submit" id="new-request-submit" class="btn btn-primary">Criar Ticket & Enviar para Aprovação</button>
              </div>
            </form>
          </div>
        </div>
      `;
    },

    mount() {
      const form = qs('#form-new-request');

      qs('#close-modal-new')?.addEventListener('click', close);
      qs('#cancel-modal-new')?.addEventListener('click', close);
      qs('#new-vendor')?.addEventListener('change', updateTypeLabel);

      form?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const submit = qs('#new-request-submit');

        const payload = {
          identityName: qs('#new-name').value.trim(),
          vendorId: qs('#new-vendor').value,
          systemId: qs('#new-system').value,
          permission: qs('#new-perm').value.trim(),
          justification: qs('#new-justification').value.trim(),
          contractEndDate: qs('#new-contract-end').value,
          ownerId: qs('#new-owner').value,
        };

        submit.disabled = true;
        submit.textContent = 'Criando ticket...';

        try {
          const request = await store.createRequest(payload);
          close();
          form.reset();
          toast.show(`Ticket ${request.ticket} criado e enviado para aprovação (${request.owner}).`);
        } catch (error) {
          toast.show(error.message, 'error');
        } finally {
          submit.disabled = false;
          submit.textContent = 'Criar Ticket & Enviar para Aprovação';
        }
      });

      bus.on(EVENTS.NEW_REQUEST, open);
    },
  };
}
