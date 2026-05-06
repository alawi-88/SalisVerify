# Check Service Logs

View recent logs from all Salis Platform services.

## Steps

1. Show all service logs summary:
```bash
echo "=== SALIS PLATFORM LOGS ===" && echo ""
```

2. Show API Gateway logs:
```bash
echo "--- API Gateway (port 3000) ---" && tail -30 /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/api-gateway.log 2>/dev/null || echo "No API Gateway logs found"
```

3. Show Customer Dashboard logs:
```bash
echo "" && echo "--- Customer Dashboard (port 3001) ---" && tail -30 /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/dashboard.log 2>/dev/null || echo "No Customer Dashboard logs found"
```

4. Show Workflow Service logs:
```bash
echo "" && echo "--- Workflow Service (port 3002) ---" && tail -30 /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/workflow-service.log 2>/dev/null || echo "No Workflow Service logs found"
```

5. Show Orchestrator Engine logs:
```bash
echo "" && echo "--- Orchestrator Engine (port 3003) ---" && tail -30 /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/orchestrator.log 2>/dev/null || echo "No Orchestrator logs found"
```

6. Show Admin Dashboard logs:
```bash
echo "" && echo "--- Admin Dashboard (port 3010) ---" && tail -30 /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/admin-dashboard.log 2>/dev/null || echo "No Admin Dashboard logs found"
```

7. Show Provider Gateway logs:
```bash
echo "" && echo "--- Provider Gateway (port 3011) ---" && tail -30 /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/provider-gateway.log 2>/dev/null || echo "No Provider Gateway logs found"
```

## Filtered Log Commands

If the user asks for specific logs, use these filters:

### Errors Only
```bash
echo "=== ERRORS ACROSS ALL SERVICES ===" && grep -i "error\|exception\|fail" /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/*.log 2>/dev/null | tail -50 || echo "No errors found"
```

### Rule Evaluation Logs (Orchestrator)
```bash
echo "=== RULE EVALUATION LOGS ===" && grep -i "condition evaluation\|getValueByPath\|rule.*match" /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/orchestrator.log 2>/dev/null | tail -30 || echo "No rule evaluation logs found"
```

### Workflow Execution Logs
```bash
echo "=== WORKFLOW EXECUTION LOGS ===" && grep -i "workflow\|step\|execute" /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/orchestrator.log 2>/dev/null | tail -30 || echo "No workflow execution logs found"
```

### Provider API Logs
```bash
echo "=== PROVIDER API LOGS ===" && grep -i "provider\|api\|request\|response" /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/logs/provider-gateway.log 2>/dev/null | tail -30 || echo "No provider API logs found"
```

### Docker Infrastructure Logs
```bash
echo "=== DOCKER CONTAINER LOGS ===" && docker logs salis-postgres --tail 20 2>/dev/null || echo "PostgreSQL container not running"
```

## Service Port Reference

| Service | Port | Log File |
|---------|------|----------|
| API Gateway | 3000 | logs/api-gateway.log |
| Customer Dashboard | 3001 | logs/dashboard.log |
| Workflow Service | 3002 | logs/workflow-service.log |
| Orchestrator Engine | 3003 | logs/orchestrator.log |
| Admin Dashboard | 3010 | logs/admin-dashboard.log |
| Provider Gateway | 3011 | logs/provider-gateway.log |

Summarize any errors or warnings found.
