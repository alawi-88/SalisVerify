import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  BadRequestException,
  Headers,
  UseGuards,
} from '@nestjs/common';
import { PlatformSecretsService, PLATFORM_SECRET_KEYS } from '../services/platform-secrets.service';
import { AdminGuard } from '../guards/admin.guard';

/**
 * Platform Secrets Controller
 *
 * Admin-only endpoints for managing platform-level API keys.
 * All endpoints require admin authentication via JWT with admin role.
 *
 * Security:
 * - Secret values are NEVER returned in responses
 * - All operations are audit logged
 * - IP addresses captured for audit trail
 */

interface SetSecretDto {
  key: string;
  value: string;
  description?: string;
  category?: string;
}

interface SecretStatusResponse {
  key: string;
  description?: string;
  category: string;
  isConfigured: boolean;
  lastUpdated?: string;
}

@Controller('admin/secrets')
@UseGuards(AdminGuard)
export class PlatformSecretsController {
  constructor(private readonly secretsService: PlatformSecretsService) {}

  /**
   * List all platform secrets (metadata only, no values)
   * GET /admin/secrets
   */
  @Get()
  async listSecrets(): Promise<{
    secrets: SecretStatusResponse[];
    knownKeys: typeof PLATFORM_SECRET_KEYS;
  }> {
    const secrets = await this.secretsService.listSecrets();

    return {
      secrets: secrets.map((s) => ({
        key: s.key,
        description: s.description,
        category: s.category,
        isConfigured: s.isConfigured,
        lastUpdated: s.updatedAt.getTime() > 0 ? s.updatedAt.toISOString() : undefined,
      })),
      knownKeys: PLATFORM_SECRET_KEYS,
    };
  }

  /**
   * Check if specific secrets are configured
   * GET /admin/secrets/status?keys=GROQ_API_KEY,ANTHROPIC_API_KEY
   */
  @Get('status')
  async checkStatus(
    @Query('keys') keysParam: string
  ): Promise<Record<string, boolean>> {
    const keys = keysParam?.split(',').map((k) => k.trim()).filter(Boolean) || [];

    if (keys.length === 0) {
      // Return status for all known keys
      const allKeys = Object.keys(PLATFORM_SECRET_KEYS);
      const result: Record<string, boolean> = {};
      for (const key of allKeys) {
        result[key] = await this.secretsService.isConfigured(key);
      }
      return result;
    }

    const result: Record<string, boolean> = {};
    for (const key of keys) {
      result[key] = await this.secretsService.isConfigured(key);
    }
    return result;
  }

  /**
   * Set a secret (create or update)
   * POST /admin/secrets
   *
   * Body: { key: "GROQ_API_KEY", value: "gsk_xxx..." }
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  async setSecret(
    @Body() dto: SetSecretDto,
    @Headers('x-admin-id') adminId?: string,
    @Headers('x-forwarded-for') forwardedFor?: string,
    @Headers('x-real-ip') realIp?: string
  ): Promise<{ success: boolean; message: string }> {
    if (!dto.key) {
      throw new BadRequestException('Secret key is required');
    }
    if (!dto.value) {
      throw new BadRequestException('Secret value is required');
    }

    // Validate that it's a known secret key or has proper format
    const isKnown = dto.key in PLATFORM_SECRET_KEYS;
    if (!isKnown && !dto.description) {
      throw new BadRequestException(
        'Description is required for custom secret keys'
      );
    }

    const ipAddress = forwardedFor?.split(',')[0]?.trim() || realIp || undefined;

    await this.secretsService.setSecret(dto.key, dto.value, {
      description: dto.description,
      category: dto.category,
      actorId: adminId,
      ipAddress,
    });

    return {
      success: true,
      message: `Secret ${dto.key} has been configured successfully`,
    };
  }

  /**
   * Delete a secret
   * DELETE /admin/secrets/:key
   */
  @Delete(':key')
  @HttpCode(HttpStatus.OK)
  async deleteSecret(
    @Param('key') key: string,
    @Headers('x-admin-id') adminId?: string,
    @Headers('x-forwarded-for') forwardedFor?: string,
    @Headers('x-real-ip') realIp?: string
  ): Promise<{ success: boolean; message: string }> {
    const ipAddress = forwardedFor?.split(',')[0]?.trim() || realIp || undefined;

    await this.secretsService.deleteSecret(key, {
      actorId: adminId,
      ipAddress,
    });

    return {
      success: true,
      message: `Secret ${key} has been deleted`,
    };
  }

