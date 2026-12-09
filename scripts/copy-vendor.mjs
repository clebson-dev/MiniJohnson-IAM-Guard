import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modules = path.join(root, 'node_modules');
const vendorDir = path.join(root, 'public', 'vendor');
const fontsDir = path.join(root, 'public', 'fonts');

await mkdir(vendorDir, { recursive: true });
await mkdir(fontsDir, { recursive: true });

await copyFile(
  path.join(modules, 'chart.js', 'dist', 'chart.umd.js'),
  path.join(vendorDir, 'chart.umd.js'),
);
await copyFile(
  path.join(modules, 'lucide', 'dist', 'umd', 'lucide.min.js'),
  path.join(vendorDir, 'lucide.min.js'),
);

const weights = [400, 500, 600, 700];
const fontFaces = [];

for (const weight of weights) {
  const filename = `inter-latin-${weight}-normal.woff2`;
  await copyFile(
    path.join(modules, '@fontsource', 'inter', 'files', filename),
    path.join(fontsDir, filename),
  );
  fontFaces.push(`
@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: ${weight};
  font-display: swap;
  src: url('/fonts/${filename}') format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA,
    U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+2074, U+20AC, U+2122, U+2191,
    U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}`.trim());
}

await writeFile(
  path.join(root, 'public', 'src', 'css', 'fonts.css'),
  `/* Gerado por scripts/copy-vendor.mjs — Inter local, sem CDN. */\n\n${fontFaces.join('\n\n')}\n`,
  'utf8',
);

console.log('[copy-vendor] chart.js, lucide e Inter copiados para public/.');
