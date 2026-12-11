(() => {
  const THEME_KEY = 'mj-docs-theme';
  const root = document.documentElement;

  if (typeof mermaid !== 'undefined') {
    mermaid.initialize({
      startOnLoad: true,
      theme: root.dataset.theme === 'dark' ? 'dark' : 'default',
      securityLevel: 'loose',
    });

    // Renderiza diagramas Mermaid após o DOM estar pronto
    function renderMermaid() {
      document.querySelectorAll('.mermaid').forEach((el) => {
        if (!el.dataset.rendered) {
          mermaid.init(undefined, el);
          el.dataset.rendered = '1';
        }
      });
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', renderMermaid);
    } else {
      renderMermaid();
    }
  }

  function themeLabel() {
    const button = document.getElementById('theme-toggle');
    if (!button) return;
    button.setAttribute(
      'aria-label',
      root.dataset.theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro',
    );
    button.setAttribute(
      'title',
      root.dataset.theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro',
    );
  }

  function applyTheme(theme, persist = true) {
    root.dataset.theme = theme;
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, theme);
      } catch {
        /* armazenamento indisponível */
      }
    }
    themeLabel();
  }

  themeLabel();
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    applyTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
  });

  const menuToggle = document.getElementById('menu-toggle');
  const sidebar = document.getElementById('doc-sidebar');
  const sidebarBackdrop = document.getElementById('sidebar-backdrop');

  function setSidebar(open) {
    document.body.classList.toggle('doc-sidebar-open', open);
    menuToggle?.setAttribute('aria-expanded', String(open));
    if (sidebarBackdrop) sidebarBackdrop.hidden = !open;
  }

  menuToggle?.addEventListener('click', () => {
    setSidebar(!document.body.classList.contains('doc-sidebar-open'));
  });
  sidebarBackdrop?.addEventListener('click', () => setSidebar(false));
  sidebar?.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => setSidebar(false));
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 900) setSidebar(false);
  });

  document.querySelectorAll('.copy-code').forEach((button) => {
    button.addEventListener('click', async () => {
      const block = button.closest('.code-block');
      const code = block?.querySelector('code')?.innerText ?? '';
      let copied = false;
      try {
        await navigator.clipboard.writeText(code);
        copied = true;
      } catch {
        const helper = document.createElement('textarea');
        helper.value = code;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        try {
          copied = document.execCommand('copy');
        } catch {
          copied = false;
        }
        helper.remove();
      }
      if (!copied) return;
      button.textContent = 'Copiado!';
      button.classList.add('copied');
      window.setTimeout(() => {
        button.textContent = 'Copiar';
        button.classList.remove('copied');
      }, 1600);
    });
  });

  const tocLinks = [...document.querySelectorAll('.doc-toc-list a')];
  const tocHeadings = tocLinks
    .map((link) => {
      const id = decodeURIComponent(link.getAttribute('href') || '').replace(/^#/, '');
      return id ? document.getElementById(id) : null;
    })
    .filter(Boolean);

  function setActiveToc(id) {
    tocLinks.forEach((link) => {
      link.classList.toggle('active', link.getAttribute('href') === `#${id}`);
    });
  }

  if (tocHeadings.length) {
    let ticking = false;
    const update = () => {
      ticking = false;
      const offset = window.innerHeight * 0.22;
      let current = tocHeadings[0].id;
      for (const heading of tocHeadings) {
        if (heading.getBoundingClientRect().top <= offset) current = heading.id;
      }
      setActiveToc(current);
    };
    window.addEventListener(
      'scroll',
      () => {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(update);
      },
      { passive: true },
    );
    update();
  }

  const searchModal = document.getElementById('search-modal');
  const searchOpen = document.getElementById('search-open');
  const searchClose = document.getElementById('search-close');
  const searchInput = document.getElementById('search-input');
  const searchResults = document.getElementById('search-results');
  let searchIndex = null;
  let searchLoading = false;
  let searchFailed = false;
  let currentResults = [];
  let activeIndex = -1;

  function normalize(value) {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function pageHref(slug) {
    return slug === 'introducao' ? '/docs/' : `/docs/${slug}/`;
  }

  function highlightText(text, query) {
    const escaped = escapeHtml(text);
    const tokens = String(query)
      .trim()
      .split(/\s+/)
      .filter((token) => token.length > 1)
      .map(escapeRegExp);
    if (!tokens.length) return escaped;
    try {
      return escaped.replace(new RegExp(`(${tokens.join('|')})`, 'gi'), '<mark>$1</mark>');
    } catch {
      return escaped;
    }
  }

  function snippetFor(text, query) {
    const normalizedText = normalize(text);
    const normalizedQuery = normalize(query);
    const position = normalizedText.indexOf(normalizedQuery);
    const start = position > 60 ? position - 60 : 0;
    const end = Math.min(text.length, start + 200);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < text.length ? '…' : '';
    return `${prefix}${highlightText(text.slice(start, end), query)}${suffix}`;
  }

  function scoreEntry(entry, query) {
    const tokens = normalize(query).split(/\s+/).filter(Boolean);
    if (!tokens.length) return 0;
    const title = normalize(entry.page);
    const section = normalize(entry.section);
    const text = normalize(entry.text);
    let score = 0;

    for (const token of tokens) {
      let matched = false;
      if (title.includes(token)) {
        score += 9;
        matched = true;
      }
      if (section.includes(token)) {
        score += 5;
        matched = true;
      }
      if (text.includes(token)) {
        score += 1;
        matched = true;
      }
      if (!matched) return 0;
    }

    const fullQuery = normalize(query);
    if (title.includes(fullQuery)) score += 12;
    if (section.includes(fullQuery)) score += 7;
    return score;
  }

  function defaultResults() {
    return [...document.querySelectorAll('.doc-nav-link')]
      .slice(0, 6)
      .map((link) => ({
        href: link.getAttribute('href'),
        page: link.textContent.trim(),
        section: 'Atalho',
        snippet: 'Abrir página da documentação.',
      }));
  }

  function renderResults(query) {
    if (!searchResults) return;
    activeIndex = -1;

    if (!query.trim()) {
      currentResults = defaultResults();
      if (!currentResults.length) {
        searchResults.innerHTML = '<div class="doc-search-empty">Digite para buscar na documentação.</div>';
        return;
      }
      searchResults.innerHTML = `
        <div class="doc-search-result-section" style="padding:8px 12px 4px">Atalhos</div>
        ${currentResults
          .map(
            (result, index) => `
              <a class="doc-search-result" href="${escapeHtml(result.href)}" data-index="${index}" role="option" aria-selected="false">
                <div class="doc-search-result-title">${escapeHtml(result.page)}</div>
                <div class="doc-search-result-snippet">${escapeHtml(result.snippet)}</div>
              </a>`,
          )
          .join('')}
      `;
      bindResultEvents();
      return;
    }

    if (searchFailed) {
      searchResults.innerHTML =
        '<div class="doc-search-empty">Não foi possível carregar o índice de busca. Recarregue a página e tente novamente.</div>';
      return;
    }

    if (!searchIndex) {
      searchResults.innerHTML = '<div class="doc-search-empty">Carregando índice de busca…</div>';
      return;
    }

    const ranked = searchIndex
      .map((entry) => ({ entry, score: scoreEntry(entry, query) }))
      .filter((result) => result.score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, 10);

    if (!ranked.length) {
      currentResults = [];
      searchResults.innerHTML = `<div class="doc-search-empty">Nenhum resultado para <strong>${escapeHtml(
        query,
      )}</strong>.</div>`;
      return;
    }

    currentResults = ranked.map(({ entry }) => ({
      href: `${pageHref(entry.slug)}${entry.anchor ? `#${entry.anchor}` : ''}`,
      page: entry.page,
      section: entry.section,
      snippet: snippetFor(entry.text, query),
    }));

    searchResults.innerHTML = currentResults
      .map(
        (result, index) => `
          <a class="doc-search-result${index === 0 ? ' active' : ''}" href="${escapeHtml(
            result.href,
          )}" data-index="${index}" role="option" aria-selected="${index === 0}">
            <div class="doc-search-result-title">${escapeHtml(result.page)}</div>
            <div class="doc-search-result-section">${escapeHtml(result.section)}</div>
            <div class="doc-search-result-snippet">${result.snippet}</div>
          </a>`,
      )
      .join('');

    if (currentResults.length) {
      activeIndex = 0;
    }
    bindResultEvents();
  }

  function bindResultEvents() {
    searchResults?.querySelectorAll('.doc-search-result').forEach((element) => {
      element.addEventListener('mouseenter', () => {
        setActive(Number(element.dataset.index));
      });
      element.addEventListener('click', () => {
        closeSearch();
      });
    });
  }

  function setActive(index) {
    if (!currentResults.length) return;
    activeIndex = Math.max(0, Math.min(index, currentResults.length - 1));
    searchResults?.querySelectorAll('.doc-search-result').forEach((element, elementIndex) => {
      const active = elementIndex === activeIndex;
      element.classList.toggle('active', active);
      element.setAttribute('aria-selected', String(active));
      if (active) {
        element.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function activateCurrent() {
    const result = currentResults[activeIndex];
    if (!result) return;
    closeSearch();
    window.location.href = result.href;
  }

  async function loadIndex() {
    if (searchIndex || searchLoading) return;
    searchLoading = true;
    try {
      const response = await fetch('/docs/search-index.json', {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      searchIndex = await response.json();
    } catch {
      searchFailed = true;
    } finally {
      searchLoading = false;
    }
  }

  async function openSearch() {
    if (!searchModal) return;
    searchModal.hidden = false;
    document.body.classList.add('doc-search-open');
    searchOpen?.setAttribute('aria-expanded', 'true');
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus();
    }
    renderResults('');
    await loadIndex();
    renderResults(searchInput?.value || '');
  }

  function closeSearch() {
    if (!searchModal) return;
    searchModal.hidden = true;
    document.body.classList.remove('doc-search-open');
    searchOpen?.setAttribute('aria-expanded', 'false');
    searchOpen?.focus();
  }

  searchOpen?.addEventListener('click', () => {
    void openSearch();
  });
  searchClose?.addEventListener('click', closeSearch);
  searchModal?.querySelectorAll('[data-close-search]').forEach((element) => {
    element.addEventListener('click', closeSearch);
  });

  searchInput?.addEventListener('input', () => {
    renderResults(searchInput.value);
  });

  searchInput?.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive(activeIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(activeIndex - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      activateCurrent();
    }
  });

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const typing =
      target instanceof HTMLElement &&
      (target.matches('input, textarea, select') || target.isContentEditable);

    if (event.key === 'Escape') {
      if (searchModal && !searchModal.hidden) {
        event.preventDefault();
        closeSearch();
        return;
      }
      if (document.body.classList.contains('doc-sidebar-open')) {
        setSidebar(false);
      }
      return;
    }

    if (searchModal && !searchModal.hidden && event.key === 'Tab') {
      const focusable = [...searchModal.querySelectorAll('input, button, [href]')].filter(
        (element) => !element.hasAttribute('disabled') && element.offsetParent !== null,
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    if ((event.key === '/' && !typing) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) {
      event.preventDefault();
      void openSearch();
    }
  });
})();
