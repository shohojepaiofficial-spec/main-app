import { SITE_URL } from "@/lib/seo";

// Shared by the product page's opengraph-image.tsx (next/og ImageResponse)
// so its generated social-preview image matches the static default one in
// public/og-image.png (built by scripts/build-og-image.mjs).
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

// Satori can only decode PNG/JPEG (no WebP) — product photos are delivered
// from Cloudinary as .webp for the storefront's <img>/next-image usage, so
// an OG route must ask Cloudinary for a jpg instead or ImageResponse throws
// and the whole route 500s, leaving link shares with no preview image.
export const toOgCompatibleImageUrl = (url: string) =>
  /^https:\/\/res\.cloudinary\.com\//.test(url) ? url.replace(/\.webp(\?.*)?$/, ".jpg$1") : url;
