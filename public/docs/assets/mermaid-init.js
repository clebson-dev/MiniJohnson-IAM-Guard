(function () {
  if (typeof mermaid === 'undefined') return;

  function isDark() {
    return document.documentElement.dataset.theme === 'dark';
  }

  mermaid.initialize({
    startOnLoad: false,
    theme: isDark() ? 'dark' : 'default',
    securityLevel: 'strict',
    flowchart: { useMaxWidth: true, htmlLabels: true },
  });

  function renderAll() {
    var nodes = document.querySelectorAll('.mermaid:not([data-processed])');
    if (!nodes.length) return;
    nodes.forEach(function (el) {
      if (!el.dataset.mermaidSource) el.dataset.mermaidSource = el.textContent;
    });
    mermaid.run({ nodes: Array.prototype.slice.call(nodes) }).catch(function (error) {
      console.error('[mermaid] falha ao renderizar diagrama:', error);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderAll);
  } else {
    renderAll();
  }

  window.addEventListener('mj:theme-change', function () {
    var rendered = document.querySelectorAll('.mermaid[data-processed]');
    rendered.forEach(function (el) {
      el.removeAttribute('data-processed');
      if (el.dataset.mermaidSource) {
        el.textContent = el.dataset.mermaidSource;
      }
    });
    mermaid.initialize({
      startOnLoad: false,
      theme: isDark() ? 'dark' : 'default',
      securityLevel: 'strict',
      flowchart: { useMaxWidth: true, htmlLabels: true },
    });
    renderAll();
  });
})();
