// API configuration
export const API_VERSION = 'v1';
export const API_PREFIX = `/api/${API_VERSION}`;
export const RATE_LIMITS = { DEFAULT: 1000, AUTH: 20, VERIFICATION: 100 } as const;
export const TIMEOUTS = { DEFAULT_WORKFLOW: 300, PROVIDER_CHECK: 60, WEBHOOK_DELIVERY: 30 } as const;

// Events
export const EVENTS = {
  VERIFICATION_CREATED: 'verification.created',
  VERIFICATION_COMPLETED: 'verification.completed',
  CASE_CREATED: 'case.created',
  CASE_RESOLVED: 'case.resolved',
} as const;

// Rule operators and outcomes
export * from './operators';
export * from './outcomes';
