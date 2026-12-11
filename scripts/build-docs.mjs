import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import hljs from 'highlight.js';
import { site, sections, flatPages } from '../docs-site/config.mjs';
import { renderLayout } from '../docs-site/templates/layout.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const CONTENT_DIR = path.join(ROOT, 'docs-site', 'content');
const ASSETS_DIR = path.join(ROOT, 'docs-site', 'assets');
const OUT_DIR = path.join(ROOT, 'public', 'docs');

marked.setOptions({ gfm: true, breaks: false });

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function decodeEntities(value) {
  const named = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };
  return String(value).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code) => {
    if (code[0] === '#') {
      const hex = code[1].toLowerCase() === 'x';
      const number = Number.parseInt(hex ? code.slice(2) : code.slice(1), hex ? 16 : 10);
      return Number.isFinite(number) ? String.fromCodePoint(number) : match;
    }
    return named[code.toLowerCase()] ?? match;
  });
}

function stripTags(html) {
  return decodeEntities(String(html).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function slugify(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function formatDate(date) {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function readingTime(text) {
  const words = String(text).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

function pageHref(slug) {
  return slug === 'introducao' ? '/docs/' : `/docs/${slug}/`;
}

function buildSlugMap() {
  const map = new Map();
  for (const page of flatPages) {
    map.set(page.file.replaceAll('\\', '/'), page.slug);
  }
  return map;
}

function resolveHref(href, currentFile, slugMap) {
  if (/^(https?:|mailto:|tel:|#|\/)/i.test(href)) return href;
  const [pathPart, hash = ''] = href.split('#');
  if (!pathPart.endsWith('.md')) return href;

  const currentDir = path.posix.dirname(currentFile.replaceAll('\\', '/'));
  const resolved = path.posix.normalize(path.posix.join(currentDir, pathPart));
  const rootResolved = path.posix.normalize(pathPart);
  const slug = slugMap.get(resolved) || slugMap.get(rootResolved);
  if (!slug) return href;

  return `${pageHref(slug)}${hash ? `#${hash}` : ''}`;
}

function renderMarkdown(markdown, currentFile, slugMap) {
  let html = marked.parse(markdown);

  let extractedTitle = '';
  html = html.replace(/^\s*<h1[^>]*>([\s\S]*?)<\/h1>\s*/, (_match, inner) => {
    extractedTitle = stripTags(inner);
    return '';
  });

  html = html.replace(/<pre><code(?: class="([^"]*)")?>([\s\S]*?)<\/code><\/pre>/g, (_match, className, body) => {
    const languageMatch = /language-([\w-]+)/.exec(className || '');
    const language = languageMatch ? languageMatch[1] : '';
    const code = decodeEntities(body);

    if (language === 'mermaid') {
      return `<div class="mermaid">${code}</div>`;
    }

    let highlighted;
    if (language && hljs.getLanguage(language)) {
      highlighted = hljs.highlight(code, { language }).value;
    } else {
      highlighted = escapeHtml(code);
    }
    const label = language || 'texto';
    return `<div class="code-block">
      <div class="code-block-head">
        <span class="code-lang">${escapeHtml(label)}</span>
        <button type="button" class="copy-code" aria-label="Copiar código">Copiar</button>
      </div>
      <pre><code class="hljs${language ? ` language-${escapeHtml(language)}` : ''}">${highlighted}</code></pre>
    </div>`;
  });

  const toc = [];
  const usedIds = new Map();
  html = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (_match, level, inner) => {
    const text = stripTags(inner);
    const base = slugify(text) || 'secao';
    const count = usedIds.get(base) || 0;
    usedIds.set(base, count + 1);
    const id = count ? `${base}-${count}` : base;
    toc.push({ level: Number(level), text, id });
    return `<h${level} id="${id}" class="anchor-heading"><a class="anchor-link" href="#${id}" aria-label="Link direto para ${escapeHtml(
      text,
    )}">#</a>${inner}</h${level}>`;
  });

  html = html.replace(/<table>/g, '<div class="table-wrap"><table>');
  html = html.replace(/<\/table>/g, '</table></div>');

  html = html.replace(/<a href="([^"]+)"([^>]*)>([\s\S]*?)<\/a>/g, (match, href, attrs, label) => {
    if (href.startsWith('#')) return match;
    const resolved = resolveHref(href, currentFile, slugMap);
    const isExternal = /^https?:\/\//i.test(resolved);
    const extra = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${escapeHtml(resolved)}"${attrs}${extra}>${label}</a>`;
  });

  html = html.replace(/<img ([^>]*?)>/g, (_match, attrs) => {
    let next = attrs;
    if (!/\bloading=/.test(next)) next += ' loading="lazy"';
    if (!/\bdecoding=/.test(next)) next += ' decoding="async"';
    return `<img ${next}>`;
  });

  return {
    html,
    toc,
    title: extractedTitle,
    text: stripTags(html),
  };
}

function buildSearchIndex(pages) {
  const entries = [];
  for (const page of pages) {
    const cleanHtml = page.html.replace(/<pre[\s\S]*?<\/pre>/g, ' ');
    const headingRegex = /<h([23])\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g;
    const headings = [...cleanHtml.matchAll(headingRegex)];

    if (!headings.length) {
      const text = stripTags(cleanHtml).slice(0, 1200);
      if (text) {
        entries.push({
          slug: page.slug,
          page: page.title,
          section: page.title,
          anchor: '',
          text,
        });
      }
      continue;
    }

    const intro = stripTags(cleanHtml.slice(0, headings[0].index)).slice(0, 1200);
    if (intro) {
      entries.push({
        slug: page.slug,
        page: page.title,
        section: page.title,
        anchor: '',
        text: intro,
      });
    }

    headings.forEach((heading, index) => {
      const start = heading.index + heading[0].length;
      const end = index + 1 < headings.length ? headings[index + 1].index : cleanHtml.length;
      const text = stripTags(cleanHtml.slice(start, end)).slice(0, 1200);
      entries.push({
        slug: page.slug,
        page: page.title,
        section: stripTags(heading[3].replace(/<a class="anchor-link"[\s\S]*?<\/a>/, '')),
        anchor: heading[2],
        text,
      });
    });
  }
  return entries;
}

function copyAssets() {
  const assetOut = path.join(OUT_DIR, 'assets');
  fs.mkdirSync(assetOut, { recursive: true });
  for (const file of ['docs.css', 'docs.js', 'theme.js', 'mermaid.min.js', 'mermaid-init.js']) {
    fs.copyFileSync(path.join(ASSETS_DIR, file), path.join(assetOut, file));
  }

  const highlightTheme = path.join(ROOT, 'node_modules', 'highlight.js', 'styles', 'github-dark.css');
  if (fs.existsSync(highlightTheme)) {
    fs.copyFileSync(highlightTheme, path.join(assetOut, 'highlight.css'));
  } else {
    fs.writeFileSync(path.join(assetOut, 'highlight.css'), '/* syntax highlighting unavailable */\n');
  }
}

function main() {
  if (!fs.existsSync(CONTENT_DIR)) {
    throw new Error(`Diretório de conteúdo não encontrado: ${CONTENT_DIR}`);
  }

  const slugMap = buildSlugMap();
  const pages = flatPages.map((item, index) => {
    const filePath = path.join(CONTENT_DIR, item.file);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Arquivo de documentação não encontrado: ${filePath}`);
    }
    const markdown = fs.readFileSync(filePath, 'utf8');
    const rendered = renderMarkdown(markdown, item.file, slugMap);
    const updatedAt = fs.statSync(filePath).mtime;
    return {
      ...item,
      title: item.title || rendered.title,
      html: rendered.html,
      toc: rendered.toc,
      text: rendered.text,
      updatedAt,
      readingTime: readingTime(rendered.text),
      index,
    };
  });

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  copyAssets();

  for (const page of pages) {
    const previous = page.index > 0 ? pages[page.index - 1] : null;
    const next = page.index < pages.length - 1 ? pages[page.index + 1] : null;
    const html = renderLayout({
      site,
      sections,
      page,
      content: page.html,
      toc: page.toc,
      prev: previous,
      next,
      readingTime: page.readingTime,
      updatedAt: formatDate(page.updatedAt),
    });

    const targetDir = page.slug === 'introducao' ? OUT_DIR : path.join(OUT_DIR, page.slug);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, 'index.html'), html, 'utf8');
  }

  const searchIndex = buildSearchIndex(pages);
  fs.writeFileSync(
    path.join(OUT_DIR, 'search-index.json'),
    JSON.stringify(searchIndex),
    'utf8',
  );

  console.log(
    `Docs: ${pages.length} páginas e ${searchIndex.length} seções indexadas em ${path.relative(
      ROOT,
      OUT_DIR,
    )}.`,
  );
}

main();
