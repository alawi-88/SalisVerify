# Restart All Services

Stop all running Salis Platform services and restart them with full infrastructure (Docker DB + all services).

## Steps

1. Stop any existing services:
```bash
pkill -f "nest start --watch" 2>/dev/null
pkill -f "next dev" 2>/dev/null
lsof -ti:3000 | xargs kill -9 2>/dev/null
lsof -ti:3001 | xargs kill -9 2>/dev/null
lsof -ti:3002 | xargs kill -9 2>/dev/null
lsof -ti:3003 | xargs kill -9 2>/dev/null
lsof -ti:3010 | xargs kill -9 2>/dev/null
lsof -ti:3011 | xargs kill -9 2>/dev/null
sleep 2
```

2. Start Docker infrastructure (PostgreSQL, Redis, Vault, Elasticsearch, MinIO, MailHog):
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform && docker-compose up -d
```

3. Wait for PostgreSQL to be ready:
```bash
echo "Waiting for PostgreSQL..." && sleep 5 && docker exec salis-postgres pg_isready -U salis -d salis_dev && echo "PostgreSQL ready"
```

4. Create logs directory:
```bash
mkdir -p /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs
```

5. Set environment variables and start all backend services:
```bash
export DATABASE_URL="postgresql://salis:salis_dev_password@localhost:5432/salis_dev"
export REDIS_URL="redis://localhost:6379"
export VAULT_ADDR="http://localhost:8200"
export VAULT_TOKEN="dev-token"
```

6. Start API Gateway (port 3000):
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/apps/api-gateway && npm run dev > /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/api-gateway.log 2>&1 &
```

7. Wait 3 seconds, then start Workflow Service (port 3002):
```bash
sleep 3 && cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/services/workflow-service && npm run dev > /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/workflow-service.log 2>&1 &
```

8. Wait 3 seconds, then start Orchestrator Engine (port 3003):
```bash
sleep 3 && cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/services/orchestrator-engine && npm run dev > /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/orchestrator.log 2>&1 &
```

9. Wait 3 seconds, then start Provider Gateway (port 3011):
```bash
sleep 3 && cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/services/provider-gateway && npm run dev > /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/provider-gateway.log 2>&1 &
```

10. Wait 3 seconds, then start Customer Dashboard (port 3001):
```bash
sleep 3 && cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/apps/customer-dashboard && npm run dev > /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/dashboard.log 2>&1 &
```

11. Wait 3 seconds, then start Admin Dashboard (port 3010):
```bash
sleep 3 && cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/apps/admin-dashboard && npm run dev > /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/admin-dashboard.log 2>&1 &
```

12. Wait 10 seconds for services to initialize, then verify:
```bash
sleep 10 && echo "=== Service Status ===" && for port in 3000 3001 3002 3003 3010 3011; do lsof -i :$port >/dev/null 2>&1 && echo "✓ Port $port running" || echo "✗ Port $port NOT running"; done
```

13. Report status to the user:

| Service | Port | URL |
|---------|------|-----|
| API Gateway | 3000 | http://localhost:3000 |
| Customer Dashboard | 3001 | http://localhost:3001 |
| Workflow Service | 3002 | http://localhost:3002 |
| Orchestrator Engine | 3003 | http://localhost:3003 |
| Admin Dashboard | 3010 | http://localhost:3010 |
| Provider Gateway | 3011 | http://localhost:3011 |

**Infrastructure:**
| Service | Port |
|---------|------|
| PostgreSQL | 5432 |
| Redis | 6379 |
| Vault | 8200 |
| Elasticsearch | 9200 |
| MinIO | 9000/9001 |
| MailHog | 8025 |

**Alternative:** You can also use the built-in dev script:
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform && ./scripts/dev.sh
```
