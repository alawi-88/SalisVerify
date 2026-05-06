import express from 'express';
import cors from 'cors';
import wathiqRoutes from './routes/wathiq.js';
import veriphoneRoutes from './routes/veriphone.js';
import saudiCrRoutes from './routes/saudi-cr.js';
import saudiCreditRoutes from './routes/saudi-credit.js';
import saudiPhoneRoutes from './routes/saudi-phone.js';
import saudiScreeningRoutes from './routes/saudi-screening.js';

const app = express();
const PORT = process.env.PORT || 3020;

// Middleware
app.use(cors());
app.use(express.json());

// Request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} -> ${res.statusCode} (${duration}ms)`);
  });
  next();
});

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'mock-providers',
    timestamp: new Date().toISOString(),
    providers: ['wathiq', 'veriphone', 'saudi_cr', 'saudi_credit', 'saudi_phone', 'saudi_screening'],
  });
});

// Provider info endpoint
app.get('/providers', (req, res) => {
  res.json({
    providers: [
      {
        code: 'wathiq',
        name: 'Mock Wathiq',
        description: 'Mock Saudi Commercial Registry (Wathiq) API',
        baseUrl: '/wathiq',
        endpoints: [
          { path: '/info/:id', method: 'GET', description: 'Basic CR Information' },
          { path: '/fullinfo/:id', method: 'GET', description: 'Full CR Details' },
          { path: '/status/:id', method: 'GET', description: 'CR Status Check' },
          { path: '/owners/:id', method: 'GET', description: 'CR Owners/Partners' },
          { path: '/managers/:id', method: 'GET', description: 'CR Managers List' },
        ],
        testPatterns: {
          success: 'Any 10-digit number (e.g., 7013995753)',
          notFound: 'Starting with 0000 (e.g., 0000123456)',
          expired: 'Starting with 9999 (e.g., 9999123456)',
          cancelled: 'Starting with 8888 (e.g., 8888123456)',
          underReview: 'Starting with 7777 (e.g., 7777123456)',
        },
      },
      {
        code: 'veriphone',
        name: 'Mock Veriphone',
        description: 'Mock phone number validation API',
        baseUrl: '/veriphone',
        endpoints: [
          { path: '/v2/verify', method: 'GET', description: 'Phone Number Verification' },
        ],
        testPatterns: {
          validMobile: 'Any normal number (e.g., +966508665562)',
          invalid: 'Starting with 0000 (e.g., +9660000123456)',
          landline: 'Starting with 9999 (e.g., +9669999123456)',
          voip: 'Starting with 8888 (e.g., +9668888123456)',
        },
      },
      {
        code: 'saudi_cr',
        name: 'Mock Saudi CR',
        description: 'Saudi Commercial Registry — verification and UBO lookup',
        baseUrl: '/saudi-cr',
        endpoints: [
          { path: '/verify/:crNumber', method: 'GET', description: 'CR Verification' },
          { path: '/ubos/:crNumber', method: 'GET', description: 'UBO Lookup' },
        ],
        testPatterns: {
          happyPath: '7010000001 (Active, 500K, NID 1000000001)',
          expired: '9999000002',
          cancelled: '8888000003',
          notFound: '0000000011',
        },
      },
      {
        code: 'saudi_credit',
        name: 'Mock Saudi Credit Bureau',
        description: 'Credit report — score, grade, defaults, delinquencies',
        baseUrl: '/saudi-credit',
        endpoints: [
          { path: '/report', method: 'POST', description: 'Credit Report' },
        ],
        testPatterns: {
          happyPath: 'NID 1000000001 (Score 780, A)',
          creditReject: 'NID 1000000005 (Score 420, F, 2 defaults)',
          premium: 'NID 1000000012 (Score 820, A)',
        },
      },
      {
        code: 'saudi_phone',
        name: 'Mock Saudi Phone',
        description: 'Phone validation — validity, carrier, ownership match',
        baseUrl: '/saudi-phone',
        endpoints: [
          { path: '/verify', method: 'GET', description: 'Phone Verification' },
        ],
        testPatterns: {
          validMatch: 'NID 1000000001 (valid, matches)',
          mismatch: 'NID 1000000009 (valid, wrong owner)',
          invalid: 'NID 1000000010 (invalid phone)',
        },
      },
      {
        code: 'saudi_screening',
        name: 'Mock Saudi Screening',
        description: 'Sanctions, PEP, and adverse media screening',
        baseUrl: '/saudi-screening',
        endpoints: [
          { path: '/check', method: 'POST', description: 'Full Screening' },
        ],
        testPatterns: {
          clean: 'NID 1000000001 (no hits)',
          sanctionsHit: 'NID 1000000006 (OFAC SDN)',
          pepHit: 'NID 1000000007 (Deputy Minister)',
          adverseMedia: 'NID 1000000008 (fraud investigation)',
          multipleHits: 'NID 1000000010 (PEP + media)',
        },
      },
    ],
  });
});

