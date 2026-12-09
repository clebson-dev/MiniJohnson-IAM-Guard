(() => {
  const key = 'mj-docs-theme';
  let theme = 'light';
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'light' || saved === 'dark') {
      theme = saved;
    } else if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      theme = 'dark';
    }
  } catch {
    /* armazenamento indisponível */
  }
  document.documentElement.dataset.theme = theme;
})();
