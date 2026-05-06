-- PLATFORM SECRETS TABLE
-- Stores encrypted API keys for platform-level services (Groq, Anthropic, etc.)
-- These are NOT tenant-specific - they're platform infrastructure secrets

CREATE TABLE IF NOT EXISTS public.platform_secrets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    key VARCHAR(100) UNIQUE NOT NULL,
    -- Encrypted value using pgcrypto (AES-256)
    -- The encryption key is derived from PLATFORM_SECRET_KEY env var
    encrypted_value BYTEA NOT NULL,
    -- Initialization vector for decryption
    iv BYTEA NOT NULL,
    -- Auth tag for GCM mode
    auth_tag BYTEA NOT NULL,
    -- Metadata (not encrypted)
    description TEXT,
    category VARCHAR(50) NOT NULL DEFAULT 'api_key',
    -- Track who/when modified
    created_by UUID REFERENCES public.admin_users(id),
    updated_by UUID REFERENCES public.admin_users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Soft delete
    deleted_at TIMESTAMPTZ
);

-- Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_platform_secrets_key ON public.platform_secrets(key) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_platform_secrets_category ON public.platform_secrets(category) WHERE deleted_at IS NULL;

-- Audit log for secret access/changes
CREATE TABLE IF NOT EXISTS public.platform_secrets_audit (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    secret_id UUID REFERENCES public.platform_secrets(id),
    secret_key VARCHAR(100) NOT NULL,
    action VARCHAR(20) NOT NULL, -- 'created', 'updated', 'deleted', 'accessed'
    actor_id UUID REFERENCES public.admin_users(id),
    actor_type VARCHAR(20) NOT NULL DEFAULT 'admin', -- 'admin', 'system', 'service'
    ip_address VARCHAR(45),
    user_agent TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_secrets_audit_secret ON public.platform_secrets_audit(secret_id);
CREATE INDEX IF NOT EXISTS idx_platform_secrets_audit_created ON public.platform_secrets_audit(created_at DESC);

-- Comments for documentation
COMMENT ON TABLE public.platform_secrets IS 'Encrypted storage for platform-level API keys and secrets';
COMMENT ON COLUMN public.platform_secrets.encrypted_value IS 'AES-256-GCM encrypted secret value';
COMMENT ON COLUMN public.platform_secrets.iv IS 'Initialization vector for AES-GCM decryption';
COMMENT ON COLUMN public.platform_secrets.auth_tag IS 'Authentication tag for AES-GCM verification';
COMMENT ON TABLE public.platform_secrets_audit IS 'Audit trail for all secret operations';
