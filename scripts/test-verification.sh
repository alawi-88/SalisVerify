#!/bin/bash

# Salis Platform - Verification API Test Script
# This script tests the complete verification flow

API_URL="${API_URL:-http://localhost:3000/api/v1}"
TENANT_ID="${TENANT_ID:-test-tenant-123}"

echo "========================================"
echo "  Salis Platform - API Test Suite"
echo "========================================"
echo ""
echo "API URL: $API_URL"
echo "Tenant ID: $TENANT_ID"
echo ""

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Test 1: Health Check
echo "----------------------------------------"
echo "Test 1: Health Check"
echo "----------------------------------------"
HEALTH=$(curl -s "$API_URL/../health" 2>/dev/null || echo "FAILED")
if [[ "$HEALTH" == *"ok"* ]]; then
    echo -e "${GREEN}✓ API Gateway is healthy${NC}"
else
    echo -e "${RED}✗ API Gateway health check failed${NC}"
    echo "Make sure services are running: pnpm dev"
fi
echo ""

# Test 2: List Workflows
echo "----------------------------------------"
echo "Test 2: List Workflows"
echo "----------------------------------------"
WORKFLOWS=$(curl -s -X GET "$API_URL/workflows" \
    -H "x-tenant-id: $TENANT_ID" \
    -H "Content-Type: application/json" 2>/dev/null)

echo "Response: $WORKFLOWS"
if [[ "$WORKFLOWS" == *"["* ]]; then
    echo -e "${GREEN}✓ Workflows endpoint working${NC}"
else
    echo -e "${YELLOW}! Workflows endpoint may need attention${NC}"
fi
echo ""

# Test 3: List Decision Rules
echo "----------------------------------------"
echo "Test 3: List Decision Rules"
echo "----------------------------------------"
RULES=$(curl -s -X GET "$API_URL/rules" \
    -H "x-tenant-id: $TENANT_ID" \
    -H "Content-Type: application/json" 2>/dev/null)

echo "Response: $RULES"
if [[ "$RULES" == *"["* ]]; then
    echo -e "${GREEN}✓ Rules endpoint working${NC}"
else
    echo -e "${YELLOW}! Rules endpoint may need attention${NC}"
fi
echo ""

# Test 4: Create API Key
echo "----------------------------------------"
echo "Test 4: Create API Key"
echo "----------------------------------------"
API_KEY_RESPONSE=$(curl -s -X POST "$API_URL/api-keys" \
    -H "x-tenant-id: $TENANT_ID" \
    -H "Content-Type: application/json" \
    -d '{
        "name": "Test Key",
        "environment": "sandbox"
    }' 2>/dev/null)

echo "Response: $API_KEY_RESPONSE"

# Extract the key from response
API_KEY=$(echo "$API_KEY_RESPONSE" | grep -o '"key":"[^"]*"' | cut -d'"' -f4)
if [[ -n "$API_KEY" ]]; then
    echo -e "${GREEN}✓ API Key created: ${API_KEY:0:20}...${NC}"
else
    echo -e "${YELLOW}! Could not extract API key${NC}"
    # Use a test key for subsequent tests
    API_KEY="sk_test_mock_key_for_testing"
fi
echo ""

# Test 5: Run Verification (Approved Case)
echo "----------------------------------------"
echo "Test 5: Verification - Approved Case"
echo "----------------------------------------"
echo "Subject: John Doe, high credit score"

VERIFY_APPROVED=$(curl -s -X POST "$API_URL/verify" \
    -H "Authorization: Bearer $API_KEY" \
    -H "Content-Type: application/json" \
    -d '{
        "externalId": "LOAN-APP-001",
        "subject": {
            "type": "individual",
            "firstName": "John",
            "lastName": "Doe",
            "dateOfBirth": "1985-03-15",
            "ssn": "123-45-6789",
            "email": "john.doe@example.com",
            "phone": "+1-555-123-4567",
            "address": {
                "street": "123 Main Street",
                "city": "Austin",
                "state": "TX",
                "zip": "78701",
                "country": "US"
            }
        },
        "metadata": {
            "loanAmount": 50000,
            "loanPurpose": "home_improvement"
        }
    }' 2>/dev/null)

echo "Response:"
echo "$VERIFY_APPROVED" | python3 -m json.tool 2>/dev/null || echo "$VERIFY_APPROVED"
echo ""

# Test 6: Run Verification (Denied Case - Low Credit)
echo "----------------------------------------"
echo "Test 6: Verification - Denied Case"
echo "----------------------------------------"
echo "Subject: Jane Smith, low credit score"

VERIFY_DENIED=$(curl -s -X POST "$API_URL/verify" \
    -H "Authorization: Bearer $API_KEY" \
    -H "Content-Type: application/json" \
    -d '{
        "externalId": "LOAN-APP-002",
        "subject": {
            "type": "individual",
            "firstName": "Jane",
            "lastName": "Smith",
            "dateOfBirth": "1990-07-22",
            "ssn": "987-65-4321",
            "email": "jane.smith@example.com"
        }
    }' 2>/dev/null)

echo "Response:"
echo "$VERIFY_DENIED" | python3 -m json.tool 2>/dev/null || echo "$VERIFY_DENIED"
echo ""

# Test 7: Run Verification (Review Case - AML Hit)
echo "----------------------------------------"
echo "Test 7: Verification - Review Case"
echo "----------------------------------------"
echo "Subject: Business with potential AML match"

VERIFY_REVIEW=$(curl -s -X POST "$API_URL/verify" \
    -H "Authorization: Bearer $API_KEY" \
    -H "Content-Type: application/json" \
    -d '{
        "externalId": "KYB-APP-001",
        "subject": {
            "type": "business",
            "businessName": "Acme International Trading LLC",
            "ein": "12-3456789",
            "email": "contact@acme-trading.com",
            "address": {
                "street": "456 Commerce Blvd",
                "city": "Miami",
                "state": "FL",
                "zip": "33101"
            }
        }
    }' 2>/dev/null)

echo "Response:"
echo "$VERIFY_REVIEW" | python3 -m json.tool 2>/dev/null || echo "$VERIFY_REVIEW"
echo ""

# Test 8: Get Verification Result
echo "----------------------------------------"
echo "Test 8: Get Verification Status"
echo "----------------------------------------"

# Extract verification ID from first response
VERIFICATION_ID=$(echo "$VERIFY_APPROVED" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
if [[ -n "$VERIFICATION_ID" ]]; then
    echo "Fetching verification: $VERIFICATION_ID"

    VERIFY_STATUS=$(curl -s -X GET "$API_URL/verify/$VERIFICATION_ID" \
        -H "Authorization: Bearer $API_KEY" \
        -H "Content-Type: application/json" 2>/dev/null)

    echo "Response:"
    echo "$VERIFY_STATUS" | python3 -m json.tool 2>/dev/null || echo "$VERIFY_STATUS"
else
    echo -e "${YELLOW}! No verification ID to fetch${NC}"
fi
echo ""

echo "========================================"
echo "  Test Suite Complete"
echo "========================================"
echo ""
echo "To run this test:"
echo "1. Start infrastructure: docker compose up -d"
echo "2. Install deps: pnpm install"
echo "3. Start services: pnpm dev"
echo "4. Run tests: ./scripts/test-verification.sh"