  /**
   * Get audit log
   * GET /admin/secrets/audit?secretKey=GROQ_API_KEY&limit=50
   */
  @Get('audit')
  async getAuditLog(
    @Query('secretKey') secretKey?: string,
    @Query('limit') limitStr?: string,
    @Query('offset') offsetStr?: string
  ): Promise<{
    entries: Array<{
      action: string;
      secretKey: string;
      actorType: string;
      ipAddress?: string;
      createdAt: string;
    }>;
    total: number;
  }> {
    const limit = limitStr ? parseInt(limitStr, 10) : 50;
    const offset = offsetStr ? parseInt(offsetStr, 10) : 0;

    const entries = await this.secretsService.getAuditLog({
      secretKey,
      limit,
      offset,
    });

    return {
      entries: entries.map((e) => ({
        action: e.action,
        secretKey: e.secretKey,
        actorType: e.actorType,
        ipAddress: e.ipAddress,
        createdAt: e.createdAt.toISOString(),
      })),
      /** @todo Replace with a proper COUNT(*) query for accurate pagination totals. */
      total: entries.length,
    };
  }

  /**
   * Test a secret (verify it works)
   * POST /admin/secrets/:key/test
   *
   * This will attempt to use the secret (e.g., make a test API call)
   */
  @Post(':key/test')
  @HttpCode(HttpStatus.OK)
  async testSecret(
    @Param('key') key: string,
    @Headers('x-admin-id') adminId?: string
  ): Promise<{
    success: boolean;
    message: string;
    details?: Record<string, unknown>;
  }> {
    const isConfigured = await this.secretsService.isConfigured(key);
    if (!isConfigured) {
      return {
        success: false,
        message: `Secret ${key} is not configured`,
      };
    }

    const secretValue = await this.secretsService.getSecret(key, {
      actorId: adminId,
      actorType: 'admin',
    });

    if (!secretValue) {
      return {
        success: false,
        message: `Failed to retrieve secret ${key}`,
      };
    }

    // Test based on key type
    switch (key) {
      case 'GROQ_API_KEY':
        return this.testGroqApiKey(secretValue);
      case 'ANTHROPIC_API_KEY':
        return this.testAnthropicApiKey(secretValue);
      default:
        return {
          success: true,
          message: `Secret ${key} is configured (no test available for this key type)`,
        };
    }
  }

  /**
   * Test Groq API key
   */
  private async testGroqApiKey(
    apiKey: string
  ): Promise<{ success: boolean; message: string; details?: Record<string, unknown> }> {
    try {
      // Make a simple API call to Groq to verify the key
      const response = await fetch('https://api.groq.com/openai/v1/models', {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        return {
          success: true,
          message: 'Groq API key is valid',
          details: {
            availableModels: data.data?.slice(0, 5).map((m: any) => m.id) || [],
          },
        };
      } else {
        const error = await response.text();
        return {
          success: false,
          message: `Groq API key is invalid: ${response.status}`,
          details: { error },
        };
      }
    } catch (error) {
      return {
        success: false,
        message: `Failed to test Groq API key: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Test Anthropic API key
   */
  private async testAnthropicApiKey(
    apiKey: string
  ): Promise<{ success: boolean; message: string; details?: Record<string, unknown> }> {
    try {
      // Make a minimal API call to Anthropic
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-3-haiku-20240307',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'Hi' }],
        }),
      });

      if (response.ok) {
        return {
          success: true,
          message: 'Anthropic API key is valid',
        };
      } else if (response.status === 401) {
        return {
          success: false,
          message: 'Anthropic API key is invalid',
        };
      } else {
        // Other errors (rate limit, etc.) still mean the key is valid
        return {
          success: true,
          message: 'Anthropic API key appears valid (received non-auth error)',
          details: { status: response.status },
        };
      }
    } catch (error) {
      return {
        success: false,
        message: `Failed to test Anthropic API key: ${(error as Error).message}`,
      };
    }
  }
}
