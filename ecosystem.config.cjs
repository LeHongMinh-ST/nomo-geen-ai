// PM2 production process file for the host-run PWA frontend.
//
// The Docker stack (compose.prod.yml) runs PostgreSQL, VieNeu-TTS and the
// NestJS API; this PM2 app serves packages/pwa/build on 127.0.0.1:3005 for
// Cloudflare Tunnel.
//
//   make prod-pwa-up                 # build PWA and start/reload this app
//   pm2 logs nomogreen-frontend
//   pm2 save && pm2 startup          # optional boot persistence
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
        HOST: env.FRONTEND_HOST || '127.0.0.1',
        PORT: String(env.FRONTEND_PORT || '3005'),
      },
    },
  ],
};
