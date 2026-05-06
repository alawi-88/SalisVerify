-- =============================================================================
-- Migration 004: Add Form Flows Table (Separate from Forms)
-- =============================================================================
-- Creates a NEW form_flows table for the multi-stage conditional forms feature.
-- This is SEPARATE from the existing 'forms' table which is for simple forms.
--
-- Key differences:
-- - form_flows: Multi-stage, conditional branching, silent workflow chaining
-- - forms: Single-stage, direct workflow execution
--
-- Usage: psql -U salis -d salis_dev -f scripts/migrations/004-add-form-flows-table.sql
-- =============================================================================

-- 1. Add form_flow_slugs table to public schema (global registry for form flows)
CREATE TABLE IF NOT EXISTS public.form_flow_slugs (
    slug VARCHAR(255) PRIMARY KEY,
    tenant_id UUID NOT NULL,
    form_flow_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_form_flow_slugs_tenant ON public.form_flow_slugs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_form_flow_slugs_form_flow ON public.form_flow_slugs(form_flow_id);

COMMENT ON TABLE public.form_flow_slugs IS 'Global registry of form flow slugs (separate from form_slugs)';
COMMENT ON COLUMN public.form_flow_slugs.slug IS 'Globally unique form flow slug (e.g., business-verify-flow)';
COMMENT ON COLUMN public.form_flow_slugs.tenant_id IS 'Owner tenant of this form flow';
COMMENT ON COLUMN public.form_flow_slugs.form_flow_id IS 'Reference to the form_flow in tenant schema';

-- 2. Add form_flows table to all existing tenant schemas
DO $$
DECLARE
    schema_rec RECORD;
    tenant_id_clean TEXT;
BEGIN
    FOR schema_rec IN
        SELECT schema_name
        FROM information_schema.schemata
        WHERE schema_name LIKE 'tenant_%'
    LOOP
        RAISE NOTICE 'Adding form_flows table to schema: %', schema_rec.schema_name;

        tenant_id_clean := replace(schema_rec.schema_name, 'tenant_', '');

        -- Create form_flows table (separate from forms)
        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I.form_flows (
                id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
                name VARCHAR(255) NOT NULL,
                slug VARCHAR(100) UNIQUE NOT NULL,
                description TEXT,
                status VARCHAR(20) DEFAULT ''draft'',
                config JSONB NOT NULL DEFAULT ''{}'',
                created_by UUID,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW(),
                deleted_at TIMESTAMPTZ
            )', schema_rec.schema_name);

        -- Create indexes
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_form_flows_status ON %I.form_flows(status) WHERE deleted_at IS NULL',
            tenant_id_clean, schema_rec.schema_name);

        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_form_flows_slug ON %I.form_flows(slug) WHERE deleted_at IS NULL',
            tenant_id_clean, schema_rec.schema_name);

        RAISE NOTICE 'Successfully added form_flows table to %', schema_rec.schema_name;
    END LOOP;
END;
$$;

-- 3. Update form_flow_submissions to reference form_flows instead of forms
-- Note: We already created form_submissions referencing forms - we need to update that
DO $$
DECLARE
    schema_rec RECORD;
    tenant_id_clean TEXT;
BEGIN
    FOR schema_rec IN
        SELECT schema_name
        FROM information_schema.schemata
        WHERE schema_name LIKE 'tenant_%'
    LOOP
        RAISE NOTICE 'Updating form_flow_submissions in schema: %', schema_rec.schema_name;

        tenant_id_clean := replace(schema_rec.schema_name, 'tenant_', '');

        -- Drop existing form_submissions if it exists (we'll recreate it)
        EXECUTE format('DROP TABLE IF EXISTS %I.form_submissions CASCADE', schema_rec.schema_name);

        -- Create form_flow_submissions table (linked to form_flows)
        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I.form_flow_submissions (
                id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
                form_flow_id UUID NOT NULL,
                status VARCHAR(50) NOT NULL DEFAULT ''in_progress'',
                current_section_id VARCHAR(100),
                section_states JSONB NOT NULL DEFAULT ''{}'',
                collected_data JSONB NOT NULL DEFAULT ''{}'',
                verification_ids JSONB NOT NULL DEFAULT ''[]'',
                external_id VARCHAR(255),
                metadata JSONB DEFAULT ''{}'',
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW(),
                completed_at TIMESTAMPTZ,
                CONSTRAINT fk_form_flow FOREIGN KEY (form_flow_id) REFERENCES %I.form_flows(id) ON DELETE CASCADE
            )', schema_rec.schema_name, schema_rec.schema_name);

        -- Create indexes
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_ff_submissions_form_flow ON %I.form_flow_submissions(form_flow_id)',
            tenant_id_clean, schema_rec.schema_name);

        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_ff_submissions_status ON %I.form_flow_submissions(status)',
            tenant_id_clean, schema_rec.schema_name);

        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_ff_submissions_created ON %I.form_flow_submissions(created_at DESC)',
            tenant_id_clean, schema_rec.schema_name);

        RAISE NOTICE 'Successfully updated form_flow_submissions in %', schema_rec.schema_name;
    END LOOP;
END;
$$;

-- 4. Add comments
DO $$
DECLARE
    schema_rec RECORD;
BEGIN
    FOR schema_rec IN
        SELECT schema_name
        FROM information_schema.schemata
        WHERE schema_name LIKE 'tenant_%'
    LOOP
        EXECUTE format('
            COMMENT ON TABLE %I.form_flows IS ''Multi-stage conditional form flows with workflow chaining'';
            COMMENT ON COLUMN %I.form_flows.status IS ''draft, published, archived'';
            COMMENT ON COLUMN %I.form_flows.config IS ''Form flow config: sections (with triggers, branches, onComplete), settings'';
        ', schema_rec.schema_name, schema_rec.schema_name, schema_rec.schema_name);

        EXECUTE format('
            COMMENT ON TABLE %I.form_flow_submissions IS ''Form flow submission state and collected data'';
            COMMENT ON COLUMN %I.form_flow_submissions.status IS ''in_progress, completed, failed, pending_review'';
            COMMENT ON COLUMN %I.form_flow_submissions.section_states IS ''State of each section: {sectionId: {status, workflowResult, data}}'';
        ', schema_rec.schema_name, schema_rec.schema_name);
    END LOOP;
END;
$$;

-- 5. Verify migration
SELECT 'public.form_flow_slugs created' as status,
       (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'form_flow_slugs') as exists;

SELECT
    schema_name,
    (SELECT COUNT(*) FROM information_schema.tables t WHERE t.table_schema = s.schema_name AND t.table_name = 'form_flows') as form_flows_exists,
    (SELECT COUNT(*) FROM information_schema.tables t WHERE t.table_schema = s.schema_name AND t.table_name = 'form_flow_submissions') as form_flow_submissions_exists
FROM information_schema.schemata s
WHERE schema_name LIKE 'tenant_%'
ORDER BY schema_name;

-- =============================================================================
-- Migration Complete
-- =============================================================================
