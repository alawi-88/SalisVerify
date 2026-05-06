# Audit Codebase & Update Documentation

Perform a comprehensive audit of the Salis Platform codebase and update ALL documentation including the master plan.

## What This Skill Does

1. **Explores the entire codebase** using multiple parallel agents to check:
   - Authentication & Security (identity-service, api-gateway)
   - Workflow & Orchestration (workflow-service, orchestrator-engine, decision-engine)
   - Provider Integration (provider-gateway, adapters, BYOK)
   - Forms Feature (forms service, form-flow-service, form builder UI)
   - Case Management & Webhooks
   - Infrastructure (CI/CD, monitoring, database)

2. **Compares against the Master Plan** (`docs/MASTER_PLAN.md`) to determine:
   - What percentage of each phase is complete
   - What features are fully implemented vs stubbed
   - Critical gaps for production readiness

3. **Updates ALL documentation**:
   - `docs/MASTER_PLAN.md` - **Update the "Current Implementation Status" section** with accurate ✅/🔲 markers
   - `.claude/CLAUDE.md` - Project knowledge and recent changes
   - `.claude/plans/lively-whistling-valiant.md` - Detailed production readiness assessment

## Files to Update

### 1. `docs/MASTER_PLAN.md`
Update the "Current Implementation Status" section (around line 379-407) with:
- Move items between ✅ Completed, 🔲 In Progress, and 🔲 Not Started
- Add any new features discovered
- Update the checklist items in each phase section

### 2. `.claude/CLAUDE.md`
Update the "Recent Changes" section with:
- New features implemented
- Bug fixes
- Configuration changes

### 3. `.claude/plans/lively-whistling-valiant.md`
Update with:
- Phase-by-phase percentage breakdown
- Detailed feature status tables
- Critical gaps analysis
- Next steps recommendations

## Usage

Run this skill when:
- Starting a new session to sync knowledge
- After completing a major feature
- Before planning next sprint
- To get accurate production readiness status

## Output

The skill will provide:
- Overall production readiness percentage
- Phase-by-phase breakdown with status
- Critical gaps for production
- Recommended next steps
- Updated documentation files

## Key Areas Checked

### Phase 0: Infrastructure
- Monorepo setup, Docker Compose, CI/CD, IaC, Monitoring

### Phase 1: Core Platform
- JWT, MFA, Sessions, Password Reset, Multi-tenancy, RBAC, Audit Logging

### Phase 2: Provider Layer
- Adapter pattern, BYOK, Connection testing, Circuit breaker, Retry logic

### Phase 3: Orchestration
- Workflow CRUD, Execution (V1/V2), Testing, State machine, Branching

### Phase 4: Decision Engine
- Rule evaluation, AND/OR/NOT logic, Risk scoring, Rule Builder UI

### Phase 5: Case Management
- Case service, Auto-creation, Assignment, SLA, Comments

### Phase 6: API & Webhooks
- Public API, API keys, OpenAPI docs, Webhooks, HMAC signing

### Phase 7: Analytics
- Dashboards, Reports, Security audit, Load testing

### Bonus: Forms
- Forms CRUD, Form Builder, Visibility rules, Form Flows, Submissions

## Execution Steps

1. Launch 3 parallel Explore agents:
   - Agent 1: Auth & Security features
   - Agent 2: Workflow & Orchestration features
   - Agent 3: Providers, Case Management, Webhooks, Forms

2. Read `docs/MASTER_PLAN.md` to understand target features

3. Compare findings against master plan phases

4. Update all three documentation files

5. Report summary to user

## Test Credentials

- **Email:** admin@demo.com
- **Password:** demo123
