/**
 * Saudi Phone Validation Mock API Routes
 *
 * Endpoints:
 *   GET /verify?phone=...&nationalId=...  — Phone verification
 *
 * Test data keyed by nationalId — see data/saudi-phone-responses.ts
 */

import { Router, Request, Response } from 'express';
import {
  generatePhoneVerifyResponse,
} from '../data/saudi-phone-responses.js';

const router: ReturnType<typeof Router> = Router();

// Middleware to validate API key (query param or header)
function validateApiKey(req: Request, res: Response, next: Function) {
  const apiKey = req.query.key || req.headers['x-api-key'] || req.headers['authorization'];

  if (!apiKey) {
    return res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'API key is required. Provide ?key=, x-api-key, or authorization header.',
      code: 'AUTH_REQUIRED',
    });
  }

  next();
}

// Middleware to simulate network latency (100-300ms — phone APIs are fast)
async function simulateLatency(req: Request, res: Response, next: Function) {
  const delay = 100 + Math.random() * 200;
  await new Promise(resolve => setTimeout(resolve, delay));
  next();
}

// Apply middleware
router.use(validateApiKey);
router.use(simulateLatency);

/**
 * GET /verify — Phone Verification
 *
 * Query params:
 *   phone (required) — Phone number in any format
 *   nationalId (optional) — National ID to check ownership match
 */
router.get('/verify', (req: Request, res: Response) => {
  const phone = req.query.phone as string;
  const nationalId = req.query.nationalId as string | undefined;

  if (!phone) {
    return res.status(400).json({
      error: 'MISSING_FIELD',
      message: 'phone query parameter is required',
      code: 'VALIDATION_ERROR',
    });
  }

  console.log(`[Mock Saudi Phone] GET /verify phone=${phone} nationalId=${nationalId || 'N/A'}`);

  return res.status(200).json(generatePhoneVerifyResponse(phone, nationalId));
});

/**
 * GET / — Provider info & test patterns
 */
router.get('/', (req: Request, res: Response) => {
  res.json({
    provider: 'saudi_phone',
    name: 'Mock Saudi Phone Validation',
    endpoints: [
      { path: '/verify', method: 'GET', description: 'Phone Verification — validity, carrier, ownership match' },
    ],
    testPatterns: {
      validMatch: 'NID 1000000001 + any phone (valid, matches)',
      mismatch: 'NID 1000000009 + any phone (valid, does NOT match)',
      invalid: 'NID 1000000010 (invalid phone)',
    },
  });
});

export default router;
