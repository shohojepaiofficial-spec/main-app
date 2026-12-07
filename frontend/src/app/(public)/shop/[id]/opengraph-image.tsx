import { ImageResponse } from "next/og";
import { getProductById } from "@/services/productService";
import { getActivePromoCodes } from "@/services/promoService";
import { pickProductPromo } from "@/lib/promo";
import { toUploadUrl } from "@/lib/api";
import { SITE_NAME, SITE_URL } from "@/lib/seo";

const LOGO_URL = `${SITE_URL}/logo-icon-white.png`;

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#12141a";
const CREAM = "#f7f3ee";
const MUTED = "#9aa0ac";
const PRIMARY = "#15914f";

// Deliberately not @/lib/currency's formatCurrency: next/og's renderer
// (Satori) only draws glyphs from fonts explicitly handed to it, and no font
// bundled anywhere in this project covers the Bengali-script ৳ glyph — a
// browser can fall back to an OS font for an unknown glyph, Satori can't.
// Rather than source and commit a new font just for this one symbol, this
// generated image's own text uses "Tk" — every real price display on the
// site keeps showing ৳ exactly as before.
const ogPrice = (amount: number) => `Tk ${Math.round(amount)}`;

function fallbackImage(alt: string) {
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
          gap: 24,
          background: INK,
        }}
      >
        <div
          style={{
            display: "flex",
            width: 96,
            height: 96,
            borderRadius: "50%",
            alignItems: "center",
            justifyContent: "center",
            background: PRIMARY,
          }}
        >
          <img src={LOGO_URL} alt="" width={48} height={33} />
        </div>
        <div style={{ fontSize: 48, fontWeight: 800, color: CREAM }}>{alt}</div>
      </div>
    ),
    size
  );
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProductById(id);
  if (!product) return fallbackImage(SITE_NAME);

  const activePromos = await getActivePromoCodes();
  const promo = pickProductPromo(activePromos, product._id);
  const discountedPrice = promo
    ? promo.discountType === "percentage"
      ? product.price * (1 - promo.value / 100)
      : Math.max(0, product.price - promo.value)
    : undefined;
  const badge = promo
    ? promo.discountType === "percentage"
      ? `${promo.value}% OFF`
      : `${ogPrice(promo.value)} OFF`
    : undefined;

  const photo = product.images[0] ? toUploadUrl(product.images[0]) : undefined;
  // Long product names would otherwise overflow a fixed-height card — Satori
  // has no line-clamp support, so this is a plain, generous character cap.
  const title = product.name.length > 70 ? `${product.name.slice(0, 67)}...` : product.name;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: INK }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: photo ? "55%" : "100%",
            height: "100%",
            padding: "56px 64px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                display: "flex",
                width: 44,
                height: 44,
                borderRadius: "50%",
                alignItems: "center",
                justifyContent: "center",
                background: PRIMARY,
              }}
            >
              <img src={LOGO_URL} alt="" width={22} height={15} />
            </div>
            <div style={{ fontSize: 24, fontWeight: 700, color: CREAM }}>{SITE_NAME}</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div
              style={{
                fontSize: 52,
                fontWeight: 800,
                lineHeight: 1.1,
                color: CREAM,
                display: "flex",
              }}
            >
              {title}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              {discountedPrice !== undefined ? (
                <>
                  <div style={{ fontSize: 44, fontWeight: 800, color: PRIMARY, display: "flex" }}>
                    {ogPrice(discountedPrice)}
                  </div>
                  <div
                    style={{
                      fontSize: 26,
                      color: MUTED,
                      textDecoration: "line-through",
                      display: "flex",
                    }}
                  >
                    {ogPrice(product.price)}
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 44, fontWeight: 800, color: PRIMARY, display: "flex" }}>
                  {ogPrice(product.price)}
                </div>
              )}
            </div>

            {badge && (
              <div
                style={{
                  display: "flex",
                  alignSelf: "flex-start",
                  padding: "10px 22px",
                  borderRadius: 999,
                  fontSize: 22,
                  fontWeight: 700,
                  color: "#1a0f08",
                  background: `linear-gradient(120deg, ${PRIMARY}, #7be3a8)`,
                }}
              >
                {badge}
              </div>
            )}
          </div>

          <div style={{ fontSize: 20, color: MUTED, display: "flex" }}>Shop now at {SITE_NAME}</div>
        </div>

        {photo && (
          <div style={{ display: "flex", width: "45%", height: "100%" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
        )}
      </div>
    ),
    size
  );
}
