-- Migration 003: Add is_active column to admin_users
-- The admin auth service queries this column but it was missing from the schema

ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN public.admin_users.is_active IS 'Whether the admin account is enabled';
