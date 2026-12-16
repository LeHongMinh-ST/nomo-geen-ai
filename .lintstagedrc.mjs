/**
 * lint-staged — chạy khi `git commit` qua .husky/pre-commit.
 *
 * Biome sở hữu code/JSON/CSS/HTML/Svelte; Prettier sở hữu Markdown và YAML.
 * Chạy Biome trong từng package để nó đọc đúng biome.jsonc của package đó
 * (quote/indent/NestJS rules). `--error-on-warnings` biến cảnh báo thành lỗi:
 * hook là cổng chặn thật, không phải gợi ý.
 */
const quote = (files) => files.map((file) => JSON.stringify(file)).join(' ');

const stripPrefix = (prefix, files) =>
  files
    .map((file) => JSON.stringify(file.replace(new RegExp(`^${prefix}/`), '')))
    .join(' ');

export default {
  'packages/pwa/**/*.{js,jsx,mjs,cjs,ts,tsx,json,jsonc,css,html,svelte}': (
    files,
  ) =>
    `pnpm --dir packages/pwa exec biome check --write --error-on-warnings ${stripPrefix('packages/pwa', files)}`,
  'packages/server/**/*.{js,mjs,cjs,ts,json,jsonc,html}': (files) =>
    `pnpm --dir packages/server exec biome check --write --error-on-warnings ${stripPrefix('packages/server', files)}`,
  '*.{js,mjs,cjs,ts,json,jsonc}': (files) =>
    `biome check --write --error-on-warnings ${quote(files)}`,
  'tools/**/*.{js,mjs,cjs,ts}': (files) =>
    `biome check --write --error-on-warnings ${quote(files)}`,
  '**/*.{md,mdx,yml,yaml}': (files) =>
    `prettier --write --ignore-unknown ${quote(files)}`,
};
