'use client';

import { useState, useRef } from 'react';

type CodeLanguage = 'curl' | 'javascript' | 'python';

export default function ApiDocsPage() {
  const [activeSection, setActiveSection] = useState('quickstart');

  const sections = [
    { id: 'quickstart', label: 'Quick Start' },
    { id: 'authentication', label: 'Authentication' },
    { id: 'endpoints', label: 'Endpoints' },
    { id: 'webhooks', label: 'Webhooks' },
    { id: 'errors', label: 'Error Handling' },
  ];

  return (
    <div className="flex flex-col md:flex-row h-full">
      {/* Left sidebar navigation */}
      <div className="md:w-56 flex-shrink-0 border-b md:border-b-0 md:border-r border-slate-700/50 overflow-y-auto p-4">
        <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
          Documentation
        </h3>
        <nav className="flex md:flex-col gap-1 overflow-x-auto">
          {sections.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              onClick={(e) => {
                e.preventDefault();
                setActiveSection(section.id);
                document.getElementById(section.id)?.scrollIntoView({ behavior: 'smooth' });
              }}
              className={`block whitespace-nowrap md:whitespace-normal px-3 py-2 rounded-lg text-sm transition-colors ${
                activeSection === section.id
                  ? 'bg-purple-500/10 text-purple-400 font-medium'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              {section.label}
            </a>
          ))}
        </nav>
      </div>

      {/* Main content */}
      <div className="flex-1 overflow-y-auto p-4 md:p-8 max-w-4xl">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-white mb-2">API Documentation</h1>
          <p className="text-slate-400">
            Integrate Salis verification into your application using our REST API.
          </p>
        </div>

        {/* Quick Start */}
        <section id="quickstart" className="mb-16">
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center gap-2">
            <RocketIcon className="w-5 h-5 text-purple-400" />
            Quick Start
          </h2>
          <p className="text-slate-400 mb-6">
            Get up and running in three steps.
          </p>

          <div className="space-y-6">
            <StepCard
              number={1}
              title="Get your API key"
              description='Navigate to API Keys in the sidebar and create a new key. Choose "sandbox" for testing or "production" for live use.'
            />
            <StepCard
              number={2}
              title="Make your first verification"
              description="Send a POST request to execute a verification workflow. Replace YOUR_API_KEY and YOUR_WORKFLOW_SLUG with your actual values."
            />
            <CodeBlock
              code={{
                curl: `curl -X POST https://api.salisverify.com/api/v1/workflows/YOUR_WORKFLOW_SLUG/verify \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "subject": {
      "type": "business",
      "businessName": "Acme Corp",
      "ein": "7001234567"
    }
  }'`,
                javascript: `const response = await fetch(
  'https://api.salisverify.com/api/v1/workflows/YOUR_WORKFLOW_SLUG/verify',
  {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer YOUR_API_KEY',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      subject: {
        type: 'business',
        businessName: 'Acme Corp',
        ein: '7001234567',
      },
    }),
  }
);

const result = await response.json();
console.log(result.data.verification.finalDecision);
// => "approved" | "denied" | "review"`,
                python: `import requests

response = requests.post(
    'https://api.salisverify.com/api/v1/workflows/YOUR_WORKFLOW_SLUG/verify',
    headers={
        'Authorization': 'Bearer YOUR_API_KEY',
        'Content-Type': 'application/json',
    },
    json={
        'subject': {
            'type': 'business',
            'businessName': 'Acme Corp',
            'ein': '7001234567',
        }
    }
)

result = response.json()
print(result['data']['verification']['finalDecision'])
# => "approved" | "denied" | "review"`,
              }}
            />
            <StepCard
              number={3}
              title="Check the result"
              description="The response includes the verification decision (approved, denied, or review), risk score, and detailed step results. You can also check the Verifications page in your dashboard."
            />
          </div>
        </section>

        {/* Authentication */}
        <section id="authentication" className="mb-16">
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center gap-2">
            <LockIcon className="w-5 h-5 text-purple-400" />
            Authentication
          </h2>
          <p className="text-slate-400 mb-6">
            All API requests require a Bearer token in the Authorization header.
          </p>

          <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5 mb-6">
            <h3 className="text-sm font-semibold text-slate-300 mb-3">Header Format</h3>
            <code className="block bg-slate-900/60 rounded-lg px-4 py-3 text-sm font-mono text-emerald-400">
              Authorization: Bearer YOUR_API_KEY_HERE
            </code>
          </div>

          <div className="space-y-4">
            <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-2">Key Types</h3>
              <table className="w-full text-sm mt-3">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-700/50">
                    <th className="pb-2 font-medium">Prefix</th>
                    <th className="pb-2 font-medium">Environment</th>
                    <th className="pb-2 font-medium">Purpose</th>
                  </tr>
                </thead>
                <tbody className="text-slate-300">
                  <tr className="border-b border-slate-800/50">
                    <td className="py-2 font-mono text-purple-400">sk_sandbox_</td>
                    <td className="py-2">Sandbox</td>
                    <td className="py-2 text-slate-400">Testing with mock providers</td>
                  </tr>
                  <tr>
                    <td className="py-2 font-mono text-purple-400">sk_live_</td>
                    <td className="py-2">Production</td>
                    <td className="py-2 text-slate-400">Live verification calls</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4">
              <div className="flex items-start gap-2">
                <WarningIcon className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
                <p className="text-sm text-amber-300">
                  Keep your API keys secret. Never expose them in client-side code, public repositories,
                  or browser requests. Use server-side calls only.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Endpoints */}
        <section id="endpoints" className="mb-16">
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center gap-2">
            <ApiIcon className="w-5 h-5 text-purple-400" />
            Endpoints Reference
          </h2>
          <p className="text-slate-400 mb-6">
            Base URL: <code className="text-purple-400 bg-slate-800 px-1.5 py-0.5 rounded">https://api.salisverify.com/api/v1</code>
          </p>

          {/* Endpoint 1: Execute Verification */}
          <EndpointDoc
            method="POST"
            path="/workflows/:slug/verify"
            description="Execute a verification workflow against a subject. This is the primary endpoint for running KYB/KYC checks."
            params={[
              { name: 'slug', location: 'path', type: 'string', description: 'The workflow endpoint slug (e.g., "kyb-standard")' },
              { name: 'subject', location: 'body', type: 'object', description: 'The subject to verify (business or individual)' },
              { name: 'subject.type', location: 'body', type: 'string', description: '"business" or "individual"' },
              { name: 'subject.businessName', location: 'body', type: 'string', description: 'Business name (for business type)' },
              { name: 'subject.ein', location: 'body', type: 'string', description: 'EIN / CR number (for business type)' },
              { name: 'metadata', location: 'body', type: 'object', description: 'Optional key-value metadata to attach to the verification' },
            ]}
            responseExample={`{
  "success": true,
  "data": {
    "verification": {
      "id": "a1b2c3d4-...",
      "status": "completed",
      "finalDecision": "approved",
      "riskScore": 15,
      "createdAt": "2025-01-15T10:30:00Z",
      "completedAt": "2025-01-15T10:30:02Z"
    },
    "decision": {
      "decision": "approved",
      "reasons": ["All checks passed"],
      "riskScore": 15,
      "riskLevel": "low"
    }
  }
}`}
            codeExamples={{
              curl: `curl -X POST https://api.salisverify.com/api/v1/workflows/kyb-standard/verify \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "subject": {
      "type": "business",
      "businessName": "Acme Corp",
      "ein": "7001234567"
    },
    "metadata": {
      "applicationId": "app_123"
    }
  }'`,
              javascript: `const result = await fetch(
  'https://api.salisverify.com/api/v1/workflows/kyb-standard/verify',
  {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer YOUR_API_KEY',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      subject: {
        type: 'business',
        businessName: 'Acme Corp',
        ein: '7001234567',
      },
      metadata: { applicationId: 'app_123' },
    }),
  }
).then(r => r.json());`,
              python: `result = requests.post(
    'https://api.salisverify.com/api/v1/workflows/kyb-standard/verify',
    headers={'Authorization': 'Bearer YOUR_API_KEY'},
    json={
        'subject': {
            'type': 'business',
            'businessName': 'Acme Corp',
            'ein': '7001234567',
        },
        'metadata': {'applicationId': 'app_123'},
    }
).json()`,
            }}
          />

          {/* Endpoint 2: List Verifications */}
          <EndpointDoc
            method="GET"
            path="/orchestrator/verifications"
            description="List all verifications with pagination and optional filtering."
            params={[
              { name: 'page', location: 'query', type: 'number', description: 'Page number (default: 1)' },
              { name: 'limit', location: 'query', type: 'number', description: 'Items per page (default: 20, max: 100)' },
              { name: 'status', location: 'query', type: 'string', description: 'Filter by status: pending, in_progress, completed, failed, review_required' },
              { name: 'workflowId', location: 'query', type: 'string', description: 'Filter by workflow UUID' },
            ]}
            responseExample={`{
  "success": true,
  "data": {
    "items": [
      {
        "id": "a1b2c3d4-...",
        "workflowId": "w1w2w3w4-...",
        "status": "completed",
        "finalDecision": "approved",
        "riskScore": 15,
        "createdAt": "2025-01-15T10:30:00Z"
      }
    ],
    "total": 42,
    "page": 1,
    "limit": 20,
    "totalPages": 3
  }
}`}
            codeExamples={{
              curl: `curl https://api.salisverify.com/api/v1/orchestrator/verifications?page=1&limit=20&status=completed \\
  -H "Authorization: Bearer YOUR_API_KEY"`,
              javascript: `const result = await fetch(
  'https://api.salisverify.com/api/v1/orchestrator/verifications?page=1&limit=20',
  { headers: { 'Authorization': 'Bearer YOUR_API_KEY' } }
).then(r => r.json());`,
              python: `result = requests.get(
    'https://api.salisverify.com/api/v1/orchestrator/verifications',
    headers={'Authorization': 'Bearer YOUR_API_KEY'},
    params={'page': 1, 'limit': 20, 'status': 'completed'}
).json()`,
            }}
          />

          {/* Endpoint 3: Get Verification Details */}
          <EndpointDoc
            method="GET"
            path="/orchestrator/verifications/:id"
            description="Get detailed information about a specific verification, including all check results and step executions."
            params={[
              { name: 'id', location: 'path', type: 'string', description: 'Verification UUID' },
            ]}
            responseExample={`{
  "success": true,
  "data": {
    "id": "a1b2c3d4-...",
    "status": "completed",
    "finalDecision": "approved",
    "riskScore": 15,
    "checks": [...],
    "steps": [...]
  }
}`}
            codeExamples={{
              curl: `curl https://api.salisverify.com/api/v1/orchestrator/verifications/VERIFICATION_ID \\
  -H "Authorization: Bearer YOUR_API_KEY"`,
              javascript: `const result = await fetch(
  \`https://api.salisverify.com/api/v1/orchestrator/verifications/\${verificationId}\`,
  { headers: { 'Authorization': 'Bearer YOUR_API_KEY' } }
).then(r => r.json());`,
              python: `result = requests.get(
    f'https://api.salisverify.com/api/v1/orchestrator/verifications/{verification_id}',
    headers={'Authorization': 'Bearer YOUR_API_KEY'}
).json()`,
            }}
          />

          {/* Endpoint 4: Override Decision */}
          <EndpointDoc
            method="PATCH"
            path="/orchestrator/verifications/:id/decision"
            description="Override the decision on a verification that is in review_required status."
            params={[
              { name: 'id', location: 'path', type: 'string', description: 'Verification UUID' },
              { name: 'decision', location: 'body', type: 'string', description: '"approved" or "denied"' },
              { name: 'reason', location: 'body', type: 'string', description: 'Reason for the override decision' },
            ]}
            responseExample={`{
  "success": true,
  "data": {
    "id": "a1b2c3d4-...",
    "status": "completed",
    "finalDecision": "approved",
    "originalDecision": "review",
    "overriddenAt": "2025-01-15T11:00:00Z",
    "overrideReason": "Manual review passed"
  }
}`}
            codeExamples={{
              curl: `curl -X PATCH https://api.salisverify.com/api/v1/orchestrator/verifications/VERIFICATION_ID/decision \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"decision": "approved", "reason": "Manual review passed"}'`,
              javascript: `const result = await fetch(
  \`https://api.salisverify.com/api/v1/orchestrator/verifications/\${id}/decision\`,
  {
    method: 'PATCH',
    headers: {
      'Authorization': 'Bearer YOUR_API_KEY',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      decision: 'approved',
      reason: 'Manual review passed',
    }),
  }
).then(r => r.json());`,
              python: `result = requests.patch(
    f'https://api.salisverify.com/api/v1/orchestrator/verifications/{verification_id}/decision',
    headers={'Authorization': 'Bearer YOUR_API_KEY'},
    json={'decision': 'approved', 'reason': 'Manual review passed'}
).json()`,
            }}
          />

          {/* Endpoint 5: List Notes */}
          <EndpointDoc
            method="GET"
            path="/orchestrator/verifications/:id/notes"
            description="List all notes attached to a verification."
            params={[
              { name: 'id', location: 'path', type: 'string', description: 'Verification UUID' },
            ]}
            responseExample={`{
  "success": true,
  "data": [
    {
      "id": "n1n2n3n4-...",
      "verificationId": "a1b2c3d4-...",
      "authorName": "John Doe",
      "content": "Checked documents manually",
      "createdAt": "2025-01-15T11:00:00Z"
    }
  ]
}`}
            codeExamples={{
              curl: `curl https://api.salisverify.com/api/v1/orchestrator/verifications/VERIFICATION_ID/notes \\
  -H "Authorization: Bearer YOUR_API_KEY"`,
              javascript: `const notes = await fetch(
  \`https://api.salisverify.com/api/v1/orchestrator/verifications/\${id}/notes\`,
  { headers: { 'Authorization': 'Bearer YOUR_API_KEY' } }
).then(r => r.json());`,
              python: `notes = requests.get(
    f'https://api.salisverify.com/api/v1/orchestrator/verifications/{verification_id}/notes',
    headers={'Authorization': 'Bearer YOUR_API_KEY'}
).json()`,
            }}
          />

          {/* Endpoint 6: Add Note */}
          <EndpointDoc
            method="POST"
            path="/orchestrator/verifications/:id/notes"
            description="Add a note to a verification for audit trail purposes."
            params={[
              { name: 'id', location: 'path', type: 'string', description: 'Verification UUID' },
              { name: 'content', location: 'body', type: 'string', description: 'Note content text' },
            ]}
            responseExample={`{
  "success": true,
  "data": {
    "id": "n1n2n3n4-...",
    "verificationId": "a1b2c3d4-...",
    "content": "Checked documents manually",
    "createdAt": "2025-01-15T11:00:00Z"
  }
}`}
            codeExamples={{
              curl: `curl -X POST https://api.salisverify.com/api/v1/orchestrator/verifications/VERIFICATION_ID/notes \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"content": "Checked documents manually"}'`,
              javascript: `const note = await fetch(
  \`https://api.salisverify.com/api/v1/orchestrator/verifications/\${id}/notes\`,
  {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer YOUR_API_KEY',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ content: 'Checked documents manually' }),
  }
).then(r => r.json());`,
              python: `note = requests.post(
    f'https://api.salisverify.com/api/v1/orchestrator/verifications/{verification_id}/notes',
    headers={'Authorization': 'Bearer YOUR_API_KEY'},
    json={'content': 'Checked documents manually'}
).json()`,
            }}
          />
        </section>

        {/* Webhooks */}
        <section id="webhooks" className="mb-16">
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center gap-2">
            <WebhookIcon className="w-5 h-5 text-purple-400" />
            Webhooks
          </h2>
          <p className="text-slate-400 mb-6">
            Receive real-time HTTP notifications when verification events occur.
            Configure endpoints in the <a href="/webhooks" className="text-purple-400 hover:text-purple-300 underline">Webhooks</a> page.
          </p>

          {/* Event Types */}
          <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5 mb-6">
            <h3 className="text-sm font-semibold text-slate-300 mb-3">Event Types</h3>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-700/50">
                  <th className="pb-2 font-medium">Event</th>
                  <th className="pb-2 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="text-slate-300">
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-mono text-sm text-purple-400">verification.completed</td>
                  <td className="py-2 text-slate-400">Any verification finishes processing</td>
                </tr>
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-mono text-sm text-purple-400">verification.approved</td>
                  <td className="py-2 text-slate-400">Verification approved</td>
                </tr>
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-mono text-sm text-purple-400">verification.denied</td>
                  <td className="py-2 text-slate-400">Verification denied</td>
                </tr>
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-mono text-sm text-purple-400">verification.review_required</td>
                  <td className="py-2 text-slate-400">Verification needs manual review</td>
                </tr>
                <tr>
                  <td className="py-2 font-mono text-sm text-purple-400">verification.decision_overridden</td>
                  <td className="py-2 text-slate-400">A reviewer changed the decision</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Payload Format */}
          <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5 mb-6">
            <h3 className="text-sm font-semibold text-slate-300 mb-3">Payload Format</h3>
            <p className="text-sm text-slate-400 mb-3">
              Webhook payloads follow a consistent format, similar to Stripe&apos;s event structure:
            </p>
            <pre className="bg-slate-900/60 rounded-lg p-4 text-sm font-mono text-slate-300 overflow-x-auto">
{`{
  "id": "evt_a1b2c3d4...",
  "type": "verification.approved",
  "created": "2025-01-15T10:30:02Z",
  "data": {
    "object": {
      "id": "ver_...",
      "status": "completed",
      "finalDecision": "approved",
      "riskScore": 15,
      "workflowId": "wf_...",
      "createdAt": "2025-01-15T10:30:00Z",
      "completedAt": "2025-01-15T10:30:02Z"
    }
  }
}`}
            </pre>
          </div>

          {/* Signature Verification */}
          <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5 mb-6">
            <h3 className="text-sm font-semibold text-slate-300 mb-3">Signature Verification</h3>
            <p className="text-sm text-slate-400 mb-3">
              Every webhook delivery includes a signature header for verifying authenticity.
              The signature is an HMAC-SHA256 hash of the raw request body using your endpoint&apos;s signing secret.
            </p>

            <div className="mb-4">
              <h4 className="text-xs font-semibold text-slate-400 mb-2">Headers Included</h4>
              <table className="w-full text-sm">
                <tbody className="text-slate-300">
                  <tr className="border-b border-slate-800/50">
                    <td className="py-1.5 font-mono text-xs text-emerald-400">X-Salis-Signature</td>
                    <td className="py-1.5 text-slate-400">sha256=&lt;hmac_hex_digest&gt;</td>
                  </tr>
                  <tr className="border-b border-slate-800/50">
                    <td className="py-1.5 font-mono text-xs text-emerald-400">X-Salis-Event</td>
                    <td className="py-1.5 text-slate-400">Event type (e.g., verification.approved)</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 font-mono text-xs text-emerald-400">X-Salis-Delivery</td>
                    <td className="py-1.5 text-slate-400">Unique delivery UUID</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <CodeBlock
              title="Verify Signature"
              code={{
                javascript: `const crypto = require('crypto');

function verifyWebhookSignature(payload, signature, secret) {
  const expected = 'sha256=' + crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expected)
  );
}

// Express.js example
app.post('/webhooks/salis', express.raw({ type: 'application/json' }), (req, res) => {
  const signature = req.headers['x-salis-signature'];
  const isValid = verifyWebhookSignature(req.body, signature, WEBHOOK_SECRET);

  if (!isValid) {
    return res.status(401).send('Invalid signature');
  }

  const event = JSON.parse(req.body);
  // Handle event...
  res.status(200).send('OK');
});`,
                python: `import hmac
import hashlib

def verify_signature(payload: bytes, signature: str, secret: str) -> bool:
    expected = 'sha256=' + hmac.new(
        secret.encode(),
        payload,
        hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(signature, expected)

# Flask example
@app.route('/webhooks/salis', methods=['POST'])
def handle_webhook():
    signature = request.headers.get('X-Salis-Signature')
    is_valid = verify_signature(request.data, signature, WEBHOOK_SECRET)

    if not is_valid:
        return 'Invalid signature', 401

    event = request.get_json()
    # Handle event...
    return 'OK', 200`,
                curl: `# To verify a signature manually:
# 1. Capture the raw POST body
# 2. Compute HMAC-SHA256 with your webhook secret
# 3. Compare with the X-Salis-Signature header

echo -n '{"id":"evt_...","type":"verification.approved",...}' \\
  | openssl dgst -sha256 -hmac "whsec_your_secret_here"

# The output should match the X-Salis-Signature header value
# (after removing the "sha256=" prefix)`,
              }}
            />
          </div>

          {/* Retry Behavior */}
          <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-300 mb-3">Retry Behavior</h3>
            <p className="text-sm text-slate-400 mb-3">
              If your endpoint returns a non-2xx status code or times out (10s), we&apos;ll retry with exponential backoff:
            </p>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-700/50">
                  <th className="pb-2 font-medium">Attempt</th>
                  <th className="pb-2 font-medium">Delay</th>
                </tr>
              </thead>
              <tbody className="text-slate-300">
                <tr className="border-b border-slate-800/50">
                  <td className="py-2">1st retry</td>
                  <td className="py-2 text-slate-400">1 minute</td>
                </tr>
                <tr className="border-b border-slate-800/50">
                  <td className="py-2">2nd retry</td>
                  <td className="py-2 text-slate-400">5 minutes</td>
                </tr>
                <tr>
                  <td className="py-2">3rd retry</td>
                  <td className="py-2 text-slate-400">30 minutes</td>
                </tr>
              </tbody>
            </table>
            <p className="text-xs text-slate-500 mt-3">
              After 3 failed attempts, the delivery is marked as failed. You can view delivery
              logs in the Webhooks page.
            </p>
          </div>
        </section>

        {/* Error Handling */}
        <section id="errors" className="mb-16">
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center gap-2">
            <AlertIcon className="w-5 h-5 text-purple-400" />
            Error Handling
          </h2>
          <p className="text-slate-400 mb-6">
            All API responses use a consistent envelope format.
          </p>

          <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5 mb-6">
            <h3 className="text-sm font-semibold text-slate-300 mb-3">Error Response Format</h3>
            <pre className="bg-slate-900/60 rounded-lg p-4 text-sm font-mono text-slate-300 overflow-x-auto">
{`{
  "success": false,
  "errors": [
    {
      "code": "VALIDATION_ERROR",
      "message": "subject.type is required"
    }
  ]
}`}
            </pre>
          </div>

          <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-300 mb-3">HTTP Status Codes</h3>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-700/50">
                  <th className="pb-2 font-medium">Code</th>
                  <th className="pb-2 font-medium">Meaning</th>
                </tr>
              </thead>
              <tbody className="text-slate-300">
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-mono text-emerald-400">200</td>
                  <td className="py-2 text-slate-400">Success</td>
                </tr>
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-mono text-emerald-400">201</td>
                  <td className="py-2 text-slate-400">Created (resource created)</td>
                </tr>
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-mono text-amber-400">400</td>
                  <td className="py-2 text-slate-400">Bad Request (validation error)</td>
                </tr>
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-mono text-amber-400">401</td>
                  <td className="py-2 text-slate-400">Unauthorized (missing or invalid API key)</td>
                </tr>
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-mono text-amber-400">404</td>
                  <td className="py-2 text-slate-400">Not Found (resource does not exist)</td>
                </tr>
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-mono text-amber-400">429</td>
                  <td className="py-2 text-slate-400">Too Many Requests (rate limit exceeded)</td>
                </tr>
                <tr>
                  <td className="py-2 font-mono text-red-400">500</td>
                  <td className="py-2 text-slate-400">Internal Server Error</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

