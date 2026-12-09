/**
 * Recria os ícones Lucide depois de qualquer alteração de markup.
 * A guarda evita quebrar o app caso o CDN esteja indisponível.
 */
export function refreshIcons() {
  if (typeof window.lucide?.createIcons === 'function') {
    window.lucide.createIcons();
  }
}
