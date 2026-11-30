// Google Analytics 4 — a direct `gtag.js` snippet, independent of GTM
// (lib/gtm.ts) since a store may want GA4 without standing up a whole tag
// container. Gated by NEXT_PUBLIC_GA_MEASUREMENT_ID, same
// zero-config-required pattern as every other integration in this app.
export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

export function isGaConfigured(): boolean {
  return !!GA_MEASUREMENT_ID;
}
