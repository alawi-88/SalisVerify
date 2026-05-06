-- =============================================================================
-- Migration 003: Add Form Submissions Table for Form Flow Feature
-- =============================================================================
-- Adds the form_submissions table to track form flow execution state.
--
-- Usage: psql -U salis -d salis_dev -f scripts/migrations/003-add-form-submissions-table.sql
-- =============================================================================

-- Add form_submissions table to all existing tenant schemas
DO $$
DECLARE
    schema_rec RECORD;
    tenant_id_clean TEXT;
BEGIN
    -- Find all tenant schemas
    FOR schema_rec IN
        SELECT schema_name
        FROM information_schema.schemata
        WHERE schema_name LIKE 'tenant_%'
    LOOP
        RAISE NOTICE 'Adding form_submissions table to schema: %', schema_rec.schema_name;

        -- Extract clean tenant ID for index naming
        tenant_id_clean := replace(schema_rec.schema_name, 'tenant_', '');

        -- Create form_submissions table
        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I.form_submissions (
                id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
                form_id UUID NOT NULL,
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
                CONSTRAINT fk_form FOREIGN KEY (form_id) REFERENCES %I.forms(id) ON DELETE CASCADE
            )', schema_rec.schema_name, schema_rec.schema_name);

        -- Create indexes
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_submissions_form ON %I.form_submissions(form_id)',
            tenant_id_clean, schema_rec.schema_name);

        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_submissions_status ON %I.form_submissions(status)',
            tenant_id_clean, schema_rec.schema_name);

        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_submissions_created ON %I.form_submissions(created_at DESC)',
            tenant_id_clean, schema_rec.schema_name);

        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_submissions_external ON %I.form_submissions(external_id) WHERE external_id IS NOT NULL',
            tenant_id_clean, schema_rec.schema_name);

        RAISE NOTICE 'Successfully added form_submissions table to %', schema_rec.schema_name;
    END LOOP;
END;
$$;

-- Add comments to form_submissions table in all schemas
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
            COMMENT ON TABLE %I.form_submissions IS ''Form flow execution state and collected data'';
            COMMENT ON COLUMN %I.form_submissions.status IS ''in_progress, completed, failed, pending_review'';
            COMMENT ON COLUMN %I.form_submissions.current_section_id IS ''Currently active section ID'';
            COMMENT ON COLUMN %I.form_submissions.section_states IS ''State of each section: {sectionId: {status, workflowResult, data, verificationId}}'';
            COMMENT ON COLUMN %I.form_submissions.collected_data IS ''All form data collected across sections'';
            COMMENT ON COLUMN %I.form_submissions.verification_ids IS ''Array of verification IDs created during execution'';
        ', schema_rec.schema_name, schema_rec.schema_name, schema_rec.schema_name,
           schema_rec.schema_name, schema_rec.schema_name, schema_rec.schema_name);
    END LOOP;
END;
$$;

-- Verify migration
SELECT
    schema_name,
    (SELECT COUNT(*) FROM information_schema.tables t WHERE t.table_schema = s.schema_name AND t.table_name = 'form_submissions') as form_submissions_table_exists
FROM information_schema.schemata s
WHERE schema_name LIKE 'tenant_%'
ORDER BY schema_name;

-- =============================================================================
-- Migration Complete
-- =============================================================================
