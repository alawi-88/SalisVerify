-- Migration: Add step_executions table to all existing tenant schemas
-- This table stores detailed step-by-step execution results for V2 workflows

DO $$
DECLARE
    schema_name TEXT;
BEGIN
    FOR schema_name IN
        SELECT nspname FROM pg_namespace WHERE nspname LIKE 'tenant_%'
    LOOP
        -- Create step_executions table if it doesn't exist
        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I.step_executions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                verification_id UUID NOT NULL,
                step_id VARCHAR(100) NOT NULL,
                step_index INT NOT NULL DEFAULT 0,
                provider_code VARCHAR(50) NOT NULL,
                check_type VARCHAR(50) NOT NULL,
                status VARCHAR(30) NOT NULL DEFAULT ''pending'',
                provider_result JSONB,
                rule_evaluation JSONB,
                decision VARCHAR(30),
                decision_reason TEXT,
                latency_ms INT,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                completed_at TIMESTAMPTZ,
                CONSTRAINT fk_step_exec_verification FOREIGN KEY (verification_id)
                    REFERENCES %I.verifications(id) ON DELETE CASCADE
            )', schema_name, schema_name);

        -- Create index for efficient lookup by verification_id
        EXECUTE format('
            CREATE INDEX IF NOT EXISTS idx_step_executions_verification
            ON %I.step_executions(verification_id)
        ', schema_name);

        RAISE NOTICE 'Created step_executions table in schema: %', schema_name;
    END LOOP;
END $$;

-- Verify the migration
SELECT
    schemaname,
    tablename
FROM pg_tables
WHERE tablename = 'step_executions'
ORDER BY schemaname;
