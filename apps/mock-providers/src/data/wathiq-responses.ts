/**
 * Mock Wathiq API Response Templates
 *
 * These templates mimic the REAL Wathiq API responses based on actual API sample data.
 * Response structure matches the production Wathiq API from wathiq_new provider.
 *
 * CR Number patterns determine the response type:
 * - 0000xxxxxx: Not Found (404)
 * - 9999xxxxxx: Expired CR
 * - 8888xxxxxx: Cancelled CR
 * - 7777xxxxxx: Under Review CR
 * - Any other: Active CR (success)
 */

// ============================================================================
// TypeScript Interfaces - Match Real Wathiq API Structure
// ============================================================================

export interface WathiqDate {
  hijri?: string;
  gregorian?: string;
}

export interface WathiqStatus {
  id: number;
  name: string;
  deletionDate?: Record<string, unknown>;
  suspensionDate?: Record<string, unknown>;
  confirmationDate?: WathiqDate;
  reactivationDate?: Record<string, unknown>;
}

export interface WathiqContributionCapital {
  typeId: number;
  typeName: string;
  cashCapital: number;
  inKindCapital: number;
  contributionValue: number;
  totalCashContribution: number;
  totalInKindContribution: number;
}

export interface WathiqCapital {
  currencyId: number;
  currencyName: string;
  stockCapital?: Record<string, unknown>;
  contributionCapital: WathiqContributionCapital;
}

export interface WathiqIdentity {
  id: string;
  typeId: number;
  typeName: string;
}

export interface WathiqNationality {
  id: number;
  name: string;
}

export interface WathiqPartnership {
  id: number;
  name: string;
}

export interface WathiqPartnerShare {
  cashContributionCount: number;
  totalContributionCount: number;
  inKindContributionCount: number;
}

export interface WathiqParty {
  name: string;
  typeId: number;
  crNumber: string | null;
  identity: WathiqIdentity;
  typeName: string;
  licenseNo: string | null;
  nationality: WathiqNationality;
  partnership: WathiqPartnership[];
  partnerShare: WathiqPartnerShare;
}

export interface WathiqActivity {
  id: string;
  name: string;
}

export interface WathiqEntityType {
  id: number;
  name: string;
  formId: number;
  formName: string;
  characters: unknown[];
}

export interface WathiqFiscalYear {
  endDay: number;
  endYear: number | null;
  isFirst: boolean | null;
  endMonth: number;
  calendarTypeId: number;
  calendarTypeName: string;
}

export interface WathiqManager {
  name: string;
  typeId: number;
  identity: WathiqIdentity;
  typeName: string;
  positions: unknown[];
  isLicensed: boolean;
  nationality: WathiqNationality;
}

export interface WathiqManagement {
  managers: WathiqManager[];
  structureId: number;
  structureName: string;
}

export interface WathiqContactInfo {
  email: string;
  phoneNo: string;
  mobileNo: string;
  websiteUrl: string | null;
}

// Full Business Verification Response (fullinfo endpoint)
export interface WathiqFullInfoResponse {
  name: string;
  isMain: boolean;
  status: WathiqStatus;
  capital: WathiqCapital;
  parties: WathiqParty[];
  crNumber: string;
  crCapital: number;
  eCommerce: Record<string, unknown>;
  versionNo: number;
  activities: WathiqActivity[];
  entityType: WathiqEntityType;
  fiscalYear: WathiqFiscalYear;
  management: WathiqManagement;
  nameLangId: number;
  contactInfo: WathiqContactInfo;
  liquidators: unknown[];
  hasEcommerce: boolean;
  mainCrNumber: string | null;
  nameLangDesc: string;
  isLicenseBased: boolean;
  issueDateHijri: string;
  companyDuration: number;
  crNationalNumber: string;
  headquarterCityId: number;
  licenseIssuerName: string | null;
  issueDateGregorian: string;
  headquarterCityName: string;
  inLiquidationProcess: boolean;
  mainCrNationalNumber: string | null;
  partnersNationalityId: number;
  partnersNationalityName: string;
  licenseIssuerNationalNumber: string | null;
}

