-- =============================================================================
-- Migration 001: Add Missing Columns to Provider Tables
-- =============================================================================
-- Run this migration to add columns that the service code expects but are
-- missing from the schema.
--
-- Usage: psql -U salis -d salis_dev -f scripts/migrations/001-add-missing-columns.sql
-- =============================================================================

-- Add api_config and updated_at to provider_catalog
ALTER TABLE public.provider_catalog
  ADD COLUMN IF NOT EXISTS api_config JSONB NOT NULL DEFAULT '{}';

ALTER TABLE public.provider_catalog
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Add input_fields, endpoint_config, and updated_at to provider_check_types
ALTER TABLE public.provider_check_types
  ADD COLUMN IF NOT EXISTS input_fields JSONB NOT NULL DEFAULT '[]';

ALTER TABLE public.provider_check_types
  ADD COLUMN IF NOT EXISTS endpoint_config JSONB NOT NULL DEFAULT '{}';

ALTER TABLE public.provider_check_types
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Create index for faster check type lookups
CREATE INDEX IF NOT EXISTS idx_provider_check_types_code
  ON public.provider_check_types(provider_id, code);

-- Update existing rows to have updated_at = created_at
UPDATE public.provider_catalog
  SET updated_at = created_at
  WHERE updated_at IS NULL;

UPDATE public.provider_check_types
  SET updated_at = created_at
  WHERE updated_at IS NULL;

-- Add comments
COMMENT ON COLUMN public.provider_catalog.api_config IS 'Provider API configuration (baseUrl, auth, timeout, etc.)';
COMMENT ON COLUMN public.provider_check_types.input_fields IS 'Input field definitions for form generation';
COMMENT ON COLUMN public.provider_check_types.endpoint_config IS 'HTTP endpoint configuration (method, path, templates)';

-- Verify migration
SELECT
  'provider_catalog columns' as table_name,
  array_agg(column_name) as columns
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'provider_catalog'
GROUP BY table_name

UNION ALL

SELECT
  'provider_check_types columns' as table_name,
  array_agg(column_name) as columns
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'provider_check_types'
GROUP BY table_name;
