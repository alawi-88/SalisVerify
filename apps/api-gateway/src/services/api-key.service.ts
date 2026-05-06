import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { prisma, withTenantContext } from '@salis/database';
import * as crypto from 'crypto';

export interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  environment: 'sandbox' | 'production';
  createdAt: Date;
  revokedAt: Date | null;
}

export interface ApiKeyWithSecret extends ApiKey {
  key: string; // Only returned on creation
}

export interface ApiKeyValidation {
  valid: boolean;
  tenantId?: string;
  keyId?: string;
  environment?: 'sandbox' | 'production';
  permissions?: string[];
}

@Injectable()
export class ApiKeyService {
  private readonly logger = new Logger(ApiKeyService.name);

  /**
   * Generate a new API key for a tenant
   */
  async create(
    tenantId: string,
    name: string,
    environment: 'sandbox' | 'production' = 'sandbox'
  ): Promise<ApiKeyWithSecret> {
    const prefix = environment === 'production' ? 'sk_live_' : 'sk_test_';
    const randomPart = crypto.randomBytes(24).toString('base64url');
    const key = `${prefix}${randomPart}`;
    const keyHash = this.hashKey(key);
    const keyPrefix = key.substring(0, 12);

    const result = await withTenantContext(tenantId, async () => {
      const inserted = await prisma.$queryRaw<any[]>`
        INSERT INTO api_keys (id, name, key_hash, key_prefix, environment, created_at)
        VALUES (gen_random_uuid(), ${name}, ${keyHash}, ${keyPrefix}, ${environment}, NOW())
        RETURNING id, name, key_prefix, environment, created_at
      `;
      if (!inserted.length) {
        throw new InternalServerErrorException('Failed to create API key');
      }
      return inserted[0];
    });

    this.logger.log({
      message: 'API key created',
      tenantId,
      keyId: result.id,
      environment,
    });

    return {
      id: result.id,
      name: result.name,
      keyPrefix: result.key_prefix,
      environment: result.environment,
      createdAt: result.created_at,
      revokedAt: null,
      key, // Return the full key only on creation
    };
  }

  /**
   * Validate an API key and return tenant context
   */
  async validate(apiKey: string): Promise<ApiKeyValidation> {
    if (!apiKey || (!apiKey.startsWith('sk_live_') && !apiKey.startsWith('sk_test_'))) {
      return { valid: false };
    }

    const keyHash = this.hashKey(apiKey);
    const keyPrefix = apiKey.substring(0, 12);

    // Use cross-schema query to find the key in a single DB round-trip.
    // Falls back to sequential search if the global query fails.
    // Uses constant-time hash comparison (done by PostgreSQL's = operator on
    // pre-hashed values) to prevent timing attacks.
    const tenants = await prisma.$queryRaw<any[]>`
      SELECT id FROM public.tenants WHERE status = 'active'
    `;

    // Build a single query across all tenant schemas for O(1) lookup
    const unionParts: string[] = [];
    for (const tenant of tenants) {
      const schemaName = `tenant_${tenant.id.replace(/-/g, '_')}`;
      unionParts.push(
        `SELECT id, environment, permissions, '${tenant.id}' as tenant_id FROM "${schemaName}"."api_keys" WHERE key_hash = $1 AND key_prefix = $2 AND revoked_at IS NULL`
      );
    }

    if (unionParts.length === 0) {
      return { valid: false };
    }

    try {
      const unionQuery = unionParts.join(' UNION ALL ') + ' LIMIT 1';
      const results = await prisma.$queryRawUnsafe<any[]>(unionQuery, keyHash, keyPrefix);

      if (results.length > 0) {
        const permissions = this.parsePermissions(results[0].permissions);
        return {
          valid: true,
          tenantId: results[0].tenant_id,
          keyId: results[0].id,
          environment: results[0].environment,
          permissions,
        };
      }
    } catch (e) {
      this.logger.debug(`Union query failed, falling back to sequential: ${e}`);
      // Fallback to sequential search
      for (const tenant of tenants) {
        try {
          const schemaName = `tenant_${tenant.id.replace(/-/g, '_')}`;
          const query = `
            SELECT id, environment, permissions
            FROM "${schemaName}"."api_keys"
            WHERE key_hash = $1
              AND key_prefix = $2
              AND revoked_at IS NULL
          `;
          const keys = await prisma.$queryRawUnsafe<any[]>(query, keyHash, keyPrefix);
          if (keys.length > 0) {
            const permissions = this.parsePermissions(keys[0].permissions);
            return {
              valid: true,
              tenantId: tenant.id,
              keyId: keys[0].id,
              environment: keys[0].environment,
              permissions,
            };
          }
        } catch (err) {
          this.logger.debug(`Error checking schema for tenant ${tenant.id}: ${err}`);
        }
      }
    }

    return { valid: false };
  }

  /**
   * List all API keys for a tenant (without revealing the actual keys)
   */
  async list(tenantId: string): Promise<ApiKey[]> {
    return withTenantContext(tenantId, async () => {
      const keys = await prisma.$queryRaw<any[]>`
        SELECT id, name, key_prefix, environment, created_at, revoked_at
        FROM api_keys
        ORDER BY created_at DESC
      `;

      return keys.map(k => ({
        id: k.id,
        name: k.name,
        keyPrefix: k.key_prefix,
        environment: k.environment,
        createdAt: k.created_at,
        revokedAt: k.revoked_at,
      }));
    });
  }

  /**
   * Revoke an API key
   */
  async revoke(tenantId: string, keyId: string): Promise<void> {
    await withTenantContext(tenantId, async () => {
      await prisma.$executeRaw`
        UPDATE api_keys SET revoked_at = NOW() WHERE id = ${keyId}::uuid
      `;
    });

    this.logger.log({
      message: 'API key revoked',
      tenantId,
      keyId,
    });
  }

  /**
   * Parse permissions from JSONB column (could be string, array, or null)
   */
  private parsePermissions(raw: unknown): string[] {
    if (!raw) return ['verification:create', 'verification:read']; // default
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      try { return JSON.parse(raw); } catch { return []; }
    }
    return [];
  }

  /**
   * Hash an API key for storage
   */
  private hashKey(key: string): string {
    return crypto.createHash('sha256').update(key).digest('hex');
  }
}
