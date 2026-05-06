/**
 * Saudi Commercial Registry (CR) Mock Data & Response Generators
 *
 * Test paths keyed by CR number:
 *   7010000001 → Active, 500K capital (happy path, NID 1000000001)
 *   9999000002 → Expired (NID 1000000002)
 *   8888000003 → Cancelled (NID 1000000003)
 *   7010000004 → Active, 5K capital / low capital (NID 1000000004)
 *   7010000005 → Active, 500K / credit reject path (NID 1000000005)
 *   7010000006 → Active, 1M / sanctions path (NID 1000000006)
 *   7010000007 → Active, 2M / PEP path (NID 1000000007)
 *   7010000008 → Active, 300K / adverse media path (NID 1000000008)
 *   7010000009 → Active, 800K / phone mismatch path (NID 1000000009)
 *   7010000010 → Active, 3K / multiple issues (NID 1000000010)
 *   0000000011 → Not found (404)
 *   7010000012 → Active, 10M / premium path (NID 1000000012)
 *   7010000013 → Active, 1.5M / owner-sanctions path (authorized=1000000001, owner=1000000013)
 *   7010000014 → Active, 600K / owner-credit-reject path (authorized=1000000001, owner=1000000014)
 *   7010000015 → Active, 400K / low-credit-score path (authorized=1000000015)
 *
 * CR prefix patterns:
 *   0000xxxxxx → Not found (404)
 *   9999xxxxxx → Expired
 *   8888xxxxxx → Cancelled
 *   7777xxxxxx → Under review
 *   Others     → Active
 */

// ============================================================================
// TypeScript Interfaces
// ============================================================================

export interface CRVerifyResponse {
  crNumber: string;
  companyNameAr: string;
  companyNameEn: string;
  status: 'active' | 'expired' | 'cancelled' | 'under_review';
  capitalSAR: number;
  cityAr: string;
  entityType: string;
  issueDateGregorian: string;
  expiryDateGregorian: string;
  contactPhone: string;
  contactEmail: string;
  activities: Array<{ code: string; nameAr: string; nameEn: string }>;
}

export interface UBOEntry {
  nationalId: string;
  nameAr: string;
  nameEn: string;
  ownershipPct: number;
  role: 'owner' | 'partner' | 'director' | 'authorized_signatory';
  nationality: string;
  isPEP: boolean;
}

export interface CRUBOResponse {
  crNumber: string;
  ubos: UBOEntry[];
}

export interface CRErrorResponse {
  error: string;
  message: string;
  code: string;
}

// ============================================================================
// Seed Data — Sample Companies (for unknown CR numbers, modulo-hash fallback)
// ============================================================================

const sampleCompanies = [
  {
    nameAr: 'شركة الابتكار الرقمي',
    nameEn: 'Digital Innovation Co',
    city: 'الرياض',
    entityType: 'LLC',
    capital: 250000,
    email: 'info@digitalinnovation.sa',
    activities: [
      { code: '620101', nameAr: 'تحليل النظم', nameEn: 'Systems Analysis' },
      { code: '620111', nameAr: 'تطوير التطبيقات', nameEn: 'Application Development' },
    ],
  },
  {
    nameAr: 'مؤسسة التجارة الحديثة',
    nameEn: 'Modern Trade Est',
    city: 'جدة',
    entityType: 'Sole Proprietorship',
    capital: 100000,
    email: 'contact@moderntrade.sa',
    activities: [
      { code: '471100', nameAr: 'تجارة التجزئة', nameEn: 'Retail Trade' },
    ],
  },
  {
    nameAr: 'شركة البناء المتقدم',
    nameEn: 'Advanced Construction Co',
    city: 'الدمام',
    entityType: 'LLC',
    capital: 1000000,
    email: 'info@advancedconstruction.sa',
    activities: [
      { code: '412000', nameAr: 'تشييد المباني', nameEn: 'Building Construction' },
    ],
  },
  {
    nameAr: 'شركة الخدمات اللوجستية',
    nameEn: 'Logistics Services Co',
    city: 'المدينة المنورة',
    entityType: 'Joint Stock',
    capital: 5000000,
    email: 'ops@logisticsservices.sa',
    activities: [
      { code: '522920', nameAr: 'خدمات لوجستية', nameEn: 'Logistics Services' },
    ],
  },
  {
    nameAr: 'شركة الحلول الصحية',
    nameEn: 'Health Solutions Co',
    city: 'مكة المكرمة',
    entityType: 'LLC',
    capital: 750000,
    email: 'admin@healthsolutions.sa',
    activities: [
      { code: '862000', nameAr: 'خدمات طبية', nameEn: 'Medical Services' },
    ],
  },
];

