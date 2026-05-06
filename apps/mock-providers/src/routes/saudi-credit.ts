/**
 * Saudi Credit Bureau Mock API Routes
 *
 * Endpoints:
 *   POST /report  — Credit report by national ID
 *
 * Test national IDs: see data/saudi-credit-responses.ts
 */

import { Router, Request, Response } from 'express';
import {
  generateCreditReport,
} from '../data/saudi-credit-responses.js';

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

// Middleware to simulate network latency (300-700ms — credit bureaus are slower)
async function simulateLatency(req: Request, res: Response, next: Function) {
  const delay = 300 + Math.random() * 400;
  await new Promise(resolve => setTimeout(resolve, delay));
  next();
}

// Validate national ID format (10 digits starting with 1)
function validateNationalId(nationalId: string, res: Response): boolean {
  if (!/^1\d{9}$/.test(nationalId)) {
    res.status(400).json({
      error: 'INVALID_NATIONAL_ID',
      message: 'National ID must be 10 digits starting with 1',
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
 * POST /report — Credit Report
 *
 * Body: { nationalId: string }
 * Returns credit score, risk grade, exposure, delinquencies, defaults.
 */
router.post('/report', (req: Request, res: Response) => {
  const { nationalId } = req.body;

  if (!nationalId) {
    return res.status(400).json({
      error: 'MISSING_FIELD',
      message: 'nationalId is required in request body',
      code: 'VALIDATION_ERROR',
    });
  }

  if (!validateNationalId(nationalId, res)) return;

  console.log(`[Mock Saudi Credit] POST /report nationalId=${nationalId}`);

  return res.status(200).json(generateCreditReport(nationalId));
});

/**
 * GET / — Provider info & test patterns
 */
router.get('/', (req: Request, res: Response) => {
  res.json({
    provider: 'saudi_credit',
    name: 'Mock Saudi Credit Bureau',
    endpoints: [
      { path: '/report', method: 'POST', description: 'Credit Report — score, grade, defaults, delinquencies' },
    ],
    testPatterns: {
      happyPath: 'NID 1000000001 (Score 780, Grade A)',
      creditReject: 'NID 1000000005 (Score 420, Grade F, 2 defaults)',
      multipleIssues: 'NID 1000000010 (Score 450, Grade E, 1 default)',
      premium: 'NID 1000000012 (Score 820, Grade A)',
    },
  });
});

export default router;
