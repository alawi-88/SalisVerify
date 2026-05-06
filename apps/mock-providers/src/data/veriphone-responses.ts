/**
 * Mock Veriphone API Response Templates
 *
 * These templates mimic the Veriphone phone validation API.
 * Response structure matches the real Veriphone API from veriphone.io
 *
 * Phone Number patterns determine the response type:
 * - Numbers starting with 0000 or +9660000: Invalid phone
 * - Numbers starting with 9999 or +9669999: Landline type
 * - Numbers starting with 8888 or +9668888: VOIP type
 * - Any other: Valid mobile phone
 */

// ============================================================================
// TypeScript Interfaces - Match Real Veriphone API Structure
// ============================================================================

export interface VeriphoneSuccessResponse {
  phone_valid: boolean;
  phone_type: 'mobile' | 'landline' | 'voip' | 'unknown';
  country: string;
  country_code: string;
  country_prefix: string;
  carrier: string | null;
  e164: string;
  international_number: string;
  local_number: string;
}

export interface VeriphoneInvalidResponse {
  phone_valid: false;
  phone_type: 'unknown';
  country: null;
  country_code: null;
  country_prefix: null;
  carrier: null;
  e164: null;
  international_number: null;
  local_number: null;
  error: string;
}

export interface VeriphoneErrorResponse {
  error: string;
  message: string;
  code: string;
}

// ============================================================================
// Saudi Carrier Data
// ============================================================================

const saudiCarriers = [
  'STC',
  'Mobily',
  'Zain',
  'Virgin Mobile Saudi Arabia',
  'Lebara',
];

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Get carrier based on phone number (deterministic based on last digits)
 */
function getCarrierFromPhone(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const lastDigit = parseInt(digits.slice(-1), 10) || 0;
  return saudiCarriers[lastDigit % saudiCarriers.length];
}

/**
 * Normalize phone number to E.164 format
 */
function normalizeToE164(phone: string): string {
  let normalized = phone.replace(/[^0-9+]/g, '');

  // Handle different input formats
  if (normalized.startsWith('+966')) {
    return normalized;
  } else if (normalized.startsWith('00966')) {
    return '+' + normalized.slice(2);
  } else if (normalized.startsWith('966')) {
    return '+' + normalized;
  } else if (normalized.startsWith('05') || normalized.startsWith('5')) {
    // Saudi mobile numbers start with 05x
    const digits = normalized.startsWith('0') ? normalized.slice(1) : normalized;
    return '+966' + digits;
  } else if (normalized.startsWith('0')) {
    return '+966' + normalized.slice(1);
  } else {
    return '+966' + normalized;
  }
}

/**
 * Format phone for international display
 */
function formatInternational(e164: string): string {
  // +966508665562 -> +966 50 866 5562
  const localPart = e164.slice(4); // Remove +966
  if (localPart.length === 9) {
    return `+966 ${localPart.slice(0, 2)} ${localPart.slice(2, 5)} ${localPart.slice(5)}`;
  }
  return e164;
}

/**
 * Format phone for local display
 */
function formatLocal(e164: string): string {
  // +966508665562 -> 050 866 5562
  const localPart = e164.slice(4); // Remove +966
  if (localPart.length === 9) {
    return `0${localPart.slice(0, 2)} ${localPart.slice(2, 5)} ${localPart.slice(5)}`;
  }
  return '0' + localPart;
}

// ============================================================================
// Response Type Detection
// ============================================================================

/**
 * Determine response type based on phone number pattern
 */
export function getPhoneResponseType(
  phone: string
): 'valid' | 'invalid' | 'landline' | 'voip' {
  const normalizedPhone = phone.replace(/[^0-9]/g, '');

  // Invalid patterns
  if (
    normalizedPhone.startsWith('0000') ||
    normalizedPhone.startsWith('9660000')
  ) {
    return 'invalid';
  }

  // Landline patterns
  if (
    normalizedPhone.startsWith('9999') ||
    normalizedPhone.startsWith('9669999') ||
    normalizedPhone.startsWith('01') || // Saudi landline prefix
    normalizedPhone.startsWith('9661') // Saudi landline with country code
  ) {
    return 'landline';
  }

  // VOIP patterns
  if (
    normalizedPhone.startsWith('8888') ||
    normalizedPhone.startsWith('9668888')
  ) {
    return 'voip';
  }

  return 'valid';
}

// ============================================================================
// Response Generators
// ============================================================================

/**
 * Generate successful mobile phone response
 */
export function generateValidPhoneResponse(
  phone: string
): VeriphoneSuccessResponse {
  const e164 = normalizeToE164(phone);

  return {
    phone_valid: true,
    phone_type: 'mobile',
    country: 'Saudi Arabia',
    country_code: 'SA',
    country_prefix: '966',
    carrier: getCarrierFromPhone(e164),
    e164: e164,
    international_number: formatInternational(e164),
    local_number: formatLocal(e164),
  };
}

/**
 * Generate landline phone response
 */
export function generateLandlineResponse(
  phone: string
): VeriphoneSuccessResponse {
  const e164 = normalizeToE164(phone);

  return {
    phone_valid: true,
    phone_type: 'landline',
    country: 'Saudi Arabia',
    country_code: 'SA',
    country_prefix: '966',
    carrier: null, // Landlines don't have carriers
    e164: e164,
    international_number: formatInternational(e164),
    local_number: formatLocal(e164),
  };
}

/**
 * Generate VOIP phone response
 */
export function generateVoipResponse(phone: string): VeriphoneSuccessResponse {
  const e164 = normalizeToE164(phone);

  return {
    phone_valid: true,
    phone_type: 'voip',
    country: 'Saudi Arabia',
    country_code: 'SA',
    country_prefix: '966',
    carrier: 'VoIP Provider',
    e164: e164,
    international_number: formatInternational(e164),
    local_number: formatLocal(e164),
  };
}

/**
 * Generate invalid phone response
 */
export function generateInvalidPhoneResponse(
  phone: string
): VeriphoneInvalidResponse {
  return {
    phone_valid: false,
    phone_type: 'unknown',
    country: null,
    country_code: null,
    country_prefix: null,
    carrier: null,
    e164: null,
    international_number: null,
    local_number: null,
    error: `The phone number '${phone}' is not a valid phone number`,
  };
}

/**
 * Generate error response (missing params, auth errors, etc.)
 */
export function generateErrorResponse(
  code: string,
  message: string
): VeriphoneErrorResponse {
  return {
    error: code,
    message: message,
    code: code,
  };
}

// ============================================================================
// Main Response Generator
// ============================================================================

/**
 * Generate appropriate response based on phone number
 */
export function generateVeriphoneResponse(
  phone: string
): VeriphoneSuccessResponse | VeriphoneInvalidResponse {
  const responseType = getPhoneResponseType(phone);

  switch (responseType) {
    case 'invalid':
      return generateInvalidPhoneResponse(phone);
    case 'landline':
      return generateLandlineResponse(phone);
    case 'voip':
      return generateVoipResponse(phone);
    default:
      return generateValidPhoneResponse(phone);
  }
}