// Basic Info Response (info endpoint)
export interface WathiqInfoResponse {
  crNationalNumber: string;
  name: string;
  status: WathiqStatus;
  crNumber: string;
}

// Status Response (status endpoint) - just the status object
export interface WathiqStatusResponse {
  id: number;
  name: string;
}

// Owners Response (owners endpoint) - array of parties
export type WathiqOwnersResponse = WathiqParty[];

// Managers Response (managers endpoint) - array of managers
export type WathiqManagersResponse = WathiqManager[];

// Error response
export interface WathiqErrorResponse {
  error: string;
  message: string;
  code: string;
}

// ============================================================================
// Sample Data Templates - Based on Actual Wathiq Data
// ============================================================================

// Sample company data
const companyData = [
  {
    name: 'شركة نقطة انسيابية لتقنية المعلومات',
    crNumber: '2052100339',
    crNationalNumber: '7013995753',
    crCapital: 25000,
    headquarterCityId: 3,
    headquarterCityName: 'الرياض',
    contactInfo: {
      email: 'hamad@leannode.com',
      phoneNo: '0114115553',
      mobileNo: '00966542345666',
      websiteUrl: null,
    },
  },
  {
    name: 'مؤسسة النجاح التجارية',
    crNumber: '1010234567',
    crNationalNumber: '7013995754',
    crCapital: 50000,
    headquarterCityId: 1,
    headquarterCityName: 'جدة',
    contactInfo: {
      email: 'info@success.sa',
      phoneNo: '0126543210',
      mobileNo: '00966501234567',
      websiteUrl: null,
    },
  },
  {
    name: 'شركة المستقبل للحلول التقنية',
    crNumber: '1020345678',
    crNationalNumber: '7013995755',
    crCapital: 100000,
    headquarterCityId: 2,
    headquarterCityName: 'الدمام',
    contactInfo: {
      email: 'contact@future.sa',
      phoneNo: '0138765432',
      mobileNo: '00966559876543',
      websiteUrl: 'https://future.sa',
    },
  },
  {
    name: 'مجموعة الابتكار للتطوير',
    crNumber: '1030456789',
    crNationalNumber: '7013995756',
    crCapital: 75000,
    headquarterCityId: 3,
    headquarterCityName: 'الرياض',
    contactInfo: {
      email: 'admin@innovation.sa',
      phoneNo: '0112223344',
      mobileNo: '00966544567890',
      websiteUrl: null,
    },
  },
  {
    name: 'شركة الخليج للاستثمار',
    crNumber: '1040567890',
    crNationalNumber: '7013995757',
    crCapital: 200000,
    headquarterCityId: 4,
    headquarterCityName: 'مكة المكرمة',
    contactInfo: {
      email: 'invest@gulf.sa',
      phoneNo: '0135556677',
      mobileNo: '00966556789012',
      websiteUrl: 'https://gulf-invest.sa',
    },
  },
];

// Sample partners/owners
const partnerData = [
  {
    name: 'عبدالرحمن محمد زيد الزيد',
    identity: { id: '1092121571', typeId: 1, typeName: 'هوية وطنية' },
    partnerShare: { cashContributionCount: 12500, totalContributionCount: 12500, inKindContributionCount: 0 },
  },
  {
    name: 'حمد مقبل حمد المقبل',
    identity: { id: '1077677324', typeId: 1, typeName: 'هوية وطنية' },
    partnerShare: { cashContributionCount: 12500, totalContributionCount: 12500, inKindContributionCount: 0 },
  },
  {
    name: 'خالد سعود الراشد',
    identity: { id: '1088765432', typeId: 1, typeName: 'هوية وطنية' },
    partnerShare: { cashContributionCount: 25000, totalContributionCount: 25000, inKindContributionCount: 0 },
  },
  {
    name: 'فهد عبدالعزيز السعيد',
    identity: { id: '1076543210', typeId: 1, typeName: 'هوية وطنية' },
    partnerShare: { cashContributionCount: 50000, totalContributionCount: 50000, inKindContributionCount: 0 },
  },
  {
    name: 'محمد علي الشمري',
    identity: { id: '1098712345', typeId: 1, typeName: 'هوية وطنية' },
    partnerShare: { cashContributionCount: 37500, totalContributionCount: 37500, inKindContributionCount: 0 },
  },
];

