import { api, redirectToLogin } from './api.js';

/**
 * Store da aplicação: mantém o último snapshot retornado pela API e expõe
 * ações assíncronas que persistem no PostgreSQL. O frontend nunca altera o
 * estado localmente para simular uma decisão: ele recarrega o snapshot.
 */
export function createStore() {
  let state = null;
  const listeners = new Set();

  function notify() {
    for (const listener of listeners) listener(state);
  }

  async function refresh() {
    const next = await api.get('/api/state');
    state = next;
    notify();
    return state;
  }

  return {
    getState() {
      return state;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async init() {
      const session = await api.get('/api/auth/session');
      if (!session?.user) {
        redirectToLogin();
        return false;
      }
      await refresh();
      return true;
    },

    refresh,

    async applyLowRiskTriage() {
      const campaignId = state?.campaign?.id || 'CAMP-Q4-2026';
      const result = await api.post(`/api/campaigns/${campaignId}/triage`, {});
      await refresh();
      return result;
    },

    async runOrphanScan() {
      const result = await api.post('/api/orphans/scan', {});
      await refresh();
      return result.orphans ?? [];
    },

    async escalatePendingSla() {
      const result = await api.post('/api/sla/simulate', {});
      await refresh();
      return result;
    },

    async recordDecision(id, payload) {
      const result = await api.post(`/api/identities/${encodeURIComponent(id)}/decision`, payload);
      await refresh();
      return result.identity;
    },

    async createRequest(payload) {
      const result = await api.post('/api/requests', payload);
      await refresh();
      return result.request;
    },

    async approveRequest(id, justification) {
      const result = await api.post(`/api/requests/${encodeURIComponent(id)}/approve`, {
        justification,
      });
      await refresh();
      return result;
    },

    async rejectRequest(id, justification) {
      const result = await api.post(`/api/requests/${encodeURIComponent(id)}/reject`, {
        justification,
      });
      await refresh();
      return result;
    },

    async evaluateAbac(attributes) {
      const result = await api.post('/api/abac/evaluate', attributes);
      await refresh();
      return result;
    },

    async triggerLifecycleEvent(type, identityId) {
      const result = await api.post('/api/lifecycle/events', { type, identityId });
      await refresh();
      return result;
    },

    async verifyAudit() {
      const result = await api.get('/api/audit/verify');
      await refresh();
      return result;
    },

    async logout() {
      try {
        await api.post('/api/auth/logout', {});
      } finally {
        window.location.replace('/login.html');
      }
    },
  };
}
