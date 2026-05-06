/**
 * Shared API URL construction utility
 *
 * Handles environment variable with or without /api suffix to prevent
 * doubled paths like /api/api/v1/...
 *
 * Usage:
 *   buildApiUrl('v1/auth/login') → 'http://localhost:3000/api/v1/auth/login'
 *   buildApiUrl('v1/workflows')  → 'http://localhost:3000/api/v1/workflows'
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

/**
 * Build API URL handling both cases:
 * - API_BASE = 'http://localhost:3000/api' → append '/v1/...'
 * - API_BASE = 'http://localhost:3000' → append '/api/v1/...'
 */
export function buildApiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path.slice(1) : path;
  if (API_BASE.endsWith('/api')) {
    return `${API_BASE}/${cleanPath}`;
  }
  return `${API_BASE}/api/${cleanPath}`;
}

/**
 * Get the raw API base URL (for cases where you need direct access)
 */
export function getApiBase(): string {
  return API_BASE;
}
