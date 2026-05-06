/**
 * Saudi Phone Validation Mock Data & Response Generators
 *
 * Lookup is keyed by nationalId (when provided) for test paths.
 * The phone number is validated for format, and matchesNationalId
 * checks if the phone is registered to the given national ID holder.
 *
 * Test paths (by nationalId):
 *   1000000001 → Valid mobile, STC, matches ID
 *   1000000002 → Valid mobile, Mobily, matches ID
 *   1000000003 → Valid mobile, Zain, matches ID
 *   1000000004 → Valid mobile, STC, matches ID
 *   1000000005 → Valid mobile, STC, matches ID
 *   1000000006 → Valid mobile, Mobily, matches ID
 *   1000000007 → Valid mobile, Zain, matches ID
 *   1000000008 → Valid mobile, STC, matches ID
 *   1000000009 → Valid mobile, STC, DOES NOT match ID (registered to someone else)
 *   1000000010 → Invalid phone (phone starts with 0000)
 *   1000000012 → Valid mobile, STC, matches ID
 *   1000000013 → Valid mobile, Mobily, matches ID (owner of CR 7010000013)
 *   1000000014 → Valid mobile, STC, matches ID (owner of CR 7010000014)
 *   1000000015 → Valid mobile, Zain, matches ID (authorized for CR 7010000015)
 */

// ============================================================================
// TypeScript Interfaces
// ============================================================================

export interface PhoneVerifyResponse {
  phone: string;
  valid: boolean;
  type: 'mobile' | 'landline' | 'voip';
  carrier: string;
  registeredTo: string;
  matchesNationalId: boolean;
  countryCode: string;
  e164: string;
}

export interface PhoneErrorResponse {
  error: string;
  message: string;
  code: string;
}

// ============================================================================
// Test Path Data
// ============================================================================

interface TestPhoneData {
  valid: boolean;
  type: PhoneVerifyResponse['type'];
  carrier: string;
  registeredTo: string;
  matchesNationalId: boolean;
}

const testPhoneData: Map<string, TestPhoneData> = new Map([
  ['1000000001', {
    valid: true,
    type: 'mobile',
    carrier: 'STC',
    registeredTo: 'Abdulrahman Mohammed Al-Ahmad',
    matchesNationalId: true,
  }],
  ['1000000002', {
    valid: true,
    type: 'mobile',
    carrier: 'Mobily',
    registeredTo: 'Saad Khalid Al-Noor',
    matchesNationalId: true,
  }],
  ['1000000003', {
    valid: true,
    type: 'mobile',
    carrier: 'Zain',
    registeredTo: 'Nasser Abdulaziz Al-Khalij',
    matchesNationalId: true,
  }],
  ['1000000004', {
    valid: true,
    type: 'mobile',
    carrier: 'STC',
    registeredTo: 'Majed Saleh Al-Sagheer',
    matchesNationalId: true,
  }],
  ['1000000005', {
    valid: true,
    type: 'mobile',
    carrier: 'STC',
    registeredTo: 'Yousef Ahmad Al-Muqawil',
    matchesNationalId: true,
  }],
  ['1000000006', {
    valid: true,
    type: 'mobile',
    carrier: 'Mobily',
    registeredTo: 'Adel Mohammed Al-Mustawrid',
    matchesNationalId: true,
  }],
  ['1000000007', {
    valid: true,
    type: 'mobile',
    carrier: 'Zain',
    registeredTo: 'Faisal Abdulrahman Al-Wazir',
    matchesNationalId: true,
  }],
  ['1000000008', {
    valid: true,
    type: 'mobile',
    carrier: 'STC',
    registeredTo: 'Hani Saeed Al-Elami',
    matchesNationalId: true,
  }],
  ['1000000009', {
    valid: true,
    type: 'mobile',
    carrier: 'STC',
    registeredTo: 'Mohammed Saeed Al-Otaibi', // Different person — mismatch!
    matchesNationalId: false,
  }],
  ['1000000010', {
    valid: false,
    type: 'mobile',
    carrier: '',
    registeredTo: '',
    matchesNationalId: false,
  }],
  ['1000000012', {
    valid: true,
    type: 'mobile',
    carrier: 'STC',
    registeredTo: 'Salman Abdullah Al-Dhahabi',
    matchesNationalId: true,
  }],
  ['1000000013', {
    valid: true,
    type: 'mobile',
    carrier: 'Mobily',
    registeredTo: 'Sami Hussein Al-Muharib',
    matchesNationalId: true,
  }],
  ['1000000014', {
    valid: true,
    type: 'mobile',
    carrier: 'STC',
    registeredTo: 'Rashed Abdullah Al-Muasir',
    matchesNationalId: true,
  }],
  ['1000000015', {
    valid: true,
    type: 'mobile',
    carrier: 'Zain',
    registeredTo: 'Khalid Saeed Al-Raqmi',
    matchesNationalId: true,
  }],
]);

// Saudi carriers for fallback
const carriers = ['STC', 'Mobily', 'Zain', 'Virgin Mobile', 'Lebara'];

// ============================================================================
// Utility Functions
// ============================================================================

function normalizePhone(phone: string): string {
  // Remove spaces, dashes, parens
  let cleaned = phone.replace(/[\s\-\(\)]/g, '');

  // Convert 05xxxxxxxx to +96605xxxxxxxx
  if (cleaned.startsWith('05') && cleaned.length === 10) {
    cleaned = '+966' + cleaned.slice(1);
  }
  // Convert 009665xxxxxxxx
  if (cleaned.startsWith('00966')) {
    cleaned = '+' + cleaned.slice(2);
  }
  // Convert 9665xxxxxxxx
  if (cleaned.startsWith('966') && !cleaned.startsWith('+')) {
    cleaned = '+' + cleaned;
  }

  return cleaned;
}

function isValidSaudiPhone(e164: string): boolean {
  // Valid Saudi mobile: +9665XXXXXXXX (13 digits total)
  return /^\+9665\d{8}$/.test(e164);
}

// ============================================================================
// Response Generators
// ============================================================================

export function generatePhoneVerifyResponse(phone: string, nationalId?: string): PhoneVerifyResponse {
  const e164 = normalizePhone(phone);

  // Check test path by nationalId first
  if (nationalId) {
    const testData = testPhoneData.get(nationalId);
    if (testData) {
      return {
        phone: e164,
        valid: testData.valid,
        type: testData.type,
        carrier: testData.carrier,
        registeredTo: testData.registeredTo,
        matchesNationalId: testData.matchesNationalId,
        countryCode: 'SA',
        e164,
      };
    }
  }

  // Check if phone format is valid
  if (!isValidSaudiPhone(e164)) {
    return {
      phone: e164,
      valid: false,
      type: 'mobile',
      carrier: '',
      registeredTo: '',
      matchesNationalId: false,
      countryCode: 'SA',
      e164,
    };
  }

  // Fallback: deterministic valid response
  const lastFour = parseInt(e164.slice(-4), 10) || 0;
  const carrier = carriers[lastFour % carriers.length];

  return {
    phone: e164,
    valid: true,
    type: 'mobile',
    carrier,
    registeredTo: 'Unknown Holder',
    matchesNationalId: nationalId ? true : false,
    countryCode: 'SA',
    e164,
  };
}
