-- Migration: Add verification notes table and override tracking columns
-- Run this for each existing tenant schema

DO $$
DECLARE
    tenant_record RECORD;
    schema_name TEXT;
BEGIN
    FOR tenant_record IN SELECT id FROM public.tenants WHERE status = 'active'
    LOOP
        schema_name := 'tenant_' || replace(tenant_record.id::text, '-', '_');

        -- Create verification_notes table
        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I.verification_notes (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                verification_id UUID NOT NULL,
                author_id UUID,
                author_name VARCHAR(200),
                content TEXT NOT NULL,
                created_at TIMESTAMPTZ DEFAULT NOW()
            )', schema_name);

        -- Create index on verification_id
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_verification_notes_vid ON %I.verification_notes(verification_id)',
            replace(tenant_record.id::text, '-', '_'), schema_name);

        -- Add override tracking columns to verifications
        EXECUTE format('ALTER TABLE %I.verifications ADD COLUMN IF NOT EXISTS original_decision VARCHAR(30)', schema_name);
        EXECUTE format('ALTER TABLE %I.verifications ADD COLUMN IF NOT EXISTS overridden_by UUID', schema_name);
        EXECUTE format('ALTER TABLE %I.verifications ADD COLUMN IF NOT EXISTS overridden_at TIMESTAMPTZ', schema_name);
        EXECUTE format('ALTER TABLE %I.verifications ADD COLUMN IF NOT EXISTS override_reason TEXT', schema_name);

        RAISE NOTICE 'Migrated tenant schema: %', schema_name;
    END LOOP;
END $$;
