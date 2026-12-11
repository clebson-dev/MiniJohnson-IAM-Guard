const ICONS = {
  shield:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg>',
  search:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
  sun:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
  moon:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>',
  menu:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  close:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  external:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>',
  play:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 4 13 8-13 8V4Z"/></svg>',
  clock:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  arrowLeft:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>',
  arrowRight:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>',
  book:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></svg>',
  check:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>',
};

function icon(name) {
  return ICONS[name] || '';
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function pageHref(slug) {
  return slug === 'introducao' ? '/docs/' : `/docs/${slug}/`;
}

function renderSidebar(sections, currentSlug) {
  return sections
    .map(
      (section) => `
        <div class="doc-nav-section">
          <p class="doc-nav-title">${escapeHtml(section.title)}</p>
          <ul class="doc-nav-list">
            ${section.items
              .map((item) => {
                const active = item.slug === currentSlug;
                return `<li><a class="doc-nav-link${active ? ' active' : ''}" href="${pageHref(
                  item.slug,
                )}"${active ? ' aria-current="page"' : ''}>${escapeHtml(item.title)}</a></li>`;
              })
              .join('')}
          </ul>
        </div>`,
    )
    .join('');
}

function renderToc(toc) {
  if (!toc.length) return '';
  return `
    <ul class="doc-toc-list">
      ${toc
        .map(
          (heading) =>
            `<li class="doc-toc-item doc-toc-level-${heading.level}"><a href="#${escapeHtml(
              heading.id,
            )}">${escapeHtml(heading.text)}</a></li>`,
        )
        .join('')}
    </ul>
    <a class="doc-toc-top" href="#topo">Voltar ao topo</a>
  `;
}

function renderPager(prev, next) {
  if (!prev && !next) return '';
  return `
    <nav class="doc-pager" aria-label="Navegação entre páginas">
      ${
        prev
          ? `<a class="doc-pager-link doc-pager-prev" href="${pageHref(prev.slug)}">
              <span class="doc-pager-label">${icon('arrowLeft')} Anterior</span>
              <span class="doc-pager-title">${escapeHtml(prev.title)}</span>
            </a>`
          : '<span></span>'
      }
      ${
        next
          ? `<a class="doc-pager-link doc-pager-next" href="${pageHref(next.slug)}">
              <span class="doc-pager-label">Próximo ${icon('arrowRight')}</span>
              <span class="doc-pager-title">${escapeHtml(next.title)}</span>
            </a>`
          : '<span></span>'
      }
    </nav>
  `;
}

export function renderLayout({ site, sections, page, content, toc, prev, next, readingTime, updatedAt }) {
  const canonical = `${site.url}${pageHref(page.slug)}`;
  const title = `${page.title} — ${site.name} ${site.title}`;
  const description = page.description || site.description;
  const sidebar = renderSidebar(sections, page.slug);
  const tocHtml = renderToc(toc);

  return `<!DOCTYPE html>
<html lang="pt-BR" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="theme-color" content="#D71600" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:site_name" content="${escapeHtml(site.name)}" />
  <meta property="og:url" content="${canonical}" />
  <link rel="canonical" href="${canonical}" />
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="/src/css/fonts.css" />
  <link rel="stylesheet" href="/docs/assets/highlight.css" />
  <link rel="stylesheet" href="/docs/assets/docs.css" />
  <script src="/docs/assets/theme.js"></script>
