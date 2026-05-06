#!/bin/bash
#
# Salis Platform - Demo Data Seeder
#
# This script creates a demo tenant with sample data for development.
# Only run this in development environments, NOT in production.
#
# Usage:
#   ./scripts/seed-demo.sh
#
# Prerequisites:
#   - Database initialized (./scripts/init-db.sh)
#   - PostgreSQL running
#

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# Load environment
if [ -f "$ROOT_DIR/.env" ]; then
  export $(grep -v '^#' "$ROOT_DIR/.env" | xargs)
fi

if [ -z "$DATABASE_URL" ]; then
  echo -e "${RED}❌ ERROR: DATABASE_URL not set. Check .env file.${NC}"
  exit 1
fi

echo ""
echo -e "${YELLOW}🌱 Salis Platform - Demo Data Seeder${NC}"
echo "======================================"
echo ""

# Check if running in production
if [ "$NODE_ENV" = "production" ]; then
  echo -e "${RED}❌ ERROR: Cannot seed demo data in production!${NC}"
  echo "This script is for development only."
  exit 1
fi

echo -e "${YELLOW}Seeding demo tenant and sample data...${NC}"

# Docker container name for PostgreSQL
POSTGRES_CONTAINER="salis-postgres"

# Build the SQL to run
SQL_SCRIPT=$(cat <<'EOSQL'
-- Create demo tenant
INSERT INTO public.tenants (id, slug, name, status, plan) VALUES
    ('00000000-0000-0000-0000-000000000001', 'demo', 'Demo Company', 'active', 'professional')
ON CONFLICT (slug) DO NOTHING;

-- Create platform admin user (admin@salis.com / Admin@2024!)
INSERT INTO public.admin_users (id, email, password_hash, name, role, is_active) VALUES
    ('00000000-0000-0000-0000-000000000099', 'admin@salis.com',
     '$argon2id$v=19$m=65536,t=3,p=4$zDiosXtkTR1N4vc9k0T49A$SY+ygGG0TWZKLex+sNPxlPEOlNFmY09CnUeJcJ1On4w',
     'Platform Admin', 'super_admin', true)
ON CONFLICT (email) DO NOTHING;

-- Create schema for demo tenant
SELECT create_tenant_schema('00000000-0000-0000-0000-000000000001'::UUID, 'demo');

-- Insert test user for demo tenant
-- Password: demo123 (you should change this)
INSERT INTO tenant_00000000_0000_0000_0000_000000000001.users (id, email, password_hash, name, role) VALUES
    ('00000000-0000-0000-0000-000000000002', 'admin@demo.com',
     '\$argon2id\$v=19\$m=65536,t=3,p=4\$XbHA06jvMPo5qC3A/2K+1w\$48C1SjDpx1mJTJkTz5rgBunTS16ITIaQfMrE2GCMYPc', 'Demo Admin', 'tenant_owner')
ON CONFLICT (email) DO NOTHING;

-- Insert default workflow for demo tenant
INSERT INTO tenant_00000000_0000_0000_0000_000000000001.workflows (id, name, description, status, is_default, definition) VALUES
    ('00000000-0000-0000-0000-000000000003', 'Standard KYC Flow',
     'Default verification workflow with credit check and AML screening',
     'active', true,
     '{
        "steps": [
            {
                "id": "step_credit",
                "name": "Credit Report",
                "providerCode": "equifax",
                "checkType": "credit_report",
                "required": true,
                "timeout": 60
            },
            {
                "id": "step_aml",
                "name": "AML Screening",
                "providerCode": "ofac",
                "checkType": "aml_screening",
                "required": true,
                "timeout": 30
            }
        ],
        "settings": {
            "executeParallel": false,
            "stopOnFirstFailure": false,
            "timeoutSeconds": 300
        }
     }'::JSONB)
ON CONFLICT DO NOTHING;

-- Insert default decision rules for demo tenant
INSERT INTO tenant_00000000_0000_0000_0000_000000000001.decision_rules (id, name, description, workflow_id, priority, is_active, conditions, action) VALUES
    -- Rule 1: AML Match = Deny (highest priority)
    ('00000000-0000-0000-0000-000000000010', 'AML Watchlist Match',
     'Deny if AML watchlist match found',
     '00000000-0000-0000-0000-000000000003', 100, true,
     '{
        "logic": "AND",
        "conditions": [
            {"field": "checks.step_aml.data.watchlistMatch", "operator": "equals", "value": true}
        ]
     }'::JSONB,
     '{
        "decision": "denied",
        "reason": "AML watchlist match detected",
        "riskScoreModifier": 50,
        "createCase": true,
        "casePriority": "critical",
        "stopProcessing": true
     }'::JSONB),

    -- Rule 2: Low Credit Score = Review
    ('00000000-0000-0000-0000-000000000011', 'Low Credit Score Review',
     'Send to review if credit score below 600',
     '00000000-0000-0000-0000-000000000003', 50, true,
     '{
        "logic": "AND",
        "conditions": [
            {"field": "checks.step_credit.data.creditScore", "operator": "less_than", "value": 600}
        ]
     }'::JSONB,
     '{
        "decision": "review",
        "reason": "Credit score below minimum threshold",
        "riskScoreModifier": 30,
        "createCase": true,
        "casePriority": "normal",
        "stopProcessing": true
     }'::JSONB),

    -- Rule 3: Good Credit Score = Approve (lowest priority, default)
    ('00000000-0000-0000-0000-000000000012', 'Credit Score Approval',
     'Approve if credit score meets threshold',
     '00000000-0000-0000-0000-000000000003', 10, true,
     '{
        "logic": "AND",
        "conditions": [
            {"field": "checks.step_credit.data.creditScore", "operator": "greater_than_or_equals", "value": 650},
            {"field": "checks.step_aml.data.watchlistMatch", "operator": "equals", "value": false}
        ]
     }'::JSONB,
     '{
        "decision": "approved",
        "reason": "All verification checks passed",
        "stopProcessing": true
     }'::JSONB)
