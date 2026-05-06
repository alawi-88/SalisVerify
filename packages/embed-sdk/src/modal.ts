import type { ModalElements, Theme } from './types';

/**
 * Create modal DOM elements
 */
export function createModalElements(zIndex: number, theme: Theme): ModalElements {
  // Create overlay
  const overlay = document.createElement('div');
  overlay.id = 'salis-apply-overlay';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.75);
    z-index: ${zIndex};
    display: flex;
    align-items: center;
    justify-content: center;
    opacity: 0;
    transition: opacity 0.2s ease-out;
    backdrop-filter: blur(4px);
  `;

  // Create container
  const container = document.createElement('div');
  container.id = 'salis-apply-container';
  container.style.cssText = `
    position: relative;
    width: 90%;
    max-width: 560px;
    height: 90%;
    max-height: 720px;
    background: ${theme === 'light' ? '#ffffff' : '#0f172a'};
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
    transform: scale(0.95) translateY(10px);
    transition: transform 0.2s ease-out;
  `;

  // Create close button
  const closeButton = document.createElement('button');
  closeButton.id = 'salis-apply-close';
  closeButton.innerHTML = `
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M18 6L6 18M6 6l12 12"/>
    </svg>
  `;
  closeButton.style.cssText = `
    position: absolute;
    top: 12px;
    right: 12px;
    width: 36px;
    height: 36px;
    border: none;
    background: ${theme === 'light' ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.1)'};
    border-radius: 50%;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    color: ${theme === 'light' ? '#374151' : '#94a3b8'};
    z-index: 10;
    transition: background 0.15s ease, color 0.15s ease;
  `;
  closeButton.onmouseover = () => {
    closeButton.style.background = theme === 'light' ? 'rgba(0, 0, 0, 0.2)' : 'rgba(255, 255, 255, 0.2)';
    closeButton.style.color = theme === 'light' ? '#111827' : '#f1f5f9';
  };
  closeButton.onmouseout = () => {
    closeButton.style.background = theme === 'light' ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.1)';
    closeButton.style.color = theme === 'light' ? '#374151' : '#94a3b8';
  };

  // Create iframe
  const iframe = document.createElement('iframe');
  iframe.id = 'salis-apply-frame';
  iframe.style.cssText = `
    width: 100%;
    height: 100%;
    border: none;
  `;
  iframe.allow = 'clipboard-write';

  // Assemble
  container.appendChild(closeButton);
  container.appendChild(iframe);
  overlay.appendChild(container);

  return { overlay, container, iframe, closeButton };
}

/**
 * Show modal with animation
 */
export function showModal(elements: ModalElements): void {
  document.body.appendChild(elements.overlay);
  document.body.style.overflow = 'hidden';

  // Trigger animation
  requestAnimationFrame(() => {
    elements.overlay.style.opacity = '1';
    elements.container.style.transform = 'scale(1) translateY(0)';
  });
}

/**
 * Hide modal with animation
 */
export function hideModal(elements: ModalElements): Promise<void> {
  return new Promise((resolve) => {
    elements.overlay.style.opacity = '0';
    elements.container.style.transform = 'scale(0.95) translateY(10px)';

    setTimeout(() => {
      if (elements.overlay.parentNode) {
        elements.overlay.parentNode.removeChild(elements.overlay);
      }
      document.body.style.overflow = '';
      resolve();
    }, 200);
  });
}

/**
 * Add custom CSS to the page
 */
export function injectCustomCss(css: string): HTMLStyleElement {
  const style = document.createElement('style');
  style.id = 'salis-apply-custom-css';
  style.textContent = css;
  document.head.appendChild(style);
  return style;
}

/**
 * Remove custom CSS from the page
 */
export function removeCustomCss(): void {
  const style = document.getElementById('salis-apply-custom-css');
  if (style) {
    style.parentNode?.removeChild(style);
  }
}
