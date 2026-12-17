#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const PWA = join(ROOT, 'packages/pwa');
const BUILD = join(PWA, 'build');
const MANIFEST = join(PWA, '.svelte-kit/output/client/.vite/manifest.json');
const GENERATED_NODES = join(
  PWA,
  '.svelte-kit/generated/build/client-optimized/nodes',
);
const LIMIT = 150 * 1024;
const errors = [];

function fail(message) {
  errors.push(message);
}

if (!existsSync(MANIFEST) || !existsSync(BUILD)) {
  console.error(
    'check-pwa-bundle-budget: thiếu build hoặc manifest; hãy chạy `pnpm --dir packages/pwa build`.',
  );
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const gzipSizes = new Map();

function gzipSize(file) {
  if (!gzipSizes.has(file)) {
    const fullPath = join(BUILD, file);
    if (!existsSync(fullPath)) {
      fail(`không tìm thấy chunk ${file} trong build`);
      return 0;
    }
    gzipSizes.set(file, gzipSync(readFileSync(fullPath)).length);
  }
  return gzipSizes.get(file);
}

function collectStatic(key, files = new Set()) {
  const entry = manifest[key];
  if (!entry) return files;
  files.add(entry.file);
  for (const dependency of entry.imports ?? [])
    collectStatic(dependency, files);
  return files;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

const appKey = Object.keys(manifest).find((key) => key.endsWith('/app.js'));
if (!appKey) {
  console.error(
    'check-pwa-bundle-budget: không tìm thấy app entry trong Vite manifest.',
  );
  process.exit(1);
}

const baseFiles = collectStatic(appKey);
const layoutKey = Object.keys(manifest).find((key) =>
  key.endsWith('/nodes/0.js'),
);
if (layoutKey) collectStatic(layoutKey, baseFiles);

const routes = [];
for (const fileName of readdirSync(GENERATED_NODES).filter((name) =>
  name.endsWith('.js'),
)) {
  if (fileName === '0.js' || fileName === '1.js') continue;
  const manifestKey = Object.keys(manifest).find((key) =>
    key.endsWith(`/nodes/${fileName}`),
  );
  if (!manifestKey) continue;
  if (!manifest[manifestKey].file?.startsWith('_app/')) continue;
  const source = readFileSync(join(GENERATED_NODES, fileName), 'utf8');
  const routeMatch = source.match(/src\/routes\/(.*?)\+page\.svelte/);
  const rawRoute = routeMatch ? `/${routeMatch[1]}` : fileName;
  const route = rawRoute.length > 1 ? rawRoute.replace(/\/$/, '') : rawRoute;
  const files = new Set(baseFiles);
  collectStatic(manifestKey, files);
  const size = [...files].reduce((total, file) => total + gzipSize(file), 0);
  if (size > LIMIT) {
    fail(`route ${route} vượt ngân sách: ${formatKb(size)} gzip > 150 KB`);
  }
  routes.push({ route, size, files });
}

const designSystem = routes.find((item) => item.route === '/design-system');
if (!designSystem)
  fail('không tìm thấy route /design-system trong manifest build');

const chartsEntry = Object.values(manifest).find((entry) =>
  entry.src?.endsWith('component-gallery-charts.svelte'),
);
if (!chartsEntry) {
  fail('không tìm thấy dynamic entry component-gallery-charts.svelte');
} else {
  if (!chartsEntry.isDynamicEntry)
    fail('component-gallery-charts phải là dynamic entry (lazy import)');
  if (designSystem?.files.has(chartsEntry.file)) {
    fail('chunk chart đang bị gộp vào bundle đầu của /design-system');
  }
}

const gallerySource = readFileSync(
  join(
    PWA,
    'src/lib/features/design-system/components/component-gallery.svelte',
  ),
  'utf8',
);
if (
  !/import\(\s*['"]\.\/component-gallery-charts\.svelte['"]\s*\)/.test(
    gallerySource,
  )
) {
  fail(
    'component-gallery.svelte phải nạp component-gallery-charts.svelte bằng import() động',
  );
}
if (/from\s+['"]\.\/component-gallery-charts\.svelte['"]/.test(gallerySource)) {
  fail(
    'component-gallery.svelte không được static import component-gallery-charts.svelte',
  );
}

if (errors.length > 0) {
  console.error(`check-pwa-bundle-budget: ${errors.length} lỗi`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const largest = routes.reduce((current, item) =>
  item.size > current.size ? item : current,
);
console.log(
  `check-pwa-bundle-budget: PASS — ${routes.length} route ≤150 KB gzip (lớn nhất ${largest.route} ${formatKb(largest.size)}); ` +
    `chunk chart lazy ${formatKb(gzipSize(chartsEntry.file))} gzip không nằm trong bundle đầu /design-system (${formatKb(designSystem.size)} gzip).`,
);
