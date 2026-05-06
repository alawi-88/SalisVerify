import { Injectable, Logger } from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

/**
 * AES-256-GCM envelope encryption for PII data at rest.
 *
 * Uses the ENCRYPTION_MASTER_KEY env var as the master key.
 * Each encryption operation uses a unique IV (initialization vector).
 * The output format is: IV (12 bytes) + Auth Tag (16 bytes) + Ciphertext.
 *
 * In production, this should be enhanced to use tenant-specific DEKs
 * (data encryption keys) retrieved from Vault, with the master key
 * used only to wrap/unwrap DEKs.
 */
@Injectable()
export class PiiEncryptionService {
  private readonly logger = new Logger(PiiEncryptionService.name);
  private masterKey: Buffer | null = null;

  constructor() {
    const keyEnv = process.env.ENCRYPTION_MASTER_KEY;
    if (keyEnv) {
      try {
        this.masterKey = Buffer.from(keyEnv, 'base64');
        if (this.masterKey.length !== 32) {
          this.logger.error(
            `ENCRYPTION_MASTER_KEY must be 32 bytes (got ${this.masterKey.length}). ` +
            'Generate with: openssl rand -base64 32',
          );
          this.masterKey = null;
        }
      } catch {
        this.logger.error('ENCRYPTION_MASTER_KEY is not valid base64');
        this.masterKey = null;
      }
    } else {
      this.logger.warn('ENCRYPTION_MASTER_KEY not set — PII will NOT be encrypted at rest');
    }
  }

  /**
   * Encrypt a JSON-serializable object using AES-256-GCM.
   * Returns the encrypted data as a Buffer (IV + AuthTag + Ciphertext).
   *
   * If the master key is not configured, falls back to plain JSON encoding
   * (with a warning log) so the service doesn't break in development.
   */
  encrypt(data: Record<string, unknown>): Buffer {
    const plaintext = JSON.stringify(data);

    if (!this.masterKey) {
      // Fallback: store as plain JSON (development mode)
      return Buffer.from(plaintext);
    }

    const iv = randomBytes(12); // 96-bit IV for GCM
    const cipher = createCipheriv('aes-256-gcm', this.masterKey, iv);

    const encrypted = Buffer.concat([
      cipher.update(plaintext, 'utf-8'),
      cipher.final(),
    ]);

    const authTag = cipher.getAuthTag(); // 16 bytes

    // Output: IV (12) + AuthTag (16) + Ciphertext
    return Buffer.concat([iv, authTag, encrypted]);
  }

  /**
   * Decrypt data previously encrypted with `encrypt()`.
   * Returns the parsed JSON object.
   *
   * Handles both encrypted format (IV + AuthTag + Ciphertext) and
   * plain JSON fallback for backward compatibility with unencrypted data.
   */
  decrypt(encryptedBuffer: Buffer): Record<string, unknown> {
    if (!this.masterKey) {
      // No key configured — assume plain JSON
      return JSON.parse(encryptedBuffer.toString('utf-8'));
    }

    // Check if this is plain JSON (backward compatibility with unencrypted data)
    const str = encryptedBuffer.toString('utf-8');
    if (str.startsWith('{') || str.startsWith('[')) {
      try {
        return JSON.parse(str);
      } catch {
        // Not valid JSON, proceed with decryption
      }
    }

    if (encryptedBuffer.length < 28) {
      // Too short for IV (12) + AuthTag (16), treat as plain text
      return JSON.parse(str);
    }

    const iv = encryptedBuffer.subarray(0, 12);
    const authTag = encryptedBuffer.subarray(12, 28);
    const ciphertext = encryptedBuffer.subarray(28);

    const decipher = createDecipheriv('aes-256-gcm', this.masterKey, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    return JSON.parse(decrypted.toString('utf-8'));
  }

  /**
   * Check if encryption is properly configured.
   */
  isConfigured(): boolean {
    return this.masterKey !== null;
  }
}