ON CONFLICT DO NOTHING;

-- Insert demo form flow for demo tenant
INSERT INTO tenant_00000000_0000_0000_0000_000000000001.form_flows (id, name, description, slug, config, settings, status) VALUES
    ('00000000-0000-0000-0000-000000000030', 'KYB Application Form',
     'Saudi business verification form with CR lookup and automated decision',
     'kyb-apply',
     '{
        "sections": [
            {
                "id": "business_info",
                "name": "Business Information",
                "description": "Enter your Saudi Commercial Registration details",
                "order": 1,
                "sectionType": "visible",
                "trigger": {"type": "initial"},
                "fields": [
                    {"id": "crNumber", "name": "crNumber", "type": "text", "label": "CR Number", "required": true, "visible": true, "source": {"type": "user_input"}, "placeholder": "e.g. 7013995753"},
                    {"id": "businessName", "name": "businessName", "type": "text", "label": "Business Name", "required": true, "visible": true, "source": {"type": "user_input"}}
                ],
                "onComplete": {
                    "type": "run_pipeline",
                    "pipelineId": "cr_verify"
                }
            }
        ],
        "pipelines": [
            {
                "id": "cr_verify",
                "name": "CR Verification",
                "triggerAfterSections": ["business_info"],
                "enrichments": [
                    {
                        "id": "wathiq_lookup",
                        "name": "Wathiq Lookup",
                        "provider": "mock_wathiq",
                        "checkType": "fullinfo",
                        "inputMapping": {"id": "input.crNumber"},
                        "outputKey": "wathiq",
                        "parallel": false,
                        "optional": false,
                        "timeout": 30
                    }
                ]
            }
        ],
        "decisionRules": [
            {
                "id": "rule_cr_active",
                "name": "CR Active Check",
                "priority": 10,
                "conditions": {
                    "logic": "AND",
                    "conditions": [
                        {"field": "wathiq.data.status.id", "operator": "equals", "value": 1}
                    ]
                },
                "action": {
                    "type": "approve",
                    "message": "CR is active and verified",
                    "reason": "CR is active and verified"
                }
            }
        ]
     }'::JSONB,
     '{"defaultDecision": "review"}'::JSONB,
     'published')
ON CONFLICT DO NOTHING;

-- Register form flow slug in global registry
INSERT INTO public.form_flow_slugs (slug, tenant_id, form_flow_id) VALUES
    ('kyb-apply', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000030')
ON CONFLICT DO NOTHING;

-- Insert mock_wathiq provider config for demo tenant (non-BYOK, using mock provider)
INSERT INTO tenant_00000000_0000_0000_0000_000000000001.provider_configs (id, provider_code, name, environment, is_byok, config, status) VALUES
    ('00000000-0000-0000-0000-000000000040', 'mock_wathiq', 'Mock Wathiq (Testing)', 'sandbox', false,
     '{"api_key": "test-key-mock-wathiq"}'::JSONB, 'active')
ON CONFLICT DO NOTHING;

-- Insert test API key for demo tenant
-- Key: sk_test_demo123456789 (SHA256 hash)
INSERT INTO tenant_00000000_0000_0000_0000_000000000001.api_keys (id, name, key_hash, key_prefix, environment) VALUES
    ('00000000-0000-0000-0000-000000000020', 'Test API Key',
     'fbb5fe284b1dc20e3a2c2809f7c9ef3cdfc6c81b9adfa2518178dd7c81c72e57',
     'sk_test_demo', 'sandbox')
ON CONFLICT DO NOTHING;
EOSQL
)

# Run the SQL using docker exec or local psql
if ! command -v psql &> /dev/null; then
  echo "  (Using Docker container for database operations)"
  if ! echo "$SQL_SCRIPT" | docker exec -i "$POSTGRES_CONTAINER" psql -U salis -d salis_dev; then
    echo -e "${RED}❌ Failed to seed demo data!${NC}"
    exit 1
  fi
else
  if ! echo "$SQL_SCRIPT" | psql "$DATABASE_URL"; then
    echo -e "${RED}❌ Failed to seed demo data!${NC}"
    exit 1
  fi
fi

echo ""
echo -e "${GREEN}✅ Demo data seeded successfully!${NC}"
echo ""
echo "Demo Tenant Details:"
echo "  Tenant ID:    00000000-0000-0000-0000-000000000001"
echo "  Tenant Slug:  demo"
echo "  Admin Email:  admin@demo.com"
echo "  API Key:      sk_test_demo123456789 (sandbox)"
echo ""
echo "You can now start the services with: pnpm dev"
