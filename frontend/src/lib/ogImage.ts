import { SITE_URL } from "@/lib/seo";

// Shared across every next/og ImageResponse route (opengraph-image.tsx
// files) so the generated social-preview images read as one brand system
// instead of each route picking its own colors.
export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

export const OG_INK = "#12141a";
export const OG_CREAM = "#f7f3ee";
export const OG_MUTED = "#9aa0ac";
export const OG_PRIMARY = "#15914f";

// next/og's renderer (Satori) needs an absolute URL for <img src> — it has
// no browser-style base URL to resolve a relative "/logo-icon-white.png"
// against.
export const OG_LOGO_URL = `${SITE_URL}/logo-icon-white.png`;
