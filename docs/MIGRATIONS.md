# Database Migrations

## TL;DR

**Authoritative location: `infrastructure/docker/migrations/*.sql`**

Anything under `scripts/migrations/` is **deprecated legacy**. New migrations must be added to `infrastructure/docker/migrations/` with a numeric prefix.

---

## Why two directories exist (history)

Earlier in the project there was no clear convention and SQL patches were dropped wherever was convenient. As the codebase matured, a runner (`scripts/init-db.sh`) was built that only reads from `infrastructure/docker/migrations/`. The `scripts/migrations/` files were kept around as a reference but are not applied automatically.

All content that belonged in `scripts/migrations/` has already been incorporated into `infrastructure/docker/init-db.sql` (for new tenants) and the numbered migrations in `infrastructure/docker/migrations/` (for existing tenants). The directory remains only to avoid breaking any old documentation links.

---

## How migrations get applied

1. **Fresh database**: `infrastructure/docker/init-db.sql` runs first (via Postgres `/docker-entrypoint-initdb.d/`). It creates the `public` schema and the `create_tenant_schema()` function that any new tenant will use.
2. **Migrations**: `scripts/init-db.sh` iterates over `infrastructure/docker/migrations/*.sql` **in alphabetical order** and applies any that haven't been recorded in `public.schema_migrations`.
3. **Tracking**: each file's basename becomes the primary key in `public.schema_migrations(name, applied_at)`. Rerunning is a no-op.

```sql
CREATE TABLE public.schema_migrations (
  name       VARCHAR(255) PRIMARY KEY,
  applied_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
```

---

## Writing a new migration

1. **Name**: `NNN_snake_case_description.sql` where `NNN` is the next unused number (zero-padded to 3 digits).
   - Good: `007_add_audit_index.sql`
   - Bad: `add-audit-idx.sql`, `2024-04-20_audit.sql`
2. **Idempotent**: every statement must be safe to re-run. Use `IF NOT EXISTS`, `IF EXISTS`, `ON CONFLICT DO NOTHING`, and `information_schema` guards for constraints.
3. **Per-tenant schemas**: loop over active tenants and apply changes to each tenant schema. The `006_add_missing_fks.sql` migration is a good template.
4. **Update `init-db.sql`**: if your migration changes the shape of any table created by `create_tenant_schema()`, update that function inline so **new tenants created later** don't need the migration retroactively. Migration and init-db.sql are two sides of the same change — they must stay in sync.
5. **Test locally**: apply against a clean dev DB, then a dev DB that already has the previous schema, to ensure idempotence.

### Template

```sql
-- Migration NNN: <one-line summary>
--
-- Purpose: <why this change is needed>
-- Safe to re-run: yes (uses IF NOT EXISTS / information_schema guards).

DO $$
DECLARE
    tenant RECORD;
    schema_name TEXT;
BEGIN
    FOR tenant IN SELECT id FROM public.tenants WHERE status = 'active' LOOP
        schema_name := 'tenant_' || replace(tenant.id::text, '-', '_');

        -- ... your migration logic per tenant schema ...

        RAISE NOTICE 'Migration applied to %', schema_name;
    END LOOP;
END $$;
```

---

## Prisma migrations

We do **not** use `prisma migrate`. The Prisma schema at `packages/database/prisma/schema.prisma` is minimal — just enough to generate the client. Real schema authority lives in the SQL files described above.

This deliberate split exists because:
- Multi-tenant PostgreSQL schemas (one per tenant) don't map cleanly to Prisma's single-schema model.
- We need conditional, per-tenant loops in migrations — plain SQL does this better than Prisma's migration DSL.

If Prisma's `db:migrate*` scripts are run by accident, they'll write to a `_prisma_migrations` table that the real migration runner ignores. No harm done, but don't rely on those scripts.

---

## Rolling back

We don't ship down migrations. In practice:

- **Data errors**: fix forward with a new migration that corrects the state.
- **Schema errors caught pre-production**: amend the failing migration file and rerun against a fresh DB. Don't do this once a migration has been applied to production.
- **Breaking production**: revert the application deploy that depends on the new column/table. The schema change stays in place but becomes unused.

---

## Applying migrations to production

Railway runs `scripts/init-db.sh` on each backend service startup. The migration runner is idempotent, so the first service to boot after a deploy picks up pending migrations and records them in `schema_migrations`. Subsequent services skip everything already applied.

For urgent out-of-band migrations (e.g. a fix that must land before code deploys), connect with `psql` to Neon and run the SQL by hand, then remember to insert the corresponding row into `schema_migrations` so the runner skips it next boot.