// ============================================================================
// REUSABLE COMPONENTS
// ============================================================================

function StepCard({ number, title, description }: { number: number; title: string; description: string }) {
  return (
    <div className="flex gap-4">
      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center text-sm font-bold border border-purple-500/30">
        {number}
      </div>
      <div>
        <h3 className="text-sm font-semibold text-slate-200 mb-1">{title}</h3>
        <p className="text-sm text-slate-400">{description}</p>
      </div>
    </div>
  );
}

function CodeBlock({
  code,
  title,
}: {
  code: Record<CodeLanguage, string>;
  title?: string;
}) {
  const [lang, setLang] = useState<CodeLanguage>('curl');
  const [copied, setCopied] = useState(false);

  const copyCode = () => {
    navigator.clipboard.writeText(code[lang]);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-slate-900/60 border border-slate-700/30 rounded-xl overflow-hidden">
      {title && (
        <div className="px-4 py-2 border-b border-slate-700/30">
          <span className="text-xs font-semibold text-slate-400">{title}</span>
        </div>
      )}
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800/50">
        <div className="flex gap-1">
          {(['curl', 'javascript', 'python'] as CodeLanguage[]).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              className={`px-3 py-1 text-xs rounded-md transition-colors ${
                lang === l
                  ? 'bg-purple-500/20 text-purple-400 font-medium'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {l === 'curl' ? 'cURL' : l === 'javascript' ? 'JavaScript' : 'Python'}
            </button>
          ))}
        </div>
        <button
          onClick={copyCode}
          className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
        >
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
      <pre className="p-4 text-sm font-mono text-slate-300 overflow-x-auto whitespace-pre">
        {code[lang]}
      </pre>
    </div>
  );
}

function EndpointDoc({
  method,
  path,
  description,
  params,
  responseExample,
  codeExamples,
}: {
  method: string;
  path: string;
  description: string;
  params: Array<{ name: string; location: string; type: string; description: string }>;
  responseExample: string;
  codeExamples: Record<CodeLanguage, string>;
}) {
  const [isExpanded, setIsExpanded] = useState(false);

  const methodColors: Record<string, string> = {
    GET: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    POST: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    PUT: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    PATCH: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
    DELETE: 'bg-red-500/20 text-red-400 border-red-500/30',
  };

  return (
    <div className="mb-6 bg-slate-800/50 border border-slate-700/50 rounded-xl overflow-hidden">
      {/* Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-3 p-4 hover:bg-slate-800/80 transition-colors text-left"
      >
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold border ${
            methodColors[method] || methodColors.GET
          }`}
        >
          {method}
        </span>
        <code className="text-sm font-mono text-slate-300">{path}</code>
        <span className="ml-auto text-xs text-slate-500">
          {isExpanded ? 'Collapse' : 'Expand'}
        </span>
      </button>

      {isExpanded && (
        <div className="border-t border-slate-700/50 p-5 space-y-5">
          <p className="text-sm text-slate-400">{description}</p>

          {/* Parameters */}
          <div>
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Parameters</h4>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-700/50">
                  <th className="pb-2 font-medium">Name</th>
                  <th className="pb-2 font-medium">Location</th>
                  <th className="pb-2 font-medium">Type</th>
                  <th className="pb-2 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="text-slate-300">
                {params.map((param) => (
                  <tr key={param.name} className="border-b border-slate-800/50">
                    <td className="py-2 font-mono text-xs text-purple-400">{param.name}</td>
                    <td className="py-2">
                      <span className="text-xs bg-slate-700/50 px-1.5 py-0.5 rounded text-slate-400">
                        {param.location}
                      </span>
                    </td>
                    <td className="py-2 text-xs text-slate-400">{param.type}</td>
                    <td className="py-2 text-slate-400 text-xs">{param.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Code Examples */}
          <div>
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Example Request</h4>
            <CodeBlock code={codeExamples} />
          </div>

          {/* Response Example */}
          <div>
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Example Response</h4>
            <pre className="bg-slate-900/60 border border-slate-700/30 rounded-xl p-4 text-sm font-mono text-slate-300 overflow-x-auto">
              {responseExample}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// ICONS
// ============================================================================

function RocketIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.59 14.37a6 6 0 01-5.84 7.38v-4.8m5.84-2.58a14.98 14.98 0 006.16-12.12A14.98 14.98 0 009.631 8.41m5.96 5.96a14.926 14.926 0 01-5.841 2.58m-.119-8.54a6 6 0 00-7.381 5.84h4.8m2.581-5.84a14.927 14.927 0 00-2.58 5.84m2.699 2.7c-.103.021-.207.041-.311.06a15.09 15.09 0 01-2.448-2.448 14.9 14.9 0 01.06-.312m-2.24 2.39a4.493 4.493 0 00-1.757 4.306 4.493 4.493 0 004.306-1.758M16.5 9a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" />
    </svg>
  );
}

function LockIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
    </svg>
  );
}

function ApiIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
    </svg>
  );
}

function WebhookIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
    </svg>
  );
}

function AlertIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
    </svg>
  );
}

function WarningIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
    </svg>
  );
}
