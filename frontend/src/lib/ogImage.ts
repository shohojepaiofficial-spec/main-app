import type { ImageResponse } from "next/og";
import sharp from "sharp";
import { SITE_URL } from "@/lib/seo";

// Shared by the product page's opengraph-image.tsx (next/og ImageResponse)
// so its generated social-preview image matches the static default one in
// public/og-image.jpg (built by scripts/build-og-image.mjs).
export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/jpeg";

// next/og's ImageResponse always rasterizes to PNG, which is lossless and
// huge for a photo-heavy card (the product OG image was 800KB+). Facebook's
// own Sharing Debugger doesn't care, but WhatsApp silently drops the image
// from its link preview — title/description still show — once a preview
// image gets much past a few hundred KB. Re-encoding as a JPEG cuts a
// photo-heavy 1200x630 card down to well under 150KB with no visible
// quality loss.
export async function toJpegResponse(imageResponse: ImageResponse): Promise<Response> {
  const png = Buffer.from(await imageResponse.arrayBuffer());
  const jpeg = await sharp(png).jpeg({ quality: 82 }).toBuffer();
  return new Response(jpeg, {
    headers: {
      "content-type": OG_CONTENT_TYPE,
      // Without an explicit Content-Length, Next/the proxy in front of it
      // sent this as chunked transfer-encoding with no Cache-Control at
      // all — unlike the static default image (which has both, plus an
      // ETag, from being served as a plain file). Link-preview crawlers
      // (WhatsApp's especially) are far stricter about fetch time and
      // response shape than a browser or Facebook's own Sharing Debugger;
      // a known length lets them decide upfront whether to even download
      // it, and caching means the 2nd+ crawler hit doesn't re-run the DB
      // fetch + Satori render + JPEG encode from scratch within whatever
      // short timeout that crawler enforces.
      "content-length": String(jpeg.length),
      "cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400",
    },
  });
}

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
