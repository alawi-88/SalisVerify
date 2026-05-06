/**
 * Salis Apply Embed SDK
 *
 * Embed verification forms as modal overlays on your website.
 *
 * @example
 * ```html
 * <script src="https://salisverify.com/sdk/salis-apply.js"></script>
 * <script>
 *   const apply = new SalisApply({
 *     slug: 'kyb-verification',
 *     theme: 'dark',
 *     onComplete: function(result) {
 *       console.log('Verification result:', result.decision);
 *     }
 *   });
 *
 *   document.getElementById('verify-btn').onclick = function() {
 *     apply.open();
 *   };
 * </script>
 * ```
 *
 * @packageDocumentation
 */

export { SalisApply } from './salis-apply';
export type {
  SalisApplyOptions,
  CompletionResult,
  SalisError,
  Theme,
  Decision,
} from './types';

// Default export for UMD builds
import { SalisApply } from './salis-apply';
export default SalisApply;
