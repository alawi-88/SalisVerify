-- Migration 005: Add webhook tables to all active tenant schemas
-- This migration is idempotent (safe to run multiple times)
-- Note: The WebhookService auto-migration on startup handles this as well,
-- but this script exists for manual deployment or Docker init scenarios.

DO $$
DECLARE
    tenant RECORD;
    schema_name TEXT;
BEGIN
    FOR tenant IN SELECT id FROM public.tenants WHERE status = 'active' LOOP
        schema_name := 'tenant_' || replace(tenant.id::text, '-', '_');

        -- Webhook endpoints table
        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I.webhook_endpoints (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                url TEXT NOT NULL,
                description TEXT,
                secret TEXT NOT NULL,
                events TEXT[] NOT NULL DEFAULT ''{}'',
                is_active BOOLEAN DEFAULT true,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            )', schema_name);

        -- Webhook deliveries table
        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I.webhook_deliveries (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                webhook_endpoint_id UUID NOT NULL,
                event_type VARCHAR(100) NOT NULL,
                event_id VARCHAR(200),
                payload JSONB NOT NULL DEFAULT ''{}'',
                status VARCHAR(20) NOT NULL DEFAULT ''pending'',
                attempts INT DEFAULT 0,
                last_attempt_at TIMESTAMPTZ,
                next_retry_at TIMESTAMPTZ,
                response_status INT,
                response_body TEXT,
                error_message TEXT,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                completed_at TIMESTAMPTZ
            )', schema_name);

        -- Indexes
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_webhook_deliveries_eid ON %I.webhook_deliveries(webhook_endpoint_id)',
            replace(tenant.id::text, '-', '_'), schema_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_webhook_deliveries_status ON %I.webhook_deliveries(status)',
            replace(tenant.id::text, '-', '_'), schema_name);

        RAISE NOTICE 'Webhook tables created for schema %', schema_name;
    END LOOP;
END $$;
