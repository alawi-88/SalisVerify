import { Router, Request, Response } from 'express';
import {
  getCRResponseType,
  generateFullInfoResponse,
  generateExpiredFullInfoResponse,
  generateCancelledFullInfoResponse,
  generateUnderReviewFullInfoResponse,
  generateInfoResponse,
  generateExpiredInfoResponse,
  generateCancelledInfoResponse,
  generateUnderReviewInfoResponse,
  generateStatusResponse,
  generateExpiredStatusResponse,
  generateCancelledStatusResponse,
  generateUnderReviewStatusResponse,
  generateOwnersResponse,
  generateManagersResponse,
  generateNotFoundError,
} from '../data/wathiq-responses.js';

const router: ReturnType<typeof Router> = Router();

// Middleware to validate API key
function validateApiKey(req: Request, res: Response, next: Function) {
  const apiKey = req.headers['x-api-key'] || req.headers['authorization'] || req.headers['apikey'];

  if (!apiKey) {
    return res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'API key is required. Provide x-api-key or apiKey header.',
      code: 'AUTH_REQUIRED',
    });
  }

  // For mock, any non-empty API key works
  next();
}

// Middleware to simulate network latency
async function simulateLatency(req: Request, res: Response, next: Function) {
  const delay = 200 + Math.random() * 300; // 200-500ms
  await new Promise(resolve => setTimeout(resolve, delay));
  next();
}

// Helper to validate CR number format
function validateCRNumber(id: string, res: Response): boolean {
  if (!/^\d{10}$/.test(id)) {
    res.status(400).json({
      error: 'INVALID_CR_FORMAT',
      message: 'CR number must be exactly 10 digits',
      code: 'VALIDATION_ERROR',
    });
    return false;
  }
  return true;
}

// Apply middleware to all routes
router.use(validateApiKey);
router.use(simulateLatency);

/**
 * GET /info/:id - Basic CR Information
 *
 * Returns: { crNationalNumber, name, status: { id, name }, crNumber }
 *
 * CR Number Patterns:
 * - 0000xxxxxx: Not Found (404)
 * - 9999xxxxxx: Expired CR
 * - 8888xxxxxx: Cancelled CR
 * - 7777xxxxxx: Under Review CR
 * - Any other: Active CR (success)
 */
router.get('/info/:id', (req: Request, res: Response) => {
  const { id } = req.params;

  if (!validateCRNumber(id, res)) return;

  const responseType = getCRResponseType(id);
  console.log(`[Mock Wathiq] GET /info/${id} -> ${responseType}`);

  switch (responseType) {
    case 'not_found':
      return res.status(404).json(generateNotFoundError(id));
    case 'expired':
      return res.status(200).json(generateExpiredInfoResponse(id));
    case 'cancelled':
      return res.status(200).json(generateCancelledInfoResponse(id));
    case 'under_review':
      return res.status(200).json(generateUnderReviewInfoResponse(id));
    default:
      return res.status(200).json(generateInfoResponse(id));
  }
});

/**
 * GET /fullinfo/:id - Full CR Details
 *
 * Returns: { crNationalNumber, name, crCapital, status: { id, name },
 *            contactInfo: { mobileNo, phoneNo, email }, parties: [...] }
 */
router.get('/fullinfo/:id', (req: Request, res: Response) => {
  const { id } = req.params;

  if (!validateCRNumber(id, res)) return;

  const responseType = getCRResponseType(id);
  console.log(`[Mock Wathiq] GET /fullinfo/${id} -> ${responseType}`);

  switch (responseType) {
    case 'not_found':
      return res.status(404).json(generateNotFoundError(id));
    case 'expired':
      return res.status(200).json(generateExpiredFullInfoResponse(id));
    case 'cancelled':
      return res.status(200).json(generateCancelledFullInfoResponse(id));
    case 'under_review':
      return res.status(200).json(generateUnderReviewFullInfoResponse(id));
    default:
      return res.status(200).json(generateFullInfoResponse(id));
  }
});

/**
 * GET /status/:id - CR Status Only
 *
 * Returns: { id, name } (just the status object, not wrapped)
 */
router.get('/status/:id', (req: Request, res: Response) => {
  const { id } = req.params;

  if (!validateCRNumber(id, res)) return;

  const responseType = getCRResponseType(id);
  console.log(`[Mock Wathiq] GET /status/${id} -> ${responseType}`);

  if (responseType === 'not_found') {
    return res.status(404).json(generateNotFoundError(id));
  }

  // Return just the status object (not wrapped)
  switch (responseType) {
    case 'expired':
      return res.status(200).json(generateExpiredStatusResponse());
    case 'cancelled':
      return res.status(200).json(generateCancelledStatusResponse());
    case 'under_review':
      return res.status(200).json(generateUnderReviewStatusResponse());
    default:
      return res.status(200).json(generateStatusResponse());
  }
});

/**
 * GET /owners/:id - CR Owners/Partners
 *
 * Returns: Array directly [{ name, identity: { id } }]
 */
router.get('/owners/:id', (req: Request, res: Response) => {
  const { id } = req.params;

  if (!validateCRNumber(id, res)) return;

  const responseType = getCRResponseType(id);
  console.log(`[Mock Wathiq] GET /owners/${id} -> ${responseType}`);

  if (responseType === 'not_found') {
    return res.status(404).json(generateNotFoundError(id));
  }

  // Return array directly
  return res.status(200).json(generateOwnersResponse(id));
});

/**
 * GET /managers/:id - CR Managers/Directors
 *
 * Returns: Array directly [{ name }]
 */
router.get('/managers/:id', (req: Request, res: Response) => {
  const { id } = req.params;

  if (!validateCRNumber(id, res)) return;

  const responseType = getCRResponseType(id);
  console.log(`[Mock Wathiq] GET /managers/${id} -> ${responseType}`);

  if (responseType === 'not_found') {
    return res.status(404).json(generateNotFoundError(id));
  }

  // Return array directly
  return res.status(200).json(generateManagersResponse(id));
});

export default router;
