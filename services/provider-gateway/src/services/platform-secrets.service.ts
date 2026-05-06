import { Injectable, Logger, OnModuleInit, NotFoundException, BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { PrismaClient } from '@salis/database';
import * as crypto from 'crypto';

/**
 * Platform Secrets Service
 *
 * Manages encrypted storage of platform-level API keys (Groq, Anthropic, etc.)
 * Uses AES-256-GCM encryption with a master key derived from environment variable.
 *
 * Security features:
 * - AES-256-GCM encryption at rest
 * - Master key derived using PBKDF2
 * - Audit logging for all access
 * - Secrets never exposed in logs or API responses
 */

export interface SecretMetadata {
  key: string;
  description?: string;
  category: string;
  isConfigured: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SecretAuditEntry {
  action: 'created' | 'updated' | 'deleted' | 'accessed' | 'reactivated';
  secretKey: string;
  actorId?: string;
  actorType: 'admin' | 'system' | 'service';
  ipAddress?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

// Known platform secrets with descriptions
export const PLATFORM_SECRET_KEYS = {
  GROQ_API_KEY: {
    key: 'GROQ_API_KEY',
    description: 'API key for Groq LLM inference (used for document parsing)',
    category: 'llm',
    required: false,
  },
  ANTHROPIC_API_KEY: {
    key: 'ANTHROPIC_API_KEY',
    description: 'API key for Anthropic Claude (used for fallback/refinement)',
    category: 'llm',
    required: false,
  },
} as const;

@Injectable()
export class PlatformSecretsService implements OnModuleInit {
  private readonly logger = new Logger(PlatformSecretsService.name);
  private readonly algorithm = 'aes-256-gcm';
  private masterKey: Buffer | null = null;
  private prisma: PrismaClient;

  constructor() {
    this.prisma = new PrismaClient();
  }

  async onModuleInit() {
    const masterKeyEnv = process.env.PLATFORM_SECRET_KEY;
    const isProduction = process.env.NODE_ENV === 'production';

    if (!masterKeyEnv) {
      if (isProduction) {
        throw new Error(
          'PLATFORM_SECRET_KEY is required in production. ' +
          'Generate with: openssl rand -base64 32',
        );
      }

      this.logger.warn(
        'PLATFORM_SECRET_KEY not set. Using DATABASE_URL-derived key (dev only).',
      );

      const databaseUrl = process.env.DATABASE_URL;
      if (!databaseUrl) {
        throw new Error(
          'Either PLATFORM_SECRET_KEY or DATABASE_URL must be set.',
        );
      }

      // Dev-only: derive from DATABASE_URL (unique per environment)
      const devSalt = crypto.createHash('sha256').update('salis-dev-secrets').digest();
      this.masterKey = crypto.pbkdf2Sync(databaseUrl, devSalt, 100000, 32, 'sha256');
    } else {
      // Production: derive master key from provided key
      const salt = crypto.createHash('sha256').update('salis-platform-secrets').digest();
      this.masterKey = crypto.pbkdf2Sync(masterKeyEnv, salt, 100000, 32, 'sha256');
    }

    this.logger.log('PlatformSecretsService initialized');
  }

  /**
   * Store a secret (create or update)
   */
  async setSecret(
    key: string,
    value: string,
    options: {
      description?: string;
      category?: string;
      actorId?: string;
      ipAddress?: string;
    } = {}
  ): Promise<void> {
    this.validateKey(key);

    if (!value || value.trim().length === 0) {
      throw new BadRequestException('Secret value cannot be empty');
    }

    // Encrypt the value
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(this.algorithm, this.masterKey!, iv);
    const encrypted = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    // Check if secret exists (including deleted ones due to unique constraint)
    const existing = await this.prisma.platformSecrets.findFirst({
      where: { key },
    });

    if (existing) {
      // Update existing secret (reactivate if deleted)
      await this.prisma.platformSecrets.update({
        where: { id: existing.id },
        data: {
          encryptedValue: encrypted,
          iv: iv,
          authTag: authTag,
          description: options.description ?? existing.description ?? PLATFORM_SECRET_KEYS[key as keyof typeof PLATFORM_SECRET_KEYS]?.description,
          category: options.category ?? existing.category ?? PLATFORM_SECRET_KEYS[key as keyof typeof PLATFORM_SECRET_KEYS]?.category ?? 'api_key',
          updatedBy: options.actorId,
          updatedAt: new Date(),
          deletedAt: null, // Reactivate if was deleted
        },
      });

      await this.logAudit({
        action: existing.deletedAt ? 'reactivated' : 'updated',
        secretKey: key,
        actorId: options.actorId,
        actorType: options.actorId ? 'admin' : 'system',
        ipAddress: options.ipAddress,
      });

      this.logger.log(`Secret ${existing.deletedAt ? 'reactivated' : 'updated'}: ${key}`);
    } else {
      // Create new secret
      await this.prisma.platformSecrets.create({
        data: {
          key,
          encryptedValue: encrypted,
          iv: iv,
          authTag: authTag,
          description: options.description || PLATFORM_SECRET_KEYS[key as keyof typeof PLATFORM_SECRET_KEYS]?.description,
          category: options.category || PLATFORM_SECRET_KEYS[key as keyof typeof PLATFORM_SECRET_KEYS]?.category || 'api_key',
          createdBy: options.actorId,
          updatedBy: options.actorId,
        },
      });

      await this.logAudit({
        action: 'created',
        secretKey: key,
        actorId: options.actorId,
        actorType: options.actorId ? 'admin' : 'system',
        ipAddress: options.ipAddress,
      });

      this.logger.log(`Secret created: ${key}`);
    }
  }

  /**
   * Retrieve a secret value (decrypted)
   * Only call this when you actually need the value!
   */
  async getSecret(
    key: string,
    options: {
      actorId?: string;
      actorType?: 'admin' | 'system' | 'service';
      ipAddress?: string;
    } = {}
  ): Promise<string | null> {
    const secret = await this.prisma.platformSecrets.findFirst({
      where: { key, deletedAt: null },
    });

    if (!secret) {
      return null;
    }

    // Log access (for audit trail)
    await this.logAudit({
      action: 'accessed',
      secretKey: key,
      actorId: options.actorId,
      actorType: options.actorType || 'service',
      ipAddress: options.ipAddress,
    });

    // Decrypt the value
    try {
      const decipher = crypto.createDecipheriv(
        this.algorithm,
        this.masterKey!,
        secret.iv
      );
      decipher.setAuthTag(secret.authTag);
      const decrypted = Buffer.concat([
        decipher.update(secret.encryptedValue),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch (error) {
      this.logger.error(`Failed to decrypt secret: ${key}`, error);
      throw new InternalServerErrorException('Failed to decrypt secret. Master key may have changed.');
    }
  }

  /**
   * Delete a secret
   */
  async deleteSecret(
    key: string,
    options: {
      actorId?: string;
      ipAddress?: string;
    } = {}
  ): Promise<void> {
    const secret = await this.prisma.platformSecrets.findFirst({
      where: { key, deletedAt: null },
    });

    if (!secret) {
      throw new NotFoundException(`Secret not found: ${key}`);
    }

    // Soft delete
    await this.prisma.platformSecrets.update({
      where: { id: secret.id },
      data: { deletedAt: new Date() },
    });

    await this.logAudit({
      action: 'deleted',
      secretKey: key,
      actorId: options.actorId,
      actorType: options.actorId ? 'admin' : 'system',
      ipAddress: options.ipAddress,
    });

    this.logger.log(`Secret deleted: ${key}`);
  }

  /**
   * List all secrets (metadata only, never values)
   */
  async listSecrets(): Promise<SecretMetadata[]> {
    const secrets = await this.prisma.platformSecrets.findMany({
      where: { deletedAt: null },
      select: {
        key: true,
        description: true,
        category: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { key: 'asc' },
    });

    // Combine with known secrets to show what's configured
    const knownKeys = Object.values(PLATFORM_SECRET_KEYS);
    const configuredKeys = new Set(secrets.map((s) => s.key));

    const result: SecretMetadata[] = [];

    // Add known secrets first (whether configured or not)
    for (const known of knownKeys) {
      const configured = secrets.find((s) => s.key === known.key);
      result.push({
        key: known.key,
        description: configured?.description || known.description,
        category: known.category,
        isConfigured: configuredKeys.has(known.key),
        createdAt: configured?.createdAt || new Date(0),
        updatedAt: configured?.updatedAt || new Date(0),
      });
    }

    // Add any custom secrets not in known list
    for (const secret of secrets) {
      if (!knownKeys.some((k) => k.key === secret.key)) {
        result.push({
          key: secret.key,
          description: secret.description || undefined,
          category: secret.category,
          isConfigured: true,
          createdAt: secret.createdAt,
          updatedAt: secret.updatedAt,
        });
      }
    }

    return result;
  }

  /**
   * Check if a secret is configured
   */
  async isConfigured(key: string): Promise<boolean> {
    const count = await this.prisma.platformSecrets.count({
      where: { key, deletedAt: null },
    });
    return count > 0;
  }

  /**
   * Get audit log for secrets
   */
  async getAuditLog(options: {
    secretKey?: string;
    limit?: number;
    offset?: number;
  } = {}): Promise<SecretAuditEntry[]> {
    const logs = await this.prisma.platformSecretsAudit.findMany({
      where: options.secretKey ? { secretKey: options.secretKey } : undefined,
      orderBy: { createdAt: 'desc' },
      take: options.limit || 100,
      skip: options.offset || 0,
    });

    return logs.map((log) => ({
      action: log.action as SecretAuditEntry['action'],
      secretKey: log.secretKey,
      actorId: log.actorId || undefined,
      actorType: log.actorType as SecretAuditEntry['actorType'],
      ipAddress: log.ipAddress || undefined,
      metadata: log.metadata as Record<string, unknown> | undefined,
      createdAt: log.createdAt,
    }));
  }

  /**
   * Log an audit entry
   */
  private async logAudit(entry: {
    action: SecretAuditEntry['action'];
    secretKey: string;
    actorId?: string;
    actorType: SecretAuditEntry['actorType'];
    ipAddress?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    try {
      // Find the secret ID if it exists
      const secret = await this.prisma.platformSecrets.findFirst({
        where: { key: entry.secretKey },
        select: { id: true },
      });

      await this.prisma.platformSecretsAudit.create({
        data: {
          secretId: secret?.id,
          secretKey: entry.secretKey,
          action: entry.action,
          actorId: entry.actorId,
          actorType: entry.actorType,
          ipAddress: entry.ipAddress,
          metadata: (entry.metadata || {}) as any,
        },
      });
    } catch (error) {
      // Don't fail the main operation if audit logging fails
      this.logger.error('Failed to log audit entry', error);
    }
  }

  /**
   * Validate secret key format
   */
  private validateKey(key: string): void {
    if (!key || key.trim().length === 0) {
      throw new BadRequestException('Secret key cannot be empty');
    }
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) {
      throw new BadRequestException(
        'Secret key must be uppercase with underscores (e.g., GROQ_API_KEY)'
      );
    }
    if (key.length > 100) {
      throw new BadRequestException('Secret key cannot exceed 100 characters');
    }
  }
}
