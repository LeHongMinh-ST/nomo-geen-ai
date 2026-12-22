// PM2 production process file for host deployment.
// Run from the repo root after `cp .env.prod.example .env.prod` and builds:
//   pm2 startOrReload ecosystem.config.cjs --update-env
//   pm2 logs nomogreen-backend
//   pm2 logs nomogreen-frontend
//
// Override the env file with PM2_ENV_FILE=/path/to/env when needed.

const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const envFile = process.env.PM2_ENV_FILE || path.join(root, '.env.prod');

function readEnvFile(file) {
  if (!fs.existsSync(file)) {
    throw new Error(
      `Missing ${file}. Copy .env.prod.example to .env.prod and fill production secrets first.`,
    );
  }
  const values = {};
  for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

const env = readEnvFile(envFile);

module.exports = {
  apps: [
    {
      name: 'nomogreen-backend',
      cwd: path.join(root, 'packages/server'),
      script: 'dist/main.js',
      interpreter: 'node',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: env.BACKEND_MAX_MEMORY || '1500M',
      kill_timeout: 10000,
      time: true,
      env: {
        ...env,
        NODE_ENV: 'production',
        PORT: String(env.PORT || '8005'),
      },
    },
    {
      name: 'nomogreen-frontend',
      cwd: path.join(root, 'packages/pwa'),
      script: 'scripts/preview.mjs',
      interpreter: 'node',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '256M',
      kill_timeout: 5000,
      time: true,
      env: {
        NODE_ENV: 'production',
        HOST: '0.0.0.0',
        PORT: String(env.FRONTEND_PORT || '3005'),
      },
    },
  ],
};
