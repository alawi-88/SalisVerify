import type {
  SalisApplyOptions,
  CompletionResult,
  SalisError,
  ModalElements,
  Theme,
} from './types';
import {
  createModalElements,
  showModal,
  hideModal,
  injectCustomCss,
  removeCustomCss,
} from './modal';

/**
 * SalisApply - Embed verification forms as modal overlays
 *
 * @example
 * ```js
 * const apply = new SalisApply({
 *   slug: 'kyb-verification',
 *   theme: 'dark',
 *   onComplete: (result) => {
 *     console.log('Decision:', result.decision);
 *   }
 * });
 *
 * // Open the modal
 * apply.open();
 *
 * // Close programmatically
 * apply.close();
 * ```
 */
export class SalisApply {
  private options: Required<
    Pick<SalisApplyOptions, 'slug' | 'baseUrl' | 'theme' | 'zIndex' | 'autoClose' | 'autoCloseDelay'>
  > & SalisApplyOptions;
  private elements: ModalElements | null = null;
  private isOpen = false;
  private messageHandler: ((event: MessageEvent) => void) | null = null;

  constructor(options: SalisApplyOptions) {
    if (!options.slug) {
      throw new Error('SalisApply: slug is required');
    }

    // Determine base URL
    let baseUrl = options.baseUrl;
    if (!baseUrl) {
      if (typeof window !== 'undefined' && window.location) {
        // Use current origin in browser
        baseUrl = window.location.origin;
      } else {
        baseUrl = 'https://salisverify.com';
      }
    }

    this.options = {
      ...options,
      slug: options.slug,
      baseUrl,
      theme: options.theme || 'dark',
      zIndex: options.zIndex || 10000,
      autoClose: options.autoClose ?? false,
      autoCloseDelay: options.autoCloseDelay ?? 2000,
    };
  }

  /**
   * Get the form URL
   */
  getFormUrl(): string {
    const params = new URLSearchParams();
    params.set('embed', 'true');
    params.set('theme', this.options.theme);

    return `${this.options.baseUrl}/f/${this.options.slug}?${params.toString()}`;
  }

  /**
   * Open the modal
   */
  open(): void {
    if (this.isOpen) {
      console.warn('SalisApply: Modal is already open');
      return;
    }

    // Create modal elements
    this.elements = createModalElements(this.options.zIndex, this.options.theme as Theme);

    // Set iframe source
    this.elements.iframe.src = this.getFormUrl();

    // Setup close button handler
    this.elements.closeButton.onclick = () => this.close();

    // Setup overlay click to close
    this.elements.overlay.onclick = (e) => {
      if (e.target === this.elements?.overlay) {
        this.close();
      }
    };

    // Setup escape key handler
    const escapeHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        this.close();
        document.removeEventListener('keydown', escapeHandler);
      }
    };
    document.addEventListener('keydown', escapeHandler);

    // Setup message handler for iframe communication
    this.messageHandler = this.handleMessage.bind(this);
    window.addEventListener('message', this.messageHandler);

    // Inject custom CSS if provided
    if (this.options.customCss) {
      injectCustomCss(this.options.customCss);
    }

    // Show modal
    showModal(this.elements);
    this.isOpen = true;

    // Call onOpen callback
    this.options.onOpen?.();
  }

  /**
   * Close the modal
   */
  async close(): Promise<void> {
    if (!this.isOpen || !this.elements) {
      return;
    }

    // Remove message handler
    if (this.messageHandler) {
      window.removeEventListener('message', this.messageHandler);
      this.messageHandler = null;
    }

    // Remove custom CSS
    removeCustomCss();

    // Hide modal
    await hideModal(this.elements);
    this.elements = null;
    this.isOpen = false;

    // Call onClose callback
    this.options.onClose?.();
  }

  /**
   * Check if modal is currently open
   */
  isModalOpen(): boolean {
    return this.isOpen;
  }

  /**
   * Handle messages from the iframe
   */
  private handleMessage(event: MessageEvent): void {
    // Validate origin
    if (!event.origin.includes(new URL(this.options.baseUrl).hostname)) {
      return;
    }

    const { type, data } = event.data || {};

    switch (type) {
      case 'salis:complete':
        this.handleComplete(data);
        break;

      case 'salis:error':
        this.handleError(data);
        break;

      case 'salis:section-submit':
        this.options.onSectionSubmit?.(data.sectionId, data.data);
        break;

      case 'salis:close':
        this.close();
        break;

      default:
        // Ignore unknown messages
        break;
    }
  }

  /**
   * Handle completion message
   */
  private handleComplete(result: CompletionResult): void {
    this.options.onComplete?.(result);

    // Auto-close if enabled
    if (this.options.autoClose) {
      setTimeout(() => {
        this.close();
      }, this.options.autoCloseDelay);
    }
  }

  /**
   * Handle error message
   */
  private handleError(error: SalisError): void {
    this.options.onError?.(error);
  }

  /**
   * Destroy the instance and clean up
   */
  destroy(): void {
    this.close();
  }
}
