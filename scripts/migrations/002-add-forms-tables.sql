-- =============================================================================
-- Migration 002: Add Forms Tables for Form Builder Feature
-- =============================================================================
-- Adds the forms table to all existing tenant schemas and creates the global
-- form_slugs registry in public schema.
--
-- Usage: psql -U salis -d salis_dev -f scripts/migrations/002-add-forms-tables.sql
-- =============================================================================

-- 1. Add form_slugs table to public schema (global registry)
CREATE TABLE IF NOT EXISTS public.form_slugs (
    slug VARCHAR(255) PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    form_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_form_slugs_tenant ON public.form_slugs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_form_slugs_form ON public.form_slugs(form_id);

COMMENT ON TABLE public.form_slugs IS 'Global registry of custom form endpoint slugs';
COMMENT ON COLUMN public.form_slugs.slug IS 'Globally unique form slug (e.g., business-verification-form)';
COMMENT ON COLUMN public.form_slugs.tenant_id IS 'Owner tenant of this form';
COMMENT ON COLUMN public.form_slugs.form_id IS 'Reference to the form in tenant schema';

-- 2. Add forms table to all existing tenant schemas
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
        RAISE NOTICE 'Adding forms table to schema: %', schema_rec.schema_name;

        -- Extract clean tenant ID for index naming
        tenant_id_clean := replace(schema_rec.schema_name, 'tenant_', '');

        -- Create forms table
        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I.forms (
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
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_forms_status ON %I.forms(status) WHERE deleted_at IS NULL',
            tenant_id_clean, schema_rec.schema_name);

        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_forms_slug ON %I.forms(slug) WHERE deleted_at IS NULL',
            tenant_id_clean, schema_rec.schema_name);

        RAISE NOTICE 'Successfully added forms table to %', schema_rec.schema_name;
    END LOOP;
END;
$$;

-- 3. Add comments to forms table in all schemas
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
            COMMENT ON TABLE %I.forms IS ''Custom forms with field bindings to workflows'';
            COMMENT ON COLUMN %I.forms.status IS ''draft, published, archived'';
            COMMENT ON COLUMN %I.forms.config IS ''Form configuration including sections, fields, bindings, visibility rules'';
        ', schema_rec.schema_name, schema_rec.schema_name, schema_rec.schema_name);
    END LOOP;
END;
$$;

-- 4. Verify migration
SELECT 'public.form_slugs created' as status,
       (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'form_slugs') as exists;

SELECT
    schema_name,
    (SELECT COUNT(*) FROM information_schema.tables t WHERE t.table_schema = s.schema_name AND t.table_name = 'forms') as forms_table_exists
FROM information_schema.schemata s
WHERE schema_name LIKE 'tenant_%'
ORDER BY schema_name;

-- =============================================================================
-- Migration Complete
-- =============================================================================
