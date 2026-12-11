(function () {
  if (typeof mermaid === 'undefined') return;
  mermaid.initialize({
    startOnLoad: true,
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'default',
    securityLevel: 'loose',
  });
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.mermaid').forEach(function (el) {
      if (!el.dataset.rendered) {
        mermaid.init(undefined, el);
        el.dataset.rendered = '1';
      }
    });
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      document.querySelectorAll('.mermaid').forEach(function (el) {
        if (!el.dataset.rendered) {
          mermaid.init(undefined, el);
          el.dataset.rendered = '1';
        }
      });
    });
  } else {
    document.querySelectorAll('.mermaid').forEach(function (el) {
      if (!el.dataset.rendered) {
        mermaid.init(undefined, el);
        el.dataset.rendered = '1';
      }
    });
  }
})();
