/**
 * Utilitários mínimos de DOM compartilhados pelos componentes.
 */

export function qs(selector, root = document) {
  return root.querySelector(selector);
}

export function qsa(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

/**
 * Delegação de eventos: evita registrar um listener por item de lista.
 */
export function delegate(root, eventName, selector, listener) {
  root.addEventListener(eventName, (event) => {
    const target = event.target instanceof Element ? event.target.closest(selector) : null;
    if (!target || !root.contains(target)) return;
    listener(event, target);
  });
}