// Sample managers
const managerData = [
  { name: 'حمد مقبل حمد المقبل', identity: { id: '1077677324', typeId: 1, typeName: 'هوية وطنية' } },
  { name: 'عبدالرحمن محمد زيد الزيد', identity: { id: '1092121571', typeId: 1, typeName: 'هوية وطنية' } },
  { name: 'غاده عبدالعزيز عبدالرحمن بن فرحان', identity: { id: '1091360329', typeId: 1, typeName: 'هوية وطنية' } },
  { name: 'هاني احمد ياسين الخياري', identity: { id: '1073042663', typeId: 1, typeName: 'هوية وطنية' } },
];

// Sample activities
const sampleActivities: WathiqActivity[] = [
  { id: '620101', name: 'تحليل النظم' },
  { id: '620104', name: 'تصميم واجهة وتجربة المستخدم' },
  { id: '620111', name: 'تطوير التطبيقات' },
  { id: '620113', name: 'تقنيات الذكاء الاصطناعي' },
  { id: '620214', name: 'الأمن السيبراني' },
  { id: '702012', name: 'التحقق من صحة الوثائق والمستندات والبيانات' },
];

// ============================================================================
// Helper Functions
// ============================================================================

function getIndexFromCR(crNumber: string, arrayLength: number): number {
  const num = parseInt(crNumber.slice(-4), 10) || 0;
  return num % arrayLength;
}

function getHijriDate(gregorianDate: string): string {
  // Simplified conversion (approximate)
  const year = parseInt(gregorianDate.split('-')[0], 10);
  const hijriYear = year - 579;
  const parts = gregorianDate.split('-');
  return `${parts[2]}-${parts[1]}-${hijriYear}`;
}

// ============================================================================
// Response Generator Functions - Match Real Wathiq API Structure
// ============================================================================

/**
 * Generate Full Info Response (fullinfo/business_verification endpoint)
 * Returns complete structure matching actual Wathiq API
 */
