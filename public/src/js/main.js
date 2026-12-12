import { bus, EVENTS } from './core/bus.js';
import { refreshIcons } from './core/icons.js';
import { createStore } from './services/store.js';
import { createAppHeader } from './components/app-header.js';
import { createDecisionModal } from './components/decision-modal.js';
import { createNewRequestModal } from './components/new-request-modal.js';
import { createApprovalModal } from './components/approval-modal.js';
import { toast } from './components/toast.js';
import { createOverviewPage } from './pages/overview-page.js';
import { createMatrixPage } from './pages/matrix-page.js';
import { createLifecyclePage } from './pages/lifecycle-page.js';
import { createCampaignPage } from './pages/campaign-page.js';
import { createAuditPage } from './pages/audit-page.js';
import { createAdminPage } from './pages/admin-page.js';

(async () => {
  const appRoot = document.getElementById('app');
  const overlayRoot = document.getElementById('overlay-root');

  if (!appRoot || !overlayRoot) {
    throw new Error('Elementos raiz do aplicativo não encontrados.');
  }

  const store = createStore();

  try {
    const authenticated = await store.init();
    if (!authenticated) {
      // O store já redireciona para /login.html.
      throw new Error('Sessão não autenticada.');
    }
  } catch (error) {
    appRoot.innerHTML = `
      <div class="min-h-screen flex items-center justify-center p-6">
        <div class="panel max-w-md w-full text-center">
          <span class="brand-mark mx-auto mb-4" aria-hidden="true">&amp;</span>
          <h1 class="panel-title">Não foi possível carregar a plataforma</h1>
          <p class="panel-subtitle">${String(error.message || error)}</p>
          <a href="/login.html" class="btn btn-primary mt-5">Ir para o login</a>
        </div>
      </div>
    `;
    throw error;
  }

  const header = createAppHeader();

  const pages = [
    createOverviewPage(),
    createMatrixPage(),
    createLifecyclePage({ store }),
    createCampaignPage({ store }),
    createAuditPage({ store }),
    createAdminPage(),
  ];

  const decisionModal = createDecisionModal({ store });
  const newRequestModal = createNewRequestModal({ store });
  const approvalModal = createApprovalModal({ store });

  appRoot.innerHTML = `
    ${header.render()}
    <main class="page-main">
      ${pages.map((page) => page.render()).join('')}
    </main>
  `;

  overlayRoot.innerHTML = `
    ${decisionModal.render()}
    ${newRequestModal.render()}
    ${approvalModal.render()}
    ${toast.render()}
  `;

  await header.mount();
  pages.forEach((page) => page.mount?.());
  decisionModal.mount();
  newRequestModal.mount();
  approvalModal.mount();

  bus.on(EVENTS.LOGOUT, () => store.logout());

  function render(state) {
    header.update(state);
    pages.forEach((page) => page.update?.(state));
    refreshIcons();
  }

  store.subscribe(render);
  render(store.getState());
})();
