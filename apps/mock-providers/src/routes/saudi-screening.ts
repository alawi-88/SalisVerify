/**
 * Saudi Screening (Sanctions/PEP/Adverse Media) Mock API Routes
 *
 * Endpoints:
 *   POST /check  — Sanctions, PEP, and adverse media screening
 *
 * Test data keyed by nationalId — see data/saudi-screening-responses.ts
 */

import { Router, Request, Response } from 'express';
import {
  generateScreeningResponse,
} from '../data/saudi-screening-responses.js';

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

// Middleware to simulate network latency (500-1000ms — screening APIs are slow)
async function simulateLatency(req: Request, res: Response, next: Function) {
  const delay = 500 + Math.random() * 500;
  await new Promise(resolve => setTimeout(resolve, delay));
  next();
}

// Apply middleware
router.use(validateApiKey);
router.use(simulateLatency);

/**
 * POST /check — Sanctions/PEP/Adverse Media Screening
 *
 * Body: { fullName: string, nationalId: string, dateOfBirth?: string, nationality?: string }
 * Returns screening results for sanctions lists, PEP status, and adverse media.
 */
router.post('/check', (req: Request, res: Response) => {
  const { fullName, nationalId, dateOfBirth, nationality } = req.body;

  if (!nationalId) {
    return res.status(400).json({
      error: 'MISSING_FIELD',
      message: 'nationalId is required in request body',
      code: 'VALIDATION_ERROR',
    });
  }

  // Validate national ID format
  if (!/^1\d{9}$/.test(nationalId)) {
    return res.status(400).json({
      error: 'INVALID_NATIONAL_ID',
      message: 'National ID must be 10 digits starting with 1',
      code: 'VALIDATION_ERROR',
    });
  }

  console.log(`[Mock Saudi Screening] POST /check nationalId=${nationalId} fullName=${fullName || 'N/A'}`);

  return res.status(200).json(generateScreeningResponse(nationalId, fullName));
});

/**
 * GET / — Provider info & test patterns
 */
router.get('/', (req: Request, res: Response) => {
  res.json({
    provider: 'saudi_screening',
    name: 'Mock Saudi Screening (Sanctions/PEP/Adverse Media)',
    endpoints: [
      { path: '/check', method: 'POST', description: 'Full screening — sanctions, PEP, adverse media' },
    ],
    testPatterns: {
      clean: 'NID 1000000001 (no hits)',
      sanctionsHit: 'NID 1000000006 (OFAC SDN + UN Consolidated)',
      pepHit: 'NID 1000000007 (Deputy Minister of Commerce)',
      adverseMedia: 'NID 1000000008 (financial investigation)',
      multipleHits: 'NID 1000000010 (PEP + adverse media)',
    },
  });
});

export default router;
