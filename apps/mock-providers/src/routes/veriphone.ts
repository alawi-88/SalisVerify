import { Router, Request, Response } from 'express';
import {
  getPhoneResponseType,
  generateVeriphoneResponse,
  generateErrorResponse,
} from '../data/veriphone-responses.js';

const router: ReturnType<typeof Router> = Router();

// Middleware to validate API key (query param or header)
function validateApiKey(req: Request, res: Response, next: Function) {
  const apiKey =
    req.query.key ||
    req.headers['x-api-key'] ||
    req.headers['authorization'];

  if (!apiKey) {
    return res.status(401).json(
      generateErrorResponse(
        'UNAUTHORIZED',
        'API key is required. Provide ?key=xxx or x-api-key header.'
      )
    );
  }

  // For mock, any non-empty API key works
  next();
}

// Middleware to simulate network latency
async function simulateLatency(req: Request, res: Response, next: Function) {
  const delay = 100 + Math.random() * 200; // 100-300ms (faster than Wathiq)
  await new Promise((resolve) => setTimeout(resolve, delay));
  next();
}

// Apply middleware to all routes
router.use(validateApiKey);
router.use(simulateLatency);

/**
 * GET /v2/verify - Phone Number Verification
 *
 * Query params:
 *   - phone: The phone number to verify (required)
 *   - default_country: ISO 3166-1 alpha-2 country code (optional, default: SA)
 *
 * Response:
 *   - phone_valid: boolean
 *   - phone_type: 'mobile' | 'landline' | 'voip' | 'unknown'
 *   - country: string
 *   - country_code: string (ISO 3166-1 alpha-2)
 *   - country_prefix: string (dialing code)
 *   - carrier: string | null
 *   - e164: string (normalized format)
 *   - international_number: string
 *   - local_number: string
 *
 * Phone Number Patterns for Testing:
 *   - Numbers starting with 0000 or +9660000: Invalid phone
 *   - Numbers starting with 9999 or +9669999: Landline type
 *   - Numbers starting with 8888 or +9668888: VOIP type
 *   - Any other: Valid mobile phone
 *
 * Examples:
 *   - +966508665562 -> Valid mobile (STC)
 *   - 0508665562 -> Valid mobile (STC)
 *   - +9660000123456 -> Invalid
 *   - +9669999123456 -> Landline
 *   - +9668888123456 -> VOIP
 */
router.get('/v2/verify', (req: Request, res: Response) => {
  const phone = req.query.phone as string;
  const defaultCountry = (req.query.default_country as string) || 'SA';

  // Validate required phone parameter
  if (!phone) {
    return res.status(400).json(
      generateErrorResponse(
        'MISSING_PHONE',
        'Phone number is required. Provide ?phone=xxx'
      )
    );
  }

  // Log the request
  const responseType = getPhoneResponseType(phone);
  console.log(
    `[Mock Veriphone] GET /v2/verify?phone=${phone}&default_country=${defaultCountry} -> ${responseType}`
  );

  // Generate and return response
  const response = generateVeriphoneResponse(phone);
  return res.status(200).json(response);
});

/**
 * GET / - Root endpoint with provider info
 */
router.get('/', (req: Request, res: Response) => {
  res.json({
    provider: 'Mock Veriphone',
    version: '2.0',
    description: 'Mock phone number validation API for testing',
    endpoints: [
      {
        path: '/v2/verify',
        method: 'GET',
        description: 'Verify a phone number',
        params: {
          phone: 'required - Phone number to verify',
          default_country: 'optional - ISO country code (default: SA)',
        },
      },
    ],
    testPatterns: {
      validMobile: 'Any normal number (e.g., +966508665562)',
      invalid: 'Starting with 0000 (e.g., +9660000123456)',
      landline: 'Starting with 9999 (e.g., +9669999123456)',
      voip: 'Starting with 8888 (e.g., +9668888123456)',
    },
    sampleRequest: '/v2/verify?phone=+966508665562&default_country=SA',
    sampleResponse: {
      phone_valid: true,
      phone_type: 'mobile',
      country: 'Saudi Arabia',
      country_code: 'SA',
      country_prefix: '966',
      carrier: 'STC',
      e164: '+966508665562',
      international_number: '+966 50 866 5562',
      local_number: '050 866 5562',
    },
  });
});

export default router;
