// =============================================================================
// PM2 Ecosystem — Salis Platform unified container
// =============================================================================
// Launches all 8 application services as separate Node processes, managed by
// PM2 inside a single container. Logs are sent to stdout for `docker logs`.
// =============================================================================

module.exports = {
  apps: [
    {
      name: 'api-gateway',
      cwd: './apps/api-gateway',
      script: 'dist/main.js',
      env: { PORT: '3000' },
      max_restarts: 10,
      restart_delay: 2000,
    },
    {
      name: 'identity-service',
      cwd: './services/identity-service',
      script: 'dist/main.js',
      env: { PORT: '3005' },
      max_restarts: 10,
      restart_delay: 2000,
    },
    {
      name: 'workflow-service',
      cwd: './services/workflow-service',
      script: 'dist/main.js',
      env: { PORT: '3002' },
      max_restarts: 10,
      restart_delay: 2000,
    },
    {
      name: 'orchestrator-engine',
      cwd: './services/orchestrator-engine',
      script: 'dist/main.js',
      env: { PORT: '3003' },
      max_restarts: 10,
      restart_delay: 2000,
    },
    {
      name: 'decision-engine',
      cwd: './services/decision-engine',
      script: 'dist/main.js',
      env: { PORT: '3004' },
      max_restarts: 10,
      restart_delay: 2000,
    },
    {
      name: 'form-flow-service',
      cwd: './services/form-flow-service',
      script: 'dist/main.js',
      env: { PORT: '3006' },
      max_restarts: 10,
      restart_delay: 2000,
    },
    {
      name: 'provider-gateway',
      cwd: './services/provider-gateway',
      script: 'dist/main.js',
      env: { PORT: '3011' },
      max_restarts: 10,
      restart_delay: 2000,
    },
    {
      name: 'mock-providers',
      cwd: './apps/mock-providers',
      script: 'dist/index.js',
      env: { PORT: '3020' },
      max_restarts: 10,
      restart_delay: 2000,
    },
  ],
};