const sampleOwners = [
  { nameAr: 'محمد عبدالله السالم', nameEn: 'Mohammed Abdullah Al-Salem', nationality: 'Saudi' },
  { nameAr: 'خالد إبراهيم العمري', nameEn: 'Khalid Ibrahim Al-Omari', nationality: 'Saudi' },
  { nameAr: 'أحمد سعد الغامدي', nameEn: 'Ahmad Saad Al-Ghamdi', nationality: 'Saudi' },
  { nameAr: 'سلطان فهد الشمري', nameEn: 'Sultan Fahad Al-Shammari', nationality: 'Saudi' },
  { nameAr: 'عمر يوسف الحربي', nameEn: 'Omar Yousef Al-Harbi', nationality: 'Saudi' },
];

// ============================================================================
// Test Path Lookup Tables
// ============================================================================

interface TestCRData {
  companyNameAr: string;
  companyNameEn: string;
  status: CRVerifyResponse['status'];
  capitalSAR: number;
  cityAr: string;
  entityType: string;
  issueDateGregorian: string;
  expiryDateGregorian: string;
  contactPhone: string;
  contactEmail: string;
  activities: CRVerifyResponse['activities'];
}

const testCRData: Map<string, TestCRData> = new Map([
  ['7010000001', {
    companyNameAr: 'شركة التقنية المتقدمة',
    companyNameEn: 'Advanced Technology Co',
    status: 'active',
    capitalSAR: 500000,
    cityAr: 'الرياض',
    entityType: 'LLC',
    issueDateGregorian: '2019-03-15',
    expiryDateGregorian: '2029-03-14',
    contactPhone: '+966501000001',
    contactEmail: 'info@advancedtech.sa',
    activities: [
      { code: '620101', nameAr: 'تحليل النظم', nameEn: 'Systems Analysis' },
      { code: '620111', nameAr: 'تطوير التطبيقات', nameEn: 'Application Development' },
      { code: '620214', nameAr: 'الأمن السيبراني', nameEn: 'Cybersecurity' },
    ],
  }],
  ['9999000002', {
    companyNameAr: 'مؤسسة النور للتجارة',
    companyNameEn: 'Al-Noor Trading Est',
    status: 'expired',
    capitalSAR: 50000,
    cityAr: 'جدة',
    entityType: 'Sole Proprietorship',
    issueDateGregorian: '2015-06-01',
    expiryDateGregorian: '2023-05-31',
    contactPhone: '+966501000002',
    contactEmail: 'info@alnoor.sa',
    activities: [
      { code: '471100', nameAr: 'تجارة التجزئة', nameEn: 'Retail Trade' },
    ],
  }],
  ['8888000003', {
    companyNameAr: 'شركة الخليج للاستشارات',
    companyNameEn: 'Gulf Consulting Co',
    status: 'cancelled',
    capitalSAR: 100000,
    cityAr: 'الدمام',
    entityType: 'LLC',
    issueDateGregorian: '2018-01-20',
    expiryDateGregorian: '2024-01-19',
    contactPhone: '+966501000003',
    contactEmail: 'info@gulfconsulting.sa',
    activities: [
      { code: '702000', nameAr: 'استشارات إدارية', nameEn: 'Management Consulting' },
    ],
  }],
  ['7010000004', {
    companyNameAr: 'مؤسسة الصغيرة للخدمات',
    companyNameEn: 'Small Services Est',
    status: 'active',
    capitalSAR: 5000,
    cityAr: 'الطائف',
    entityType: 'Sole Proprietorship',
    issueDateGregorian: '2022-09-10',
    expiryDateGregorian: '2032-09-09',
    contactPhone: '+966501000004',
    contactEmail: 'info@smallservices.sa',
    activities: [
      { code: '829100', nameAr: 'خدمات عامة', nameEn: 'General Services' },
    ],
  }],
  ['7010000005', {
    companyNameAr: 'شركة المقاولات المتحدة',
    companyNameEn: 'United Contracting Co',
    status: 'active',
    capitalSAR: 500000,
    cityAr: 'الرياض',
    entityType: 'LLC',
    issueDateGregorian: '2017-04-05',
    expiryDateGregorian: '2027-04-04',
    contactPhone: '+966501000005',
    contactEmail: 'info@unitedcontracting.sa',
    activities: [
      { code: '412000', nameAr: 'تشييد المباني', nameEn: 'Building Construction' },
    ],
  }],
  ['7010000006', {
    companyNameAr: 'شركة الاستيراد والتصدير',
    companyNameEn: 'Import Export Co',
    status: 'active',
    capitalSAR: 1000000,
    cityAr: 'جدة',
    entityType: 'LLC',
    issueDateGregorian: '2016-02-14',
    expiryDateGregorian: '2026-02-13',
    contactPhone: '+966501000006',
    contactEmail: 'info@importexport.sa',
    activities: [
      { code: '461000', nameAr: 'تجارة الجملة', nameEn: 'Wholesale Trade' },
    ],
  }],
  ['7010000007', {
    companyNameAr: 'شركة التطوير العقاري الكبرى',
    companyNameEn: 'Grand Real Estate Dev Co',
    status: 'active',
    capitalSAR: 2000000,
    cityAr: 'الرياض',
    entityType: 'Joint Stock',
    issueDateGregorian: '2014-11-01',
    expiryDateGregorian: '2034-10-31',
    contactPhone: '+966501000007',
    contactEmail: 'info@grandrealestate.sa',
    activities: [
      { code: '411000', nameAr: 'التطوير العقاري', nameEn: 'Real Estate Development' },
    ],
  }],
  ['7010000008', {
    companyNameAr: 'شركة الإعلام والنشر',
    companyNameEn: 'Media Publishing Co',
    status: 'active',
    capitalSAR: 300000,
    cityAr: 'الرياض',
    entityType: 'LLC',
    issueDateGregorian: '2020-07-20',
    expiryDateGregorian: '2030-07-19',
    contactPhone: '+966501000008',
    contactEmail: 'info@mediapublishing.sa',
    activities: [
      { code: '581100', nameAr: 'نشر الكتب', nameEn: 'Book Publishing' },
    ],
  }],
  ['7010000009', {
    companyNameAr: 'شركة الاتصالات المتقدمة',
    companyNameEn: 'Advanced Telecom Co',
    status: 'active',
    capitalSAR: 800000,
    cityAr: 'الرياض',
    entityType: 'LLC',
    issueDateGregorian: '2018-03-01',
    expiryDateGregorian: '2028-02-28',
    contactPhone: '+966501000009',
    contactEmail: 'info@advancedtelecom.sa',
    activities: [
      { code: '611000', nameAr: 'اتصالات سلكية', nameEn: 'Wired Telecommunications' },
    ],
  }],
  ['7010000010', {
    companyNameAr: 'مؤسسة المشاكل المتعددة',
    companyNameEn: 'Multiple Issues Est',
    status: 'active',
    capitalSAR: 3000,
    cityAr: 'أبها',
    entityType: 'Sole Proprietorship',
    issueDateGregorian: '2023-01-15',
    expiryDateGregorian: '2033-01-14',
    contactPhone: '+966500000000',
    contactEmail: 'info@multipleissues.sa',
    activities: [
      { code: '829100', nameAr: 'خدمات عامة', nameEn: 'General Services' },
    ],
  }],
  ['7010000012', {
    companyNameAr: 'شركة الاستثمارات الذهبية',
    companyNameEn: 'Golden Investments Co',
    status: 'active',
    capitalSAR: 10000000,
    cityAr: 'الرياض',
    entityType: 'Joint Stock',
    issueDateGregorian: '2010-05-20',
    expiryDateGregorian: '2035-05-19',
    contactPhone: '+966501000012',
    contactEmail: 'info@goldeninvestments.sa',
    activities: [
      { code: '641900', nameAr: 'خدمات مالية', nameEn: 'Financial Services' },
      { code: '661200', nameAr: 'وساطة مالية', nameEn: 'Financial Brokerage' },
    ],
  }],
  // Owner-sanctions path: authorized person (1000000001) is clean, owner (1000000013) has sanctions
  ['7010000013', {
    companyNameAr: 'شركة الشحن الدولي',
    companyNameEn: 'International Shipping Co',
    status: 'active',
    capitalSAR: 1500000,
    cityAr: 'جدة',
    entityType: 'LLC',
    issueDateGregorian: '2017-08-10',
    expiryDateGregorian: '2027-08-09',
    contactPhone: '+966501000013',
    contactEmail: 'info@intlshipping.sa',
    activities: [
      { code: '522100', nameAr: 'نقل بحري', nameEn: 'Maritime Transport' },
    ],
  }],
  // Owner-credit-reject path: authorized person (1000000001) has good credit, owner (1000000014) has bad credit
  ['7010000014', {
    companyNameAr: 'شركة البناء الوطني',
    companyNameEn: 'National Building Co',
    status: 'active',
    capitalSAR: 600000,
    cityAr: 'الرياض',
    entityType: 'LLC',
    issueDateGregorian: '2019-02-01',
    expiryDateGregorian: '2029-01-31',
    contactPhone: '+966501000014',
    contactEmail: 'info@nationalbuild.sa',
    activities: [
      { code: '412000', nameAr: 'تشييد المباني', nameEn: 'Building Construction' },
    ],
  }],
  // Low-credit-score path: authorized person (1000000015) has score 580 (in 500-649 range → REVIEW)
  ['7010000015', {
    companyNameAr: 'مؤسسة الخدمات الرقمية',
    companyNameEn: 'Digital Services Est',
    status: 'active',
    capitalSAR: 400000,
    cityAr: 'الدمام',
    entityType: 'Sole Proprietorship',
    issueDateGregorian: '2021-05-15',
    expiryDateGregorian: '2031-05-14',
    contactPhone: '+966501000015',
    contactEmail: 'info@digitalservices.sa',
    activities: [
      { code: '620101', nameAr: 'تحليل النظم', nameEn: 'Systems Analysis' },
    ],
  }],
]);

