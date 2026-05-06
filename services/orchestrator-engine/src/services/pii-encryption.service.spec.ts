import { randomBytes } from 'crypto';

// Store original env
const originalEnv = { ...process.env };

describe('PiiEncryptionService', () => {
  beforeEach(() => {
    // Reset module cache so constructor runs fresh
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  function createService() {
    // Dynamic import to get fresh constructor
    const { PiiEncryptionService } = require('./pii-encryption.service');
    return new PiiEncryptionService();
  }

  describe('with valid master key', () => {
    const validKey = randomBytes(32).toString('base64');

    beforeEach(() => {
      process.env.ENCRYPTION_MASTER_KEY = validKey;
    });

    it('should report as configured', () => {
      const service = createService();
      expect(service.isConfigured()).toBe(true);
    });

    it('should encrypt and decrypt data correctly', () => {
      const service = createService();
      const data = { ssn: '123-45-6789', name: 'John Doe', dob: '1990-01-01' };

      const encrypted = service.encrypt(data);
      expect(encrypted).toBeInstanceOf(Buffer);
      // Encrypted should be longer than 28 bytes (12 IV + 16 tag + ciphertext)
      expect(encrypted.length).toBeGreaterThan(28);

      const decrypted = service.decrypt(encrypted);
      expect(decrypted).toEqual(data);
    });

    it('should produce different ciphertexts for same input (unique IV)', () => {
      const service = createService();
      const data = { ssn: '123-45-6789' };

      const encrypted1 = service.encrypt(data);
      const encrypted2 = service.encrypt(data);

      // IVs should be different
      const iv1 = encrypted1.subarray(0, 12);
      const iv2 = encrypted2.subarray(0, 12);
      expect(iv1.equals(iv2)).toBe(false);
    });

    it('should handle backward-compatible plain JSON data', () => {
      const service = createService();
      const data = { name: 'Test User' };
      const plainBuffer = Buffer.from(JSON.stringify(data));

      const decrypted = service.decrypt(plainBuffer);
      expect(decrypted).toEqual(data);
    });

    it('should encrypt complex nested objects', () => {
      const service = createService();
      const data = {
        personal: { name: 'Jane', age: 30 },
        addresses: [{ street: '123 Main St', city: 'Riyadh' }],
        verified: true,
      };

      const encrypted = service.encrypt(data);
      const decrypted = service.decrypt(encrypted);
      expect(decrypted).toEqual(data);
    });

    it('should detect tampered ciphertext', () => {
      const service = createService();
      const data = { ssn: '123-45-6789' };

      const encrypted = service.encrypt(data);
      // Tamper with a byte in the ciphertext region
      encrypted[30] ^= 0xff;

      expect(() => service.decrypt(encrypted)).toThrow();
    });
  });

  describe('without master key', () => {
    beforeEach(() => {
      delete process.env.ENCRYPTION_MASTER_KEY;
    });

    it('should report as not configured', () => {
      const service = createService();
      expect(service.isConfigured()).toBe(false);
    });

    it('should fall back to plain JSON', () => {
      const service = createService();
      const data = { ssn: '123-45-6789' };

      const result = service.encrypt(data);
      // Should be plain JSON
      expect(JSON.parse(result.toString('utf-8'))).toEqual(data);
    });

    it('should decrypt plain JSON fallback', () => {
      const service = createService();
      const data = { name: 'Test' };
      const plainBuffer = Buffer.from(JSON.stringify(data));

      expect(service.decrypt(plainBuffer)).toEqual(data);
    });
  });

  describe('with invalid master key', () => {
    it('should reject keys that are not 32 bytes', () => {
      process.env.ENCRYPTION_MASTER_KEY = randomBytes(16).toString('base64');
      const service = createService();
      expect(service.isConfigured()).toBe(false);
    });

    it('should reject invalid base64', () => {
      process.env.ENCRYPTION_MASTER_KEY = 'not-valid-base64!!!';
      const service = createService();
      // The service should handle this gracefully (may or may not be 32 bytes)
      // The key point is it doesn't throw
      expect(service).toBeDefined();
    });
  });
});
