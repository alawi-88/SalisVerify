import { Injectable, Logger, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import * as crypto from 'crypto';
import Vault from 'node-vault';

@Injectable()
export class VaultCredentialService implements OnModuleInit {
  private vault: Vault.client;
  private vaultAvailable = false;
  private readonly logger = new Logger(VaultCredentialService.name);
  private readonly algorithm = 'aes-256-gcm';

  async onModuleInit() {
    const endpoint = process.env.VAULT_ADDR || 'http://localhost:8200';
    const token = process.env.VAULT_TOKEN || 'dev-token';

    this.vault = Vault({ endpoint, token });

    try {
      await this.vault.health();
      this.vaultAvailable = true;
      this.logger.log(`Connected to Vault at ${endpoint}`);
    } catch (e) {
      this.vaultAvailable = false;
      this.logger.warn(`Vault not available at ${endpoint} — credential storage will fail until Vault is reachable`);
    }
  }

  private ensureVaultAvailable(): void {
    if (!this.vaultAvailable) {
      throw new ServiceUnavailableException(
        'Credential vault is not available. Please try again later or contact support.'
      );
    }
  }

  async storeCredentials(tenantId: string, providerId: string, credentials: Record<string, string>): Promise<void> {
    this.ensureVaultAvailable();

    const kek = await this.getTenantKek(tenantId);
    const dek = crypto.randomBytes(32);
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(this.algorithm, dek, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(credentials), 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    // Encrypt DEK with KEK
    const dekIv = crypto.randomBytes(16);
    const dekCipher = crypto.createCipheriv(this.algorithm, kek, dekIv);
    const encryptedDek = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
    const dekAuthTag = dekCipher.getAuthTag();
    await this.vault.write(`secret/data/tenants/${tenantId}/providers/${providerId}`, {
      data: {
        encryptedData: Buffer.concat([iv, authTag, encrypted]).toString('base64'),
        encryptedDek: Buffer.concat([dekIv, dekAuthTag, encryptedDek]).toString('base64'),
        createdAt: new Date().toISOString(),
      }
    });
  }

  async getCredentials(tenantId: string, providerId: string): Promise<Record<string, string>> {
    this.ensureVaultAvailable();

    const kek = await this.getTenantKek(tenantId);
    const result = await this.vault.read(`secret/data/tenants/${tenantId}/providers/${providerId}`);
    const stored = result.data.data;
    // Decrypt DEK then credentials
    const dekBuffer = Buffer.from(stored.encryptedDek, 'base64');
    const dekIv = dekBuffer.subarray(0, 16);
    const dekAuthTag = dekBuffer.subarray(16, 32);
    const encDekData = dekBuffer.subarray(32);
    const dekDecipher = crypto.createDecipheriv(this.algorithm, kek, dekIv);
    dekDecipher.setAuthTag(dekAuthTag);
    const dek = Buffer.concat([dekDecipher.update(encDekData), dekDecipher.final()]);
    const credBuffer = Buffer.from(stored.encryptedData, 'base64');
    const credIv = credBuffer.subarray(0, 16);
    const credAuthTag = credBuffer.subarray(16, 32);
    const encCredData = credBuffer.subarray(32);
    const credDecipher = crypto.createDecipheriv(this.algorithm, dek, credIv);
    credDecipher.setAuthTag(credAuthTag);
    return JSON.parse(Buffer.concat([credDecipher.update(encCredData), credDecipher.final()]).toString('utf8'));
  }

  private async getTenantKek(tenantId: string): Promise<Buffer> {
    const kekPath = `secret/data/tenants/${tenantId}/kek`;
    try {
      const result = await this.vault.read(kekPath);
      if (result?.data?.data?.key) return Buffer.from(result.data.data.key, 'base64');
    } catch {}
    const kek = crypto.randomBytes(32);
    await this.vault.write(kekPath, { data: { key: kek.toString('base64'), createdAt: new Date().toISOString() } });
    return kek;
  }

  isAvailable(): boolean {
    return this.vaultAvailable;
  }
}
