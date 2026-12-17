#!/usr/bin/env node
/**
 * Frontend Architecture & Directory Structure Validator for packages/pwa.
 *
 * SvelteKit 3 conventions (project best practices):
 *  1. src contains only SvelteKit standard entries: routes/, lib/ and standard root files.
 *  2. All non-route application code lives under src/lib and imports through `#lib`
 *     (the SvelteKit 3 package.json subpath import, replacing `$lib`).
 *  3. Features live under src/lib/features/<name> and expose a public gateway `index.ts`.
 *  4. Unit tests live inside a `__test__` directory.
 *  5. Cross-feature imports go through `#lib/features/<name>`, never deep paths.
 *  6. Native form controls and pickers stay inside the UI kit (src/lib/components).
 *  7. Route +page.svelte files only compose a feature screen from `#lib/features/<name>`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const PWA_ROOT = join(ROOT, 'packages/pwa');
const PWA_SRC = join(PWA_ROOT, 'src');
const PWA_LIB = join(PWA_SRC, 'lib');
const ALLOWED_ROOT_DIRS = new Set(['routes', 'lib']);
const ALLOWED_ROOT_FILES = new Set([
  'app.css',
  'app.html',
  'app.d.ts',
  'ambient.d.ts',
  'env.ts',
  'error.html',
  'hooks.client.ts',
  'hooks.server.ts',
  'hooks.ts',
  'service-worker.ts',
]);
const ALLOWED_PACKAGE_IMPORTS = new Set(['#lib', '#lib/*']);
const TEST_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const SOURCE_FILE = /\.(?:ts|js|mjs|svelte)$/;
const FEATURE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const errors = [];

if (!existsSync(PWA_SRC)) {
  console.error(
    `check-frontend-structure: source root '${PWA_SRC}' does not exist`,
  );
  process.exit(1);
}

function fail(code, filePath, message) {
  errors.push(`[${code}] ${relative(ROOT, filePath)}: ${message}`);
}

function walkFiles(dir, visit) {
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) walkFiles(fullPath, visit);
    else visit(fullPath, entry);
  }
}

const packageJsonPath = join(PWA_ROOT, 'package.json');
if (existsSync(packageJsonPath)) {
  const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  for (const key of Object.keys(packageJson.imports ?? {})) {
    if (!ALLOWED_PACKAGE_IMPORTS.has(key)) {
      fail(
        'NON-STANDARD ALIAS',
        packageJsonPath,
        `Unexpected import alias '${key}'. Use only #lib and #lib/* (SvelteKit package subpath imports).`,
      );
    }
  }
}

for (const entry of readdirSync(PWA_SRC)) {
  const fullPath = join(PWA_SRC, entry);
  if (statSync(fullPath).isDirectory()) {
    if (!ALLOWED_ROOT_DIRS.has(entry)) {
      fail(
        'INVALID ROOT DIRECTORY',
        fullPath,
        `Allowed directories: ${[...ALLOWED_ROOT_DIRS].join(', ')}. Put non-route code under src/lib.`,
      );
    }
  } else if (!ALLOWED_ROOT_FILES.has(entry)) {
    fail(
      'UNEXPECTED FILE',
      fullPath,
      `Allowed root files: ${[...ALLOWED_ROOT_FILES].join(', ')}.`,
    );
  }
}

const featuresDir = join(PWA_LIB, 'features');
if (existsSync(featuresDir)) {
  for (const entry of readdirSync(featuresDir)) {
    const featurePath = join(featuresDir, entry);
    if (!statSync(featurePath).isDirectory()) {
      if (entry !== 'README.md') {
        fail(
          'UNEXPECTED FEATURE FILE',
          featurePath,
          'Only feature directories and README.md belong here.',
        );
      }
      continue;
    }
    if (!FEATURE_NAME.test(entry)) {
      fail(
        'FEATURE NAME',
        featurePath,
        'Use lowercase kebab-case for feature directories.',
      );
    }
    if (!existsSync(join(featurePath, 'index.ts'))) {
      fail(
        'MISSING GATEWAY',
        featurePath,
        "Feature must expose a public 'index.ts' gateway.",
      );
    }
  }
}

walkFiles(PWA_SRC, (fullPath, name) => {
  const normalized = fullPath.replace(/\\/g, '/');
  const relativePath = relative(PWA_SRC, fullPath).replace(/\\/g, '/');
  const inTests = normalized.includes('/__test__/');

  if (TEST_FILE.test(name) && !inTests) {
    fail(
      'TEST PLACEMENT',
      fullPath,
      "Unit tests must live inside a '__test__' directory next to the code they cover.",
    );
  }
  if (!SOURCE_FILE.test(name) || inTests) return;

  const content = readFileSync(fullPath, 'utf8');

  if (!relativePath.startsWith('lib/components/')) {
    const controls = [...content.matchAll(/<(input|textarea|select)\b/g)].map(
      (match) => match[1],
    );
    if (controls.length > 0) {
      fail(
        'NATIVE CONTROL',
        fullPath,
        `Uses <${[...new Set(controls)].sort().join('>, <')}>. Use the UI kit in src/lib/components.`,
      );
    }
    const pickers = [
      ...content.matchAll(
        /\btype=["'](date|time|datetime-local|month|week)["']/g,
      ),
    ].map((match) => match[1]);
    if (pickers.length > 0) {
      fail(
        'NATIVE PICKER',
        fullPath,
        `Uses type="${[...new Set(pickers)].sort().join('", type="')}". Use a kit picker component.`,
      );
    }
  }

  if (/from ['"]#(?:features|kernel)(?:\/|['"])/.test(content)) {
    fail(
      'NON-STANDARD ALIAS',
      fullPath,
      "Use '#lib/features/...' or '#lib/kernel/...' instead of '#features'/'#kernel'.",
    );
  }
  if (/from ['"]\$lib(?:\/|['"])/.test(content)) {
    fail(
      'REMOVED SVELTEKIT ALIAS',
      fullPath,
      "SvelteKit 3 uses the '#lib' subpath import instead of '$lib'.",
    );
  }
  if (/from ['"]\$app\/(?:stores|environment)['"]/.test(content)) {
    fail(
      'DEPRECATED SVELTEKIT MODULE',
      fullPath,
      'Use $app/state and $app/env; $app/stores and $app/environment were removed or renamed in SvelteKit 3.',
    );
  }

  for (const match of content.matchAll(
    /['"]#lib\/features\/([a-z0-9-]+)([^'"]*)['"]/g,
  )) {
    const [, feature, rest] = match;
    if (rest !== '' && rest !== '/index' && rest !== '/index.ts') {
      fail(
        'CROSS-FEATURE IMPORT',
        fullPath,
        `Imports '#lib/features/${feature}${rest}'; import only from '#lib/features/${feature}'.`,
      );
    }
  }
});

const routesDir = join(PWA_SRC, 'routes');
if (existsSync(routesDir)) {
  walkFiles(routesDir, (fullPath, name) => {
    if (name !== '+page.svelte') return;
    const content = readFileSync(fullPath, 'utf8');
    if (
      !/from ['"]#lib\/features\/[a-z0-9-]+(?:\/index(?:\.ts)?)?['"]/.test(
        content,
      )
    ) {
      fail(
        'ROUTE COMPOSITION',
        fullPath,
        "Route pages must compose a screen imported from '#lib/features/<name>'.",
      );
    }
  });
}

if (errors.length > 0) {
  console.error(`check-frontend-structure: ${errors.length} violation(s)`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(
  'check-frontend-structure: frontend architecture conforms to SvelteKit rules.',
);