export function generateFullInfoResponse(crNumber: string): WathiqFullInfoResponse {
  const idx = getIndexFromCR(crNumber, companyData.length);
  const company = companyData[idx];
  const partnerIdx = getIndexFromCR(crNumber, partnerData.length);
  const managerIdx = getIndexFromCR(crNumber, managerData.length);

  // Build parties array
  const parties: WathiqParty[] = [
    {
      name: partnerData[partnerIdx].name,
      typeId: 1,
      crNumber: null,
      identity: partnerData[partnerIdx].identity,
      typeName: 'فرد سعودي',
      licenseNo: null,
      nationality: { id: 113, name: 'السعودية' },
      partnership: [{ id: 1, name: 'شريك برأس المال' }],
      partnerShare: partnerData[partnerIdx].partnerShare,
    },
    {
      name: partnerData[(partnerIdx + 1) % partnerData.length].name,
      typeId: 1,
      crNumber: null,
      identity: partnerData[(partnerIdx + 1) % partnerData.length].identity,
      typeName: 'فرد سعودي',
      licenseNo: null,
      nationality: { id: 113, name: 'السعودية' },
      partnership: [{ id: 1, name: 'شريك برأس المال' }],
      partnerShare: partnerData[(partnerIdx + 1) % partnerData.length].partnerShare,
    },
  ];

  // Build managers array
  const managers: WathiqManager[] = [
    {
      name: managerData[managerIdx].name,
      typeId: 1,
      identity: managerData[managerIdx].identity,
      typeName: 'فرد سعودي',
      positions: [],
      isLicensed: false,
      nationality: { id: 113, name: 'السعودية' },
    },
    {
      name: managerData[(managerIdx + 1) % managerData.length].name,
      typeId: 1,
      identity: managerData[(managerIdx + 1) % managerData.length].identity,
      typeName: 'فرد سعودي',
      positions: [],
      isLicensed: false,
      nationality: { id: 113, name: 'السعودية' },
    },
  ];

  const issueDateGregorian = '2016-01-13';
  const issueDateHijri = '03-04-1437';

  return {
    name: company.name,
    isMain: true,
    status: {
      id: 1,
      name: 'نشط',
      deletionDate: {},
      suspensionDate: {},
      confirmationDate: {
        hijri: '20-02-1448',
        gregorian: '2026-08-03',
      },
      reactivationDate: {},
    },
    capital: {
      currencyId: 1,
      currencyName: 'ريال سعودي',
      stockCapital: {},
      contributionCapital: {
        typeId: 1,
        typeName: 'نقدي',
        cashCapital: company.crCapital,
        inKindCapital: 0,
        contributionValue: 1,
        totalCashContribution: company.crCapital,
        totalInKindContribution: 0,
      },
    },
    parties,
    crNumber: company.crNumber,
    crCapital: company.crCapital,
    eCommerce: {},
    versionNo: 3,
    activities: sampleActivities.slice(0, 3 + (idx % 4)),
    entityType: {
      id: 1,
      name: 'شركة',
      formId: 1,
      formName: 'ذات مسؤولية محدودة',
      characters: [],
    },
    fiscalYear: {
      endDay: 29,
      endYear: null,
      isFirst: null,
      endMonth: 12,
      calendarTypeId: 2,
      calendarTypeName: 'ميلادي',
    },
    management: {
      managers,
      structureId: 2,
      structureName: 'مديران فأكثر',
    },
    nameLangId: 1,
    contactInfo: company.contactInfo,
    liquidators: [],
    hasEcommerce: false,
    mainCrNumber: null,
    nameLangDesc: 'اللغة العربية',
    isLicenseBased: false,
    issueDateHijri,
    companyDuration: 0,
    crNationalNumber: crNumber, // Use the input CR number
    headquarterCityId: company.headquarterCityId,
    licenseIssuerName: null,
    issueDateGregorian,
    headquarterCityName: company.headquarterCityName,
    inLiquidationProcess: false,
    mainCrNationalNumber: null,
    partnersNationalityId: 1,
    partnersNationalityName: 'سعودية',
    licenseIssuerNationalNumber: null,
  };
}

/**
 * Generate Basic Info Response (info endpoint)
 */
export function generateInfoResponse(crNumber: string): WathiqInfoResponse {
  const idx = getIndexFromCR(crNumber, companyData.length);
  const company = companyData[idx];

  return {
    crNationalNumber: crNumber,
    name: company.name,
    status: {
      id: 1,
      name: 'نشط',
    },
    crNumber: company.crNumber,
  };
}

/**
 * Generate Status Response (status endpoint)
 * Returns just the status object (not wrapped)
 */
export function generateStatusResponse(): WathiqStatusResponse {
  return {
    id: 1,
    name: 'نشط',
  };
}

/**
 * Generate Owners Response (owners endpoint)
 * Returns array directly (not wrapped in object)
 */
export function generateOwnersResponse(crNumber: string): WathiqOwnersResponse {
  const partnerIdx = getIndexFromCR(crNumber, partnerData.length);

  return [
    {
      name: partnerData[partnerIdx].name,
      typeId: 1,
      crNumber: null,
      identity: partnerData[partnerIdx].identity,
      typeName: 'فرد سعودي',
      licenseNo: null,
      nationality: { id: 113, name: 'السعودية' },
      partnership: [{ id: 1, name: 'شريك برأس المال' }],
      partnerShare: partnerData[partnerIdx].partnerShare,
    },
    {
      name: partnerData[(partnerIdx + 1) % partnerData.length].name,
      typeId: 1,
      crNumber: null,
      identity: partnerData[(partnerIdx + 1) % partnerData.length].identity,
      typeName: 'فرد سعودي',
      licenseNo: null,
      nationality: { id: 113, name: 'السعودية' },
      partnership: [{ id: 1, name: 'شريك برأس المال' }],
      partnerShare: partnerData[(partnerIdx + 1) % partnerData.length].partnerShare,
    },
  ];
}

/**
 * Generate Managers Response (managers endpoint)
 * Returns array directly (not wrapped in object)
 */