// UBO data: CR number → UBO list. First UBO's nationalId matches the test path ID.
interface TestUBOData {
  ubos: UBOEntry[];
}

const testUBOData: Map<string, TestUBOData> = new Map([
  ['7010000001', { ubos: [
    { nationalId: '1000000001', nameAr: 'عبدالرحمن محمد الأحمد', nameEn: 'Abdulrahman Mohammed Al-Ahmad', ownershipPct: 60, role: 'owner', nationality: 'Saudi', isPEP: false },
    { nationalId: '1099999901', nameAr: 'فهد سعود العتيبي', nameEn: 'Fahad Saud Al-Otaibi', ownershipPct: 40, role: 'partner', nationality: 'Saudi', isPEP: false },
  ]}],
  ['9999000002', { ubos: [
    { nationalId: '1000000002', nameAr: 'سعد خالد النور', nameEn: 'Saad Khalid Al-Noor', ownershipPct: 100, role: 'owner', nationality: 'Saudi', isPEP: false },
  ]}],
  ['8888000003', { ubos: [
    { nationalId: '1000000003', nameAr: 'ناصر عبدالعزيز الخليج', nameEn: 'Nasser Abdulaziz Al-Khalij', ownershipPct: 70, role: 'owner', nationality: 'Saudi', isPEP: false },
    { nationalId: '1099999903', nameAr: 'حسين علي الدوسري', nameEn: 'Hussein Ali Al-Dosari', ownershipPct: 30, role: 'partner', nationality: 'Saudi', isPEP: false },
  ]}],
  ['7010000004', { ubos: [
    { nationalId: '1000000004', nameAr: 'ماجد صالح الصغير', nameEn: 'Majed Saleh Al-Sagheer', ownershipPct: 100, role: 'owner', nationality: 'Saudi', isPEP: false },
  ]}],
  ['7010000005', { ubos: [
    { nationalId: '1000000005', nameAr: 'يوسف أحمد المقاول', nameEn: 'Yousef Ahmad Al-Muqawil', ownershipPct: 55, role: 'owner', nationality: 'Saudi', isPEP: false },
    { nationalId: '1099999905', nameAr: 'تركي عمر الشريف', nameEn: 'Turki Omar Al-Sharif', ownershipPct: 45, role: 'partner', nationality: 'Saudi', isPEP: false },
  ]}],
  ['7010000006', { ubos: [
    { nationalId: '1000000006', nameAr: 'عادل محمد المستورد', nameEn: 'Adel Mohammed Al-Mustawrid', ownershipPct: 80, role: 'owner', nationality: 'Saudi', isPEP: false },
    { nationalId: '1099999906', nameAr: 'بدر سلطان القحطاني', nameEn: 'Badr Sultan Al-Qahtani', ownershipPct: 20, role: 'partner', nationality: 'Saudi', isPEP: false },
  ]}],
  ['7010000007', { ubos: [
    { nationalId: '1000000007', nameAr: 'فيصل عبدالرحمن الوزير', nameEn: 'Faisal Abdulrahman Al-Wazir', ownershipPct: 51, role: 'owner', nationality: 'Saudi', isPEP: true },
    { nationalId: '1099999907', nameAr: 'عبدالله محمد الراشد', nameEn: 'Abdullah Mohammed Al-Rashed', ownershipPct: 49, role: 'partner', nationality: 'Saudi', isPEP: false },
  ]}],
  ['7010000008', { ubos: [
    { nationalId: '1000000008', nameAr: 'هاني سعيد الإعلامي', nameEn: 'Hani Saeed Al-Elami', ownershipPct: 65, role: 'owner', nationality: 'Saudi', isPEP: false },
    { nationalId: '1099999908', nameAr: 'زياد خالد المنشر', nameEn: 'Ziad Khalid Al-Munshir', ownershipPct: 35, role: 'partner', nationality: 'Saudi', isPEP: false },
  ]}],
  ['7010000009', { ubos: [
    { nationalId: '1000000009', nameAr: 'طارق عمر الاتصالات', nameEn: 'Tariq Omar Al-Ittisal', ownershipPct: 75, role: 'owner', nationality: 'Saudi', isPEP: false },
    { nationalId: '1099999909', nameAr: 'مشعل فهد التقني', nameEn: 'Meshal Fahad Al-Taqni', ownershipPct: 25, role: 'partner', nationality: 'Saudi', isPEP: false },
  ]}],
  ['7010000010', { ubos: [
    { nationalId: '1000000010', nameAr: 'وليد حسن المشاكل', nameEn: 'Waleed Hassan Al-Mashakil', ownershipPct: 100, role: 'owner', nationality: 'Saudi', isPEP: false },
  ]}],
  ['7010000012', { ubos: [
    { nationalId: '1000000012', nameAr: 'سلمان عبدالله الذهبي', nameEn: 'Salman Abdullah Al-Dhahabi', ownershipPct: 40, role: 'owner', nationality: 'Saudi', isPEP: false },
    { nationalId: '1099999912', nameAr: 'نواف خالد المستثمر', nameEn: 'Nawaf Khalid Al-Mustathmir', ownershipPct: 35, role: 'partner', nationality: 'Saudi', isPEP: false },
    { nationalId: '1099999913', nameAr: 'راكان سعد الراشد', nameEn: 'Rakan Saad Al-Rashed', ownershipPct: 25, role: 'director', nationality: 'Saudi', isPEP: false },
  ]}],
  // Owner-sanctions: Majority owner (1000000013) has sanctions, authorized person (1000000001) is clean
  ['7010000013', { ubos: [
    { nationalId: '1000000013', nameAr: 'سامي حسين المهرب', nameEn: 'Sami Hussein Al-Muharib', ownershipPct: 70, role: 'owner', nationality: 'Saudi', isPEP: false },
    { nationalId: '1000000001', nameAr: 'عبدالرحمن محمد الأحمد', nameEn: 'Abdulrahman Mohammed Al-Ahmad', ownershipPct: 30, role: 'partner', nationality: 'Saudi', isPEP: false },
  ]}],
  // Owner-credit-reject: Majority owner (1000000014) has bad credit, authorized person (1000000001) has good credit
  ['7010000014', { ubos: [
    { nationalId: '1000000014', nameAr: 'راشد عبدالله المعسر', nameEn: 'Rashed Abdullah Al-Muasir', ownershipPct: 60, role: 'owner', nationality: 'Saudi', isPEP: false },
    { nationalId: '1000000001', nameAr: 'عبدالرحمن محمد الأحمد', nameEn: 'Abdulrahman Mohammed Al-Ahmad', ownershipPct: 40, role: 'partner', nationality: 'Saudi', isPEP: false },
  ]}],
  // Low-credit-score: Sole proprietor (1000000015) has credit score 580 (triggers rule-low-credit)
  ['7010000015', { ubos: [
    { nationalId: '1000000015', nameAr: 'خالد سعيد الرقمي', nameEn: 'Khalid Saeed Al-Raqmi', ownershipPct: 100, role: 'owner', nationality: 'Saudi', isPEP: false },
  ]}],
]);

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Determine response type from CR number prefix (first 4 digits)
 */
