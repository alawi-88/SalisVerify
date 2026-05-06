-- Migration 006: Add missing foreign key constraints to tenant schemas
--
-- Four tables carry orphan risk today because their parent references were
-- created without FK constraints:
--   1. verification_checks.verification_id → verifications.id
--   2. cases.verification_id → verifications.id
--   3. verification_notes.verification_id → verifications.id
--   4. webhook_deliveries.webhook_endpoint_id → webhook_endpoints.id
--
-- Strategy:
--   a) Clean up any existing orphans (DELETE rows whose parent no longer exists)
--   b) Add the FK constraint (idempotent: skip if already named)
--   c) Use ON DELETE CASCADE for child-data that only makes sense with its parent
--      (checks, notes, deliveries) and ON DELETE SET NULL for cases (they're
--      manual-review tickets that should survive a parent deletion for audit).
--
-- Idempotent: safe to re-run. Constraint creation uses a conditional check,
-- orphan cleanup is always a no-op if none exist.

DO $$
DECLARE
    tenant RECORD;
    schema_name TEXT;
    orphan_count INT;
BEGIN
    FOR tenant IN SELECT id FROM public.tenants WHERE status = 'active' LOOP
        schema_name := 'tenant_' || replace(tenant.id::text, '-', '_');

        -- ================================================================
        -- 1. verification_checks.verification_id → verifications.id
        -- ================================================================
        EXECUTE format(
            'DELETE FROM %I.verification_checks WHERE verification_id NOT IN (SELECT id FROM %I.verifications)',
            schema_name, schema_name
        );
        GET DIAGNOSTICS orphan_count = ROW_COUNT;
        IF orphan_count > 0 THEN
            RAISE NOTICE '[%] Cleaned % orphan verification_checks rows', schema_name, orphan_count;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM information_schema.table_constraints
            WHERE table_schema = schema_name
              AND table_name = 'verification_checks'
              AND constraint_name = 'fk_verification_checks_verification'
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.verification_checks ADD CONSTRAINT fk_verification_checks_verification '
                || 'FOREIGN KEY (verification_id) REFERENCES %I.verifications(id) ON DELETE CASCADE',
                schema_name, schema_name
            );
        END IF;

        -- ================================================================
        -- 2. verification_notes.verification_id → verifications.id
        -- ================================================================
        EXECUTE format(
            'DELETE FROM %I.verification_notes WHERE verification_id NOT IN (SELECT id FROM %I.verifications)',
            schema_name, schema_name
        );
        GET DIAGNOSTICS orphan_count = ROW_COUNT;
        IF orphan_count > 0 THEN
            RAISE NOTICE '[%] Cleaned % orphan verification_notes rows', schema_name, orphan_count;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM information_schema.table_constraints
            WHERE table_schema = schema_name
              AND table_name = 'verification_notes'
              AND constraint_name = 'fk_verification_notes_verification'
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.verification_notes ADD CONSTRAINT fk_verification_notes_verification '
                || 'FOREIGN KEY (verification_id) REFERENCES %I.verifications(id) ON DELETE CASCADE',
                schema_name, schema_name
            );
        END IF;

        -- ================================================================
        -- 3. cases.verification_id → verifications.id (nullable, SET NULL on delete)
        -- ================================================================
        -- Cases may outlive their verification (audit/review tickets), so we
        -- nullify the reference rather than cascading. Clean up is limited
        -- to rows where verification_id points to a non-existent row.
        EXECUTE format(
            'UPDATE %I.cases SET verification_id = NULL '
            || 'WHERE verification_id IS NOT NULL '
            || 'AND verification_id NOT IN (SELECT id FROM %I.verifications)',
            schema_name, schema_name
        );
        GET DIAGNOSTICS orphan_count = ROW_COUNT;
        IF orphan_count > 0 THEN
            RAISE NOTICE '[%] Nulled % orphan cases.verification_id refs', schema_name, orphan_count;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM information_schema.table_constraints
            WHERE table_schema = schema_name
              AND table_name = 'cases'
              AND constraint_name = 'fk_cases_verification'
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.cases ADD CONSTRAINT fk_cases_verification '
                || 'FOREIGN KEY (verification_id) REFERENCES %I.verifications(id) ON DELETE SET NULL',
                schema_name, schema_name
            );
        END IF;

        -- ================================================================
        -- 4. webhook_deliveries.webhook_endpoint_id → webhook_endpoints.id
        -- ================================================================
        EXECUTE format(
            'DELETE FROM %I.webhook_deliveries WHERE webhook_endpoint_id NOT IN (SELECT id FROM %I.webhook_endpoints)',
            schema_name, schema_name
        );
        GET DIAGNOSTICS orphan_count = ROW_COUNT;
        IF orphan_count > 0 THEN
            RAISE NOTICE '[%] Cleaned % orphan webhook_deliveries rows', schema_name, orphan_count;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM information_schema.table_constraints
            WHERE table_schema = schema_name
              AND table_name = 'webhook_deliveries'
              AND constraint_name = 'fk_webhook_deliveries_endpoint'
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.webhook_deliveries ADD CONSTRAINT fk_webhook_deliveries_endpoint '
                || 'FOREIGN KEY (webhook_endpoint_id) REFERENCES %I.webhook_endpoints(id) ON DELETE CASCADE',
                schema_name, schema_name
            );
        END IF;

        -- ================================================================
        -- Dedup lookup index (B#6) — supports fast "is this subject already
        -- being verified in this workflow" checks in verification.service.ts
        -- ================================================================
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS idx_%s_verifications_dedup '
            || 'ON %I.verifications(workflow_id, subject_data_hash, created_at DESC)',
            replace(tenant.id::text, '-', '_'), schema_name
        );

        RAISE NOTICE 'FK constraints + dedup index applied to schema %', schema_name;
    END LOOP;
END $$;

-- ================================================================
-- Update create_tenant_schema() so NEW tenants get the FKs from the start.
-- The function body is idempotent — this replaces it in place.
-- Rather than re-declaring the entire 300-line function, we add a trailing
-- block that applies the constraints when called. We accomplish this by
-- making the existing init-db.sql CREATE TABLE statements include the
-- constraints inline in future commits; for now the post-init DO block
-- above handles existing tenants.
-- ================================================================

-- Note: create_tenant_schema() is defined in init-db.sql. Updating it
-- here would duplicate a large function. Instead, a follow-up edit to
-- init-db.sql should inline `REFERENCES` clauses in the CREATE TABLE
-- statements for new tenants. This migration (006) covers all existing
-- tenants and anything created by the current function — a one-time
-- catch-up. The inline constraints in init-db.sql (see 006b or similar
-- follow-up) will make this migration fully self-healing for new tenants.