export function generateManagersResponse(crNumber: string): WathiqManagersResponse {
  const managerIdx = getIndexFromCR(crNumber, managerData.length);

  return [
    {
      name: managerData[managerIdx].name,
      typeId: 1,
      identity: managerData[managerIdx].identity,
      typeName: 'فرد سعودي',
      positions: [],
      isLicensed: false,
      nationality: { id: 113, name: 'السعودية' },
    },
    {
      name: managerData[(managerIdx + 1) % managerData.length].name,
      typeId: 1,
      identity: managerData[(managerIdx + 1) % managerData.length].identity,
      typeName: 'فرد سعودي',
      positions: [],
      isLicensed: false,
      nationality: { id: 113, name: 'السعودية' },
    },
  ];
}

// ============================================================================
// Expired Status Responses
// ============================================================================

export function generateExpiredFullInfoResponse(crNumber: string): WathiqFullInfoResponse {
  const base = generateFullInfoResponse(crNumber);
  return {
    ...base,
    status: {
      id: 2,
      name: 'منتهي',
      deletionDate: {},
      suspensionDate: {},
      confirmationDate: base.status.confirmationDate,
      reactivationDate: {},
    },
  };
}

export function generateExpiredInfoResponse(crNumber: string): WathiqInfoResponse {
  const base = generateInfoResponse(crNumber);
  return {
    ...base,
    status: {
      id: 2,
      name: 'منتهي',
    },
  };
}

export function generateExpiredStatusResponse(): WathiqStatusResponse {
  return {
    id: 2,
    name: 'منتهي',
  };
}

// ============================================================================
// Cancelled Status Responses
// ============================================================================

export function generateCancelledFullInfoResponse(crNumber: string): WathiqFullInfoResponse {
  const base = generateFullInfoResponse(crNumber);
  return {
    ...base,
    status: {
      id: 3,
      name: 'ملغي',
      deletionDate: { hijri: '15-06-1445', gregorian: '2023-12-28' },
      suspensionDate: {},
      confirmationDate: base.status.confirmationDate,
      reactivationDate: {},
    },
  };
}

export function generateCancelledInfoResponse(crNumber: string): WathiqInfoResponse {
  const base = generateInfoResponse(crNumber);
  return {
    ...base,
    status: {
      id: 3,
      name: 'ملغي',
    },
  };
}

export function generateCancelledStatusResponse(): WathiqStatusResponse {
  return {
    id: 3,
    name: 'ملغي',
  };
}

// ============================================================================
// Under Review Status Responses
// ============================================================================

export function generateUnderReviewFullInfoResponse(crNumber: string): WathiqFullInfoResponse {
  const base = generateFullInfoResponse(crNumber);
  return {
    ...base,
    status: {
      id: 4,
      name: 'قيد المراجعة',
      deletionDate: {},
      suspensionDate: {},
      confirmationDate: base.status.confirmationDate,
      reactivationDate: {},
    },
  };
}

export function generateUnderReviewInfoResponse(crNumber: string): WathiqInfoResponse {
  const base = generateInfoResponse(crNumber);
  return {
    ...base,
    status: {
      id: 4,
      name: 'قيد المراجعة',
    },
  };
}

export function generateUnderReviewStatusResponse(): WathiqStatusResponse {
  return {
    id: 4,
    name: 'قيد المراجعة',
  };
}

// ============================================================================
// Error Response
// ============================================================================

export function generateNotFoundError(crNumber: string): WathiqErrorResponse {
  return {
    error: 'CR_NOT_FOUND',
    message: `Commercial Registration ${crNumber} not found in the registry`,
    code: 'NOT_FOUND',
  };
}

// ============================================================================
// CR Number Pattern Detection
// ============================================================================

/**
 * Determine response type based on CR number pattern
 */
export function getCRResponseType(crNumber: string): 'success' | 'expired' | 'cancelled' | 'under_review' | 'not_found' {
  if (crNumber.startsWith('0000')) return 'not_found';
  if (crNumber.startsWith('9999')) return 'expired';
  if (crNumber.startsWith('8888')) return 'cancelled';
  if (crNumber.startsWith('7777')) return 'under_review';
  return 'success';
}
