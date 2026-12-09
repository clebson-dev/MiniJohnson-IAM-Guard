import { qs, qsa } from '../core/dom.js';
import { IAM_CONTROLS, LIFECYCLE_STEPS } from '../data/content.js';
import { escapeHtml } from '../utils/html.js';
import { toast } from '../components/toast.js';
import { refreshIcons } from '../core/icons.js';

const ABAC_TONES = {
  rose: 'mt-4 alert alert-danger',
  amber: 'mt-4 alert alert-warning',
  emerald: 'mt-4 alert alert-success',
};

function renderStepButtons() {
  return LIFECYCLE_STEPS.map(
    (step, index) => `
      <button type="button" data-step="${index}" class="step-card lifecycle-btn${index === 0 ? ' is-active' : ''}">
        <div class="step-label">${step.navLabel}</div>
        <div class="step-title">${step.navTitle}</div>
        <div class="step-hint">${step.navHint}</div>
      </button>
    `,
  ).join('');
}

function renderIamControls() {
  return IAM_CONTROLS.map(
    (control) => `
      <li class="flex items-start gap-2"><i data-lucide="check-circle-2" class="w-4 h-4 text-danger shrink-0 mt-0.5"></i><span>${control}</span></li>
    `,
  ).join('');
}

export function createLifecyclePage({ store }) {
  let evaluating = false;

  function selectStep(index) {
    qsa('.lifecycle-btn').forEach((button, buttonIndex) => {
      button.classList.toggle('is-active', buttonIndex === index);
    });

    const step = LIFECYCLE_STEPS[index];
    const detail = qs('#lifecycle-detail');
    if (!step || !detail) return;

    detail.innerHTML = `
      <div class="detail-title">${step.title}</div>
      <p class="muted">${step.description}</p>
    `;
  }

  async function evaluateAbac() {
    if (evaluating || !store.getState()) return;
    evaluating = true;
    const box = qs('#abac-result');
    try {
      const result = await store.evaluateAbac({
        contractActive: qs('#abac-contract').checked,
        mfaValid: qs('#abac-mfa').checked,
        ttlValid: qs('#abac-ttl').checked,
        pamAccess: qs('#abac-pam').checked,
        identityId: qs('#lifecycle-identity')?.value || null,
      });

      if (!box) return;
      box.className = ABAC_TONES[result.tone] || ABAC_TONES.amber;
      box.innerHTML = `<strong>${escapeHtml(result.title)}</strong> ${escapeHtml(result.message)} <span class="block mt-1 micro">Avaliação persistida em abac_evaluations e na trilha de auditoria.</span>`;
      refreshIcons();
    } catch (error) {
      toast.show(error.message, 'error');
    } finally {
      evaluating = false;
    }
  }

  async function simulateEvent(button) {
    const type = button.getAttribute('data-event');
    const identityId = qs('#lifecycle-identity')?.value;
    const output = qs('#event-sim-output');

    if (!identityId) {
      toast.show('Selecione uma identidade para disparar o evento.', 'error');
      return;
    }

    button.disabled = true;
    button.classList.add('opacity-60');
    try {
      const result = await store.triggerLifecycleEvent(type, identityId);
      if (output) {
        output.classList.remove('hidden');
        output.className = 'mt-3 alert alert-brand';
        output.innerHTML = `<strong>${escapeHtml(result.identity.name)}:</strong> ${escapeHtml(result.message)}<div class="mt-1 micro">Estado persistido no PostgreSQL e evento gravado na cadeia de auditoria.</div>`;
      }
      toast.show(result.message);
      refreshIcons();
    } catch (error) {
      toast.show(error.message, 'error');
    } finally {
      button.disabled = false;
      button.classList.remove('opacity-60');
    }
  }

  return {
    render() {
      return `
        <section id="tab-lifecycle" class="tab-panel hidden space-y-6 fade-in">
          <div class="panel">
            <div class="panel-head-row mb-4">
              <div>
                <h2 class="panel-title">Etapa 2 — Fluxograma do Ciclo de Vida dos Acessos</h2>
                <p class="panel-subtitle">Clique em qualquer etapa ou simule um evento crítico abaixo para ver a reação automática do fluxo.</p>
              </div>
              <span class="chip chip-warning">Conectores Jira/Entra/PAM/ERP em dry-run</span>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-5" id="lifecycle-steps">
              ${renderStepButtons()}
            </div>

            <div id="lifecycle-detail" class="lifecycle-detail"></div>

            <div class="mt-5 pt-4 border-t border-line">
              <div class="panel-head-row mb-2">
                <div class="text-xs font-semibold strong">Simular Gatilho de Evento no Ciclo de Vida (altera estado real):</div>
                <div class="w-full sm:w-72">
                  <label for="lifecycle-identity" class="field-label">Identidade afetada</label>
                  <select id="lifecycle-identity" class="select"></select>
                </div>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" data-event="fim_contrato" class="event-sim-btn btn btn-secondary btn-sm">
                  Simular Fim de Contrato
                </button>
                <button type="button" data-event="mudanca_funcao" class="event-sim-btn btn btn-secondary btn-sm">
                  Simular Mudança de Função
                </button>
                <button type="button" data-event="inatividade" class="event-sim-btn btn btn-secondary btn-sm">
                  Simular Inatividade (&gt; 30 dias)
                </button>
              </div>
              <div id="event-sim-output" class="mt-3 hidden"></div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div class="panel">
              <h2 class="panel-title">Etapa 3 — Motor de Decisão ABAC (Simulador ao Vivo)</h2>
              <p class="panel-subtitle mb-4">Teste como atributos dinâmicos substituem permissões fixas de RBAC. Cada avaliação é chamada na API e auditada.</p>

              <div class="space-y-3 text-xs">
                <label class="checkbox-row">
                  <span class="muted">Contrato vigente no ERP/RH (<code class="text-danger mono">contrato_ativo</code>)</span>
                  <input type="checkbox" id="abac-contract" checked class="checkbox" />
                </label>
                <label class="checkbox-row">
                  <span class="muted">MFA FIDO2 / Authenticator validado (<code class="text-danger mono">mfa_ok</code>)</span>
                  <input type="checkbox" id="abac-mfa" checked class="checkbox" />
                </label>
                <label class="checkbox-row">
                  <span class="muted">Acesso dentro da janela de validade (<code class="text-danger mono">ttl_valido</code>)</span>
                  <input type="checkbox" id="abac-ttl" checked class="checkbox" />
                </label>
                <label class="checkbox-row">
                  <span class="muted">Acesso Privilegiado via BeyondTrust PAM (<code class="text-danger mono">pam_jit</code>)</span>
                  <input type="checkbox" id="abac-pam" checked class="checkbox" />
                </label>
              </div>

              <div id="abac-result" class="mt-4 p-4 rounded-jj border text-xs"></div>
            </div>

            <div class="panel space-y-3">
              <h2 class="panel-title">Controles de IAM & Atenção Técnica</h2>
              <div class="alert alert-warning flex gap-2.5">
                <i data-lucide="alert-circle" class="w-4 h-4 text-warning shrink-0 mt-0.5"></i>
                <div>
                  <strong>Atenção Técnica:</strong> MFA aumenta a segurança da autenticação, mas <strong>não substitui</strong> a avaliação da necessidade de cada permissão (menor privilégio e recertificação).
                </div>
              </div>
              <ul class="space-y-2 text-xs muted">
                ${renderIamControls()}
              </ul>
            </div>
          </div>
        </section>
      `;
    },

    mount() {
      qsa('.lifecycle-btn').forEach((button) => {
        button.addEventListener('click', () => selectStep(Number(button.getAttribute('data-step'))));
      });

      qsa('.event-sim-btn').forEach((button) => {
        button.addEventListener('click', () => simulateEvent(button));
      });

      ['abac-contract', 'abac-mfa', 'abac-ttl', 'abac-pam'].forEach((id) => {
        qs(`#${id}`)?.addEventListener('change', evaluateAbac);
      });
      qs('#lifecycle-identity')?.addEventListener('change', evaluateAbac);

      selectStep(0);
    },

    update(state) {
      const select = qs('#lifecycle-identity');
      if (select) {
        const previous = select.value;
        select.innerHTML = (state.identities || [])
          .map(
            (identity) =>
              `<option value="${escapeHtml(identity.id)}">${escapeHtml(identity.id)} — ${escapeHtml(identity.name)} (${escapeHtml(identity.status)})</option>`,
          )
          .join('');
        if (previous && (state.identities || []).some((identity) => identity.id === previous)) {
          select.value = previous;
        }
      }
      if (!qs('#abac-result')?.innerHTML.trim() && !evaluating) {
        evaluateAbac();
      }
    },
  };
}