export function getCRResponseType(crNumber: string): 'not_found' | 'expired' | 'cancelled' | 'under_review' | 'active' {
  const prefix = crNumber.substring(0, 4);
  switch (prefix) {
    case '0000': return 'not_found';
    case '9999': return 'expired';
    case '8888': return 'cancelled';
    case '7777': return 'under_review';
    default: return 'active';
  }
}

/**
 * Get deterministic index from CR number (for modulo-hash fallback)
 */
function getIndexFromCR(crNumber: string, arrayLength: number): number {
  const lastFour = parseInt(crNumber.slice(-4), 10) || 0;
  return lastFour % arrayLength;
}

// ============================================================================
// Response Generators
// ============================================================================

export function generateCRVerifyResponse(crNumber: string): CRVerifyResponse {
  // Check test path lookup first
  const testData = testCRData.get(crNumber);
  if (testData) {
    return { crNumber, ...testData };
  }

  // Fallback: generate deterministic data from sample arrays
  const company = sampleCompanies[getIndexFromCR(crNumber, sampleCompanies.length)];
  const responseType = getCRResponseType(crNumber);

  return {
    crNumber,
    companyNameAr: company.nameAr,
    companyNameEn: company.nameEn,
    status: responseType === 'active' ? 'active' : responseType as CRVerifyResponse['status'],
    capitalSAR: company.capital,
    cityAr: company.city,
    entityType: company.entityType,
    issueDateGregorian: '2020-01-01',
    expiryDateGregorian: '2030-12-31',
    contactPhone: `+9665${crNumber.slice(-8)}`,
    contactEmail: company.email,
    activities: company.activities,
  };
}