</head>
<body id="topo" data-page="${escapeHtml(page.slug)}">
  <a class="skip-link" href="#conteudo">Ir para o conteúdo</a>

  <header class="doc-header">
    <div class="doc-header-inner">
      <a class="doc-brand" href="/docs/">
        <span class="doc-brand-mark" aria-hidden="true">&amp;</span>
        <span class="doc-brand-text">
          <strong>MiniJohnson</strong>
          <span>IAM Guard · Docs</span>
        </span>
      </a>
      <span class="doc-version">MVP v${escapeHtml(site.version)}</span>

      <div class="doc-header-actions">
        <button type="button" class="doc-search-trigger" id="search-open" aria-label="Buscar na documentação">
          ${icon('search')}
          <span class="doc-search-trigger-label">Buscar</span>
          <kbd>/</kbd>
        </button>
        <button type="button" class="doc-icon-button" id="theme-toggle" aria-label="Alternar tema claro e escuro" title="Alternar tema">
          <span class="theme-icon theme-icon-sun">${icon('sun')}</span>
          <span class="theme-icon theme-icon-moon">${icon('moon')}</span>
        </button>
        <a class="doc-app-link doc-app-link-secondary" href="${site.simulatorUrl}" title="Abrir o simulador visual">
          <span class="doc-app-link-label">Simulador</span>
          ${icon('play')}
        </a>
        <a class="doc-app-link" href="${site.appUrl}" title="Abrir a aplicação">
          <span class="doc-app-link-label">Abrir aplicação</span>
          ${icon('external')}
        </a>
        <button type="button" class="doc-icon-button doc-menu-button" id="menu-toggle" aria-label="Abrir menu de navegação" aria-expanded="false" aria-controls="doc-sidebar">
          ${icon('menu')}
        </button>
      </div>
    </div>
  </header>

  <div class="doc-shell">
    <div class="doc-sidebar-backdrop" id="sidebar-backdrop" hidden></div>
    <aside class="doc-sidebar" id="doc-sidebar" aria-label="Navegação da documentação">
      <div class="doc-sidebar-inner">
        <div class="doc-sidebar-note">
          <span class="doc-sidebar-note-icon">${icon('book')}</span>
          <p><strong>Documentação oficial</strong><br />MVP v${escapeHtml(site.version)} · ${site.year}</p>
        </div>
        <nav class="doc-nav">${sidebar}</nav>
        <div class="doc-sidebar-footer">
          <a href="/docs/limitacoes-changelog/">Limitações e fase 2</a>
          <a href="/docs/faq/">Perguntas frequentes</a>
        </div>
      </div>
    </aside>

    <main class="doc-main" id="conteudo">
      <nav class="doc-breadcrumbs" aria-label="Trilha de navegação">
        <a href="/docs/">Docs</a>
        <span aria-hidden="true">/</span>
        <span>${escapeHtml(page.section)}</span>
        <span aria-hidden="true">/</span>
        <span aria-current="page">${escapeHtml(page.title)}</span>
      </nav>

      <article class="doc-article">
        <header class="doc-page-head">
          <h1>${escapeHtml(page.title)}</h1>
          <p class="doc-page-description">${escapeHtml(page.description || '')}</p>
          <div class="doc-page-meta">
            ${icon('clock')}
            <span>${readingTime} min de leitura</span>
            <span class="doc-meta-dot" aria-hidden="true"></span>
            <span>Atualizado em ${escapeHtml(updatedAt)}</span>
          </div>
        </header>

        <div class="doc-prose">${content}</div>

        ${renderPager(prev, next)}

        <div class="doc-feedback">
          <p><strong>Precisa de ajuda?</strong> Consulte o <a href="/docs/faq/">FAQ</a> ou volte ao <a href="${site.appUrl}">painel da aplicação</a>.</p>
        </div>
      </article>
    </main>

    ${
      tocHtml
        ? `<aside class="doc-toc" aria-label="Nesta página">
            <div class="doc-toc-inner">
              <p class="doc-toc-title">Nesta página</p>
              ${tocHtml}
            </div>
          </aside>`
        : ''
    }
  </div>

  <footer class="doc-footer">
    <div class="doc-footer-inner">
      <div>
        <strong>${escapeHtml(site.name)}</strong>
        <span>Documentação pública do MVP v${escapeHtml(site.version)}</span>
      </div>
      <div class="doc-footer-meta">
        <span>Dados sintéticos · Integrações dry-run</span>
        <span>© ${site.year}</span>
      </div>
      <nav aria-label="Links do rodapé">
        <a href="${site.appUrl}">Aplicação</a>
        <a href="/docs/faq/">FAQ</a>
        <a href="/docs/limitacoes-changelog/">Limitações</a>
      </nav>
    </div>
  </footer>

  <div class="doc-search-modal" id="search-modal" hidden>
    <div class="doc-search-backdrop" data-close-search></div>
    <div class="doc-search-dialog" role="dialog" aria-modal="true" aria-labelledby="search-title">
      <div class="doc-search-head">
        <h2 id="search-title" class="sr-only">Buscar na documentação</h2>
        ${icon('search')}
        <input
          id="search-input"
          type="search"
          placeholder="Buscar conceitos, guias, endpoints..."
          autocomplete="off"
          spellcheck="false"
          aria-controls="search-results"
          aria-autocomplete="list"
        />
        <button type="button" class="doc-icon-button" id="search-close" aria-label="Fechar busca">
          ${icon('close')}
        </button>
      </div>
      <div class="doc-search-results" id="search-results" role="listbox" aria-label="Resultados da busca"></div>
      <div class="doc-search-foot">
        <span><kbd>↑</kbd><kbd>↓</kbd> navegar</span>
        <span><kbd>Enter</kbd> abrir</span>
        <span><kbd>Esc</kbd> fechar</span>
      </div>
    </div>
  </div>

  <script src="/docs/assets/mermaid.min.js" defer></script>
  <script src="/docs/assets/docs.js" defer></script>
  <script>
    window.addEventListener('load', () => {
      if (typeof mermaid !== 'undefined') {
        document.querySelectorAll('.mermaid').forEach((el) => {
          if (!el.dataset.rendered) {
            mermaid.init(undefined, el);
            el.dataset.rendered = '1';
          }
        });
      }
    });
  </script>
</body>
</html>`;
}
