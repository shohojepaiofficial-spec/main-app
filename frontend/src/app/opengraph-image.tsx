import { ImageResponse } from "next/og";
import { SITE_NAME, SITE_DESCRIPTION } from "@/lib/seo";
import { OG_SIZE, OG_CONTENT_TYPE, OG_INK, OG_CREAM, OG_MUTED, OG_PRIMARY, OG_LOGO_URL } from "@/lib/ogImage";

// The default social-preview image for every page that doesn't generate its
// own (product pages have their own, photo-driven opengraph-image.tsx under
// shop/[id]) — the homepage, shop listing, about/contact/returns/etc. Same
// brand system as the product one (ink background, primary-green glow,
// logo badge) so a plain page's share card still looks vibrant instead of
// the flat static image this replaced.
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 28,
          background: OG_INK,
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: "-20%",
            left: "-10%",
            width: "55%",
            height: "55%",
            borderRadius: "50%",
            // Satori's CSS subset doesn't support color-mix() — plain rgba.
            background: "radial-gradient(circle, rgba(21,145,79,0.35), transparent 70%)",
          }}
        />
        <div
          style={{
            display: "flex",
            width: 140,
            height: 140,
            borderRadius: "50%",
            alignItems: "center",
            justifyContent: "center",
            background: `linear-gradient(120deg, ${OG_PRIMARY}, #7be3a8)`,
            boxShadow: "0 20px 50px rgba(21,145,79,0.45)",
          }}
        >
          <img src={OG_LOGO_URL} alt="" width={70} height={48} />
        </div>
        <div style={{ fontSize: 64, fontWeight: 800, color: OG_CREAM, display: "flex" }}>{SITE_NAME}</div>
        <div style={{ fontSize: 26, color: OG_MUTED, maxWidth: 760, textAlign: "center", display: "flex" }}>
          {SITE_DESCRIPTION}
        </div>
      </div>
    ),
    size
  );
}
