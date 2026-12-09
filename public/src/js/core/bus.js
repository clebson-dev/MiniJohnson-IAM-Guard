/**
 * Barramento simples de eventos para desacoplar componentes que não devem se
 * conhecer diretamente (ex.: card da campanha abrindo o modal de decisão).
 */
const target = new EventTarget();

export const EVENTS = Object.freeze({
  OPEN_DECISION: 'decision:open',
  OPEN_APPROVAL: 'approval:open',
  NEW_REQUEST: 'request:new',
  LOGOUT: 'auth:logout',
  TAB_CHANGED: 'tab:changed',
});

export const bus = {
  emit(eventName, detail) {
    target.dispatchEvent(new CustomEvent(eventName, { detail }));
  },

  on(eventName, listener) {
    const handler = (event) => listener(event.detail);
    target.addEventListener(eventName, handler);
    return () => target.removeEventListener(eventName, handler);
  },
};
