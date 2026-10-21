/** Presentation preflight only; canonical action validation remains in the reducer. */
export function actionReasonMissing(action: string | null, reason: string) {
  return (action === "cancelled" || action === "extended") && !reason.trim();
}
