/**
 * Saudi Commercial Registry (CR) Mock API Routes
 *
 * Endpoints:
 *   GET /verify/:crNumber  — Full CR verification
 *   GET /ubos/:crNumber    — UBO (Ultimate Beneficial Owner) lookup
 *
 * CR Number Patterns (first 4 digits):
 *   0000xxxxxx → Not Found (404)
 *   9999xxxxxx → Expired
 *   8888xxxxxx → Cancelled
 *   7777xxxxxx → Under Review
 *   Others     → Active
 */

import { Router, Request, Response } from 'express';
import {
  getCRResponseType,
  generateCRVerifyResponse,
  generateExpiredCRVerifyResponse,
  generateCancelledCRVerifyResponse,
  generateUnderReviewCRVerifyResponse,
  generateCRUBOResponse,
  generateNotFoundError,
} from '../data/saudi-cr-responses.js';

const router: ReturnType<typeof Router> = Router();

// Middleware to validate API key
function validateApiKey(req: Request, res: Response, next: Function) {
  const apiKey = req.headers['x-api-key'] || req.headers['authorization'] || req.headers['apikey'];

  if (!apiKey) {
    return res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'API key is required. Provide x-api-key, authorization, or apiKey header.',
      code: 'AUTH_REQUIRED',
    });
  }

  next();
}

// Middleware to simulate network latency (200-500ms)
async function simulateLatency(req: Request, res: Response, next: Function) {
  const delay = 200 + Math.random() * 300;
  await new Promise(resolve => setTimeout(resolve, delay));
  next();
}

// Helper to validate CR number format (10 digits)
function validateCRNumber(crNumber: string, res: Response): boolean {
  if (!/^\d{10}$/.test(crNumber)) {
    res.status(400).json({
      error: 'INVALID_CR_FORMAT',
      message: 'CR number must be exactly 10 digits',
      code: 'VALIDATION_ERROR',
    });
    return false;
  }
  return true;
}

// Apply middleware
router.use(validateApiKey);
router.use(simulateLatency);

/**
 * GET /verify/:crNumber — CR Verification
 *
 * Returns full company information including status, capital, contact info.
 */
router.get('/verify/:crNumber', (req: Request, res: Response) => {
  const { crNumber } = req.params;

  if (!validateCRNumber(crNumber, res)) return;

  const responseType = getCRResponseType(crNumber);
  console.log(`[Mock Saudi CR] GET /verify/${crNumber} -> ${responseType}`);

  switch (responseType) {
    case 'not_found':
      return res.status(404).json(generateNotFoundError(crNumber));
    case 'expired':
      return res.status(200).json(generateExpiredCRVerifyResponse(crNumber));
    case 'cancelled':
      return res.status(200).json(generateCancelledCRVerifyResponse(crNumber));
    case 'under_review':
      return res.status(200).json(generateUnderReviewCRVerifyResponse(crNumber));
    default:
      return res.status(200).json(generateCRVerifyResponse(crNumber));
  }
});

/**
 * GET /ubos/:crNumber — UBO Lookup
 *
 * Returns list of Ultimate Beneficial Owners with national IDs, ownership %, roles.
 */
router.get('/ubos/:crNumber', (req: Request, res: Response) => {
  const { crNumber } = req.params;

  if (!validateCRNumber(crNumber, res)) return;

  const responseType = getCRResponseType(crNumber);
  console.log(`[Mock Saudi CR] GET /ubos/${crNumber} -> ${responseType}`);

  if (responseType === 'not_found') {
    return res.status(404).json(generateNotFoundError(crNumber));
  }

  return res.status(200).json(generateCRUBOResponse(crNumber));
});

/**
 * GET / — Provider info & test patterns
 */
router.get('/', (req: Request, res: Response) => {
  res.json({
    provider: 'saudi_cr',
    name: 'Mock Saudi Commercial Registry',
    endpoints: [
      { path: '/verify/:crNumber', method: 'GET', description: 'CR Verification — company info, status, capital, contact' },
      { path: '/ubos/:crNumber', method: 'GET', description: 'UBO Lookup — beneficial owners with national IDs' },
    ],
    testPatterns: {
      happyPath: '7010000001 (Active, 500K, NID 1000000001)',
      expired: '9999000002 (Expired)',
      cancelled: '8888000003 (Cancelled)',
      lowCapital: '7010000004 (Active, 5K)',
      notFound: '0000000011 (404)',
      premium: '7010000012 (Active, 10M)',
    },
  });
});

export default router;
