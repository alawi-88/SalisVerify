# Salis Platform - Test Scripts

## Quick Test (No Infrastructure Required)

Run the mock verification test to see the decision logic in action:

```bash
node scripts/test-mock.js
```

This tests 4 scenarios:
- **John Doe** → APPROVED (high credit score 720, clean AML)
- **Jane Smith** → DENIED (low credit score 480)
- **Bob Testdeny** → REVIEW (AML watchlist match)
- **Acme International Trading** → REVIEW (suspicious business name)

## Full Integration Test

### 1. Start Infrastructure

```bash
docker compose up -d
```

This starts:
- PostgreSQL (port 5432)
- Redis (port 6379)
- HashiCorp Vault (port 8200)
- Elasticsearch (port 9200)
- MinIO (port 9000)
- MailHog (port 8025)

### 2. Initialize Database

```bash
# Connect to PostgreSQL and run seed script
docker exec -i salis-postgres psql -U salis -d salis_db < scripts/seed-test-data.sql
```

### 3. Install Dependencies

```bash
pnpm install
```

### 4. Start Services

```bash
pnpm dev
```

This starts:
- API Gateway (port 3000)
- Workflow Service (port 3002)
- Orchestrator Engine (port 3003)
- Decision Engine (port 3004)
- Customer Dashboard (port 3010)

### 5. Run API Tests

```bash
./scripts/test-verification.sh
```

## Test Scenarios

### Approved Case
```bash
curl -X POST http://localhost:3000/api/v1/verify \
  -H "Authorization: Bearer sk_test_xxx" \
  -H "Content-Type: application/json" \
  -d '{
    "subject": {
      "type": "individual",
      "firstName": "John",
      "lastName": "Doe",
      "ssn": "123-45-6789"
    }
  }'
```

### Denied Case
```bash
curl -X POST http://localhost:3000/api/v1/verify \
  -H "Authorization: Bearer sk_test_xxx" \
  -H "Content-Type: application/json" \
  -d '{
    "subject": {
      "type": "individual",
      "firstName": "Jane",
      "lastName": "Smith",
      "ssn": "987-65-4321"
    }
  }'
```

### Review Case (AML Match)
```bash
curl -X POST http://localhost:3000/api/v1/verify \
  -H "Authorization: Bearer sk_test_xxx" \
  -H "Content-Type: application/json" \
  -d '{
    "subject": {
      "type": "individual",
      "firstName": "Bob",
      "lastName": "Testdeny",
      "ssn": "555-12-3456"
    }
  }'
```

## Mock Data Behavior

The provider executor returns deterministic responses based on input:

| First Name | Credit Score | Decision |
|------------|--------------|----------|
| John | 720 | Approved |
| Jane | 480 | Denied |
| Bob | 620 | Depends on AML |
| Alice | 680 | Approved |
| Others | 550-750 | Varies |

| Last Name / Business Name | AML Match | Decision |
|---------------------------|-----------|----------|
| Testdeny | Yes | Review |
| Contains "International Trading" | Yes | Review |
| Others | No | Based on credit |