export function generateExpiredCRVerifyResponse(crNumber: string): CRVerifyResponse {
  const base = generateCRVerifyResponse(crNumber);
  return { ...base, status: 'expired', expiryDateGregorian: '2023-01-01' };
}

export function generateCancelledCRVerifyResponse(crNumber: string): CRVerifyResponse {
  const base = generateCRVerifyResponse(crNumber);
  return { ...base, status: 'cancelled' };
}

export function generateUnderReviewCRVerifyResponse(crNumber: string): CRVerifyResponse {
  const base = generateCRVerifyResponse(crNumber);
  return { ...base, status: 'under_review' };
}

export function generateCRUBOResponse(crNumber: string): CRUBOResponse {
  // Check test path lookup first
  const testData = testUBOData.get(crNumber);
  if (testData) {
    return { crNumber, ubos: testData.ubos };
  }

  // Fallback: generate 2 deterministic UBOs
  const idx1 = getIndexFromCR(crNumber, sampleOwners.length);
  const idx2 = (idx1 + 1) % sampleOwners.length;
  const owner1 = sampleOwners[idx1];
  const owner2 = sampleOwners[idx2];

  return {
    crNumber,
    ubos: [
      {
        nationalId: `10${crNumber.slice(-8)}`,
        nameAr: owner1.nameAr,
        nameEn: owner1.nameEn,
        ownershipPct: 60,
        role: 'owner',
        nationality: owner1.nationality,
        isPEP: false,
      },
      {
        nationalId: `10${String(parseInt(crNumber.slice(-8), 10) + 1).padStart(8, '0')}`,
        nameAr: owner2.nameAr,
        nameEn: owner2.nameEn,
        ownershipPct: 40,
        role: 'partner',
        nationality: owner2.nationality,
        isPEP: false,
      },
    ],
  };
}

export function generateNotFoundError(crNumber: string): CRErrorResponse {
  return {
    error: 'CR_NOT_FOUND',
    message: `Commercial Registration ${crNumber} not found`,
    code: 'NOT_FOUND',
  };
}
