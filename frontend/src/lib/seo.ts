export const SITE_NAME = "Shohoje Pai";
export const SITE_DESCRIPTION =
  "Shop quality products online — new arrivals, seasonal sales, and fast shipping.";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

// Next.js's metadata resolver doesn't deep-merge openGraph/twitter fields —
// once a page defines its own openGraph object (any of them, even just for
// title/description), it REPLACES the root layout's whole openGraph object
// rather than filling in the gaps. The layout's default `images` never
// carried over to any page that sets its own openGraph, so every static
// page (about, privacy, contact, /shop, ...) had zero og:image. Every page
// that defines its own openGraph must spread this in explicitly, unless it
// has its own file-convention opengraph-image.tsx (only shop/[id] does).
export const DEFAULT_OG_IMAGE = { url: "/og-image.jpg", width: 1200, height: 630 };

// The store's home city (what "inside city" delivery fees/locations are
// relative to) used to be hardcoded here too, duplicating server's
// utils/store.ts#STORE_CITY. Now fetched from GET /api/config instead — see
// services/configService.ts#getStoreCity.
