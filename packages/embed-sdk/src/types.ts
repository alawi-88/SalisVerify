/**
 * Salis Apply SDK Types
 */

export type Theme = 'light' | 'dark' | 'auto';

export type Decision = 'verified' | 'denied' | 'review';

export interface SalisApplyOptions {
  /**
   * The form flow slug to load
   */
  slug: string;

  /**
   * Base URL of the Salis platform (defaults to current origin or https://salisverify.com)
   */
  baseUrl?: string;

  /**
   * Theme for the form (default: 'dark')
   */
  theme?: Theme;

  /**
   * Custom CSS to inject into the modal container
   */
  customCss?: string;

  /**
   * Callback when form submission is completed
   */
  onComplete?: (result: CompletionResult) => void;

  /**
   * Callback when an error occurs
   */
  onError?: (error: SalisError) => void;

  /**
   * Callback when the modal is opened
   */
  onOpen?: () => void;

  /**
   * Callback when the modal is closed
   */
  onClose?: () => void;

  /**
   * Callback when a section is submitted
   */
  onSectionSubmit?: (sectionId: string, data: Record<string, unknown>) => void;

  /**
   * Whether to close the modal automatically on completion (default: false)
   */
  autoClose?: boolean;

  /**
   * Delay in ms before auto-closing (default: 2000)
   */
  autoCloseDelay?: number;

  /**
   * Z-index for the modal overlay (default: 10000)
   */
  zIndex?: number;
}

export interface CompletionResult {
  /**
   * The verification decision
   */
  decision: Decision;

  /**
   * Message from the form flow settings
   */
  message?: string;

  /**
   * The submission ID for reference
   */
  submissionId: string;

  /**
   * Verification IDs for workflow executions
   */
  verificationIds: string[];
}

export interface SalisError {
  /**
   * Error code
   */
  code: string;

  /**
   * Human-readable error message
   */
  message: string;

  /**
   * Additional error details
   */
  details?: Record<string, unknown>;
}

export interface ModalElements {
  overlay: HTMLDivElement;
  container: HTMLDivElement;
  iframe: HTMLIFrameElement;
  closeButton: HTMLButtonElement;
}
