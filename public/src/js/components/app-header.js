import { qs, qsa } from '../core/dom.js';
import { bus, EVENTS } from '../core/bus.js';
import { selectKpis } from '../core/selectors.js';
import { getBranding, applyBranding, defaultBrandName } from '../services/branding.js';

export function createAppHeader() {
  let branding = null;

  async function initBranding() {
    try {
      branding = await getBranding();
    } catch {
      branding = null;
    }
    applyBranding(branding);
    renderBrand();
  }

  function renderBrand() {
    const name = qs('.brand-name');
    const mark = qs('.brand-mark');
    if (branding?.displayName && name) {
      name.textContent = branding.displayName;
    } else if (name) {
      name.textContent = defaultBrandName();
    }
    if (branding?.displayName && mark) {
      mark.textContent = branding.displayName.charAt(0);
    } else if (mark) {
      mark.textContent = defaultBrandName().charAt(0);
    }
  }

  function activateTab(tab) {
    qsa('.nav-tab').forEach((button) => {
      const isActive = button.getAttribute('data-tab') === tab;
      button.classList.toggle('tab-active', isActive);
      button.classList.toggle('tab-inactive', !isActive);
      button.setAttribute('aria-selected', String(isActive));
    });

    qsa('.tab-panel').forEach((panel) => panel.classList.add('hidden'));
    qs(`#tab-${tab}`)?.classList.remove('hidden');
    bus.emit(EVENTS.TAB_CHANGED, tab);
  }

  return {
    render() {
      return `
        <header class="app-header">
          <div class="app-header-inner">
            <div class="app-header-row">
              <div class="brand">
                <span class="brand-mark" aria-hidden="true">&amp;</span>
                <div class="brand-copy">
                  <div class="brand-name">MiniJohnson <span class="brand-suffix">IAM Guard</span></div>
                  <p class="brand-tagline">Governança, Certificação e Recertificação de Acessos de Terceiros (ABAC + PAM + Agente Autônomo)</p>
                  <div class="header-badges">
                    <span class="chip chip-neutral">MVP v2.1.1</span>
                    <span id="connectors-badge" class="chip chip-brand" title="Integrações Jira, Entra ID, PAM e ERP simuladas nesta fase">Integrações dry-run</span>
                  </div>
                </div>
              </div>

              <div class="header-actions">
                <div id="header-user" class="user-chip">
                  <div id="header-user-avatar" class="user-avatar">?</div>
                  <div class="leading-tight">
                    <div id="header-user-name" class="user-name">—</div>
                    <div id="header-user-role" class="user-role">—</div>
                  </div>
                </div>
                <button type="button" id="btn-new-request" class="btn btn-primary btn-sm">
                  <i data-lucide="plus-circle" class="w-4 h-4"></i>
                  <span>Nova Solicitação (Jira)</span>
                </button>
                <a href="/simulator/" target="_blank" rel="noopener" class="btn btn-secondary btn-sm" title="Abrir o simulador visual em nova aba (dados fictícios)">
                  <i data-lucide="circuit-board" class="w-3.5 h-3.5"></i>
                  <span>Simulador</span>
                </a>
                <a href="/docs/" target="_blank" rel="noopener" class="btn btn-secondary btn-sm" title="Abrir a documentação em nova aba">
                  <i data-lucide="book-open" class="w-3.5 h-3.5"></i>
                  <span>Documentação</span>
                </a>
                <button type="button" id="btn-logout" class="btn btn-ghost btn-sm" title="Encerrar sessão">
                  <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
                  <span>Sair</span>
                </button>
              </div>
            </div>

            <nav class="nav-tabs" aria-label="Navegação principal" role="tablist">
              <button type="button" role="tab" aria-selected="true" data-tab="overview" class="nav-tab tab-active">
                <i data-lucide="layout-dashboard" class="w-3.5 h-3.5"></i> Visão Geral & Tese
              </button>
              <button type="button" role="tab" aria-selected="false" data-tab="matrix" class="nav-tab tab-inactive">
                <i data-lucide="table-2" class="w-3.5 h-3.5"></i> Inventário & Matriz
              </button>
              <button type="button" role="tab" aria-selected="false" data-tab="lifecycle" class="nav-tab tab-inactive">
                <i data-lucide="git-branch" class="w-3.5 h-3.5"></i> Ciclo de Vida & ABAC
              </button>
              <button type="button" role="tab" aria-selected="false" data-tab="campaign" class="nav-tab tab-inactive">
                <i data-lucide="user-check" class="w-3.5 h-3.5"></i> Campanha de Recertificação
                <span id="badge-pending" class="tab-count">0</span>
              </button>
              <button type="button" role="tab" aria-selected="false" data-tab="audit" class="nav-tab tab-inactive">
                <i data-lucide="file-search" class="w-3.5 h-3.5"></i> Auditoria & Exceções
                <span id="badge-orphans" class="tab-count tab-count-alert">0</span>
              </button>
              <button type="button" role="tab" aria-selected="false" data-tab="admin" id="nav-tab-admin" class="nav-tab tab-inactive hidden">
                <i data-lucide="settings" class="w-3.5 h-3.5"></i> Administração
              </button>
            </nav>
          </div>
        </header>
      `;
    },

    async mount() {
      await initBranding();

      qsa('.nav-tab').forEach((button) => {
        button.addEventListener('click', () => {
          activateTab(button.getAttribute('data-tab'));
        });
      });

      qs('#btn-new-request')?.addEventListener('click', () => bus.emit(EVENTS.NEW_REQUEST));
      qs('#btn-logout')?.addEventListener('click', () => bus.emit(EVENTS.LOGOUT));
    },

    update(state) {
      const { pending, orphans } = selectKpis(state);
      const pendingBadge = qs('#badge-pending');
      const orphansBadge = qs('#badge-orphans');

      if (pendingBadge) pendingBadge.textContent = pending;
      if (orphansBadge) orphansBadge.textContent = orphans;

      const user = state.user;
      if (user) {
        const name = qs('#header-user-name');
        const role = qs('#header-user-role');
        const avatar = qs('#header-user-avatar');
        if (name) name.textContent = user.name;
        if (role) role.textContent = user.roleLabel || user.role;
        if (avatar) avatar.textContent = String(user.name || '?').charAt(0).toUpperCase();
        qs('#header-user')?.setAttribute('title', `${user.name} <${user.email}>`);
        qs('#header-user')?.setAttribute('data-role', user.role);
      }

      const canCreate = ['ADMIN', 'SPONSOR', 'IAM_ANALYST'].includes(user?.role);
      const createButton = qs('#btn-new-request');
      if (createButton) createButton.classList.toggle('hidden', !canCreate);

      const adminTab = qs('#nav-tab-admin');
      if (adminTab) adminTab.classList.toggle('hidden', user?.role !== 'ADMIN');

      const connectors = qs('#connectors-badge');
      if (connectors && state.meta?.connectors) {
        connectors.textContent = `${state.meta.connectors.length} conectores dry-run`;
      }
    },
  };
}