// Mount provider routes
app.use('/wathiq', wathiqRoutes);
app.use('/veriphone', veriphoneRoutes);
app.use('/saudi-cr', saudiCrRoutes);
app.use('/saudi-credit', saudiCreditRoutes);
app.use('/saudi-phone', saudiPhoneRoutes);
app.use('/saudi-screening', saudiScreeningRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: `Route ${req.method} ${req.path} not found`,
    availableProviders: ['/wathiq', '/veriphone', '/saudi-cr', '/saudi-credit', '/saudi-phone', '/saudi-screening'],
  });
});

// Error handler
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('[Error]', err);
  res.status(500).json({
    error: 'INTERNAL_ERROR',
    message: 'An internal server error occurred',
  });
});

// Start server
app.listen(PORT, () => {
  console.log('');
  console.log('='.repeat(60));
  console.log('  Mock Providers Server');
  console.log('='.repeat(60));
  console.log(`  Port: ${PORT}`);
  console.log(`  Health: http://localhost:${PORT}/health`);
  console.log(`  Providers: http://localhost:${PORT}/providers`);
  console.log('');
  console.log('  Available Mock Providers:');
  console.log(`  - Wathiq:      http://localhost:${PORT}/wathiq/fullinfo/:id`);
  console.log(`  - Veriphone:   http://localhost:${PORT}/veriphone/v2/verify?phone=xxx`);
  console.log(`  - Saudi CR:    http://localhost:${PORT}/saudi-cr/verify/:crNumber`);
  console.log(`  - Saudi Credit:http://localhost:${PORT}/saudi-credit/report`);
  console.log(`  - Saudi Phone: http://localhost:${PORT}/saudi-phone/verify?phone=xxx`);
  console.log(`  - Saudi Screen:http://localhost:${PORT}/saudi-screening/check`);
  console.log('');
  console.log('  KYB Lending Test Paths (12 scenarios):');
  console.log('  CR: 7010000001 + NID: 1000000001 → APPROVE (happy path)');
  console.log('  CR: 9999000002 + NID: 1000000002 → DENY (expired)');
  console.log('  CR: 8888000003 + NID: 1000000003 → DENY (cancelled)');
  console.log('  CR: 7010000004 + NID: 1000000004 → REVIEW (low capital)');
  console.log('  CR: 7010000005 + NID: 1000000005 → DENY (credit)');
  console.log('  CR: 7010000006 + NID: 1000000006 → DENY (sanctions)');
  console.log('  CR: 7010000007 + NID: 1000000007 → REVIEW (PEP)');
  console.log('  CR: 7010000008 + NID: 1000000008 → REVIEW (media)');
  console.log('  CR: 7010000009 + NID: 1000000009 → REVIEW (phone)');
  console.log('  CR: 7010000010 + NID: 1000000010 → DENY (multiple)');
  console.log('  CR: 0000000011 + NID: 1000000011 → DENY (not found)');
  console.log('  CR: 7010000012 + NID: 1000000012 → APPROVE (premium)');
  console.log('='.repeat(60));
  console.log('');
});
