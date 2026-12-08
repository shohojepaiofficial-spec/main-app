import { ImageResponse } from "next/og";
import { getProductById } from "@/services/productService";
import { getActivePromoCodes } from "@/services/promoService";
import { pickProductPromo } from "@/lib/promo";
import { toUploadUrl } from "@/lib/api";
import { SITE_NAME } from "@/lib/seo";
import { OG_SIZE, OG_CONTENT_TYPE, OG_INK, OG_CREAM, OG_MUTED, OG_PRIMARY, OG_LOGO_URL, toOgCompatibleImageUrl, toJpegResponse } from "@/lib/ogImage";

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

// Deliberately not @/lib/currency's formatCurrency: next/og's renderer
// (Satori) only draws glyphs from fonts explicitly handed to it, and no font
// bundled anywhere in this project covers the Bengali-script ৳ glyph — a
// browser can fall back to an OS font for an unknown glyph, Satori can't.
// Rather than source and commit a new font just for this one symbol, this
// generated image's own text uses "Tk" — every real price display on the
// site keeps showing ৳ exactly as before.
const ogPrice = (amount: number) => `Tk ${Math.round(amount)}`;

function fallbackImage(alt: string) {
  return toJpegResponse(new ImageResponse(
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
          background: OG_INK,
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
            background: OG_PRIMARY,
          }}
        >
          <img src={OG_LOGO_URL} alt="" width={48} height={33} />
        </div>
        <div style={{ fontSize: 48, fontWeight: 800, color: OG_CREAM }}>{alt}</div>
      </div>
    ),
    size
  ));
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // In parallel, not sequential — these are independent fetches, and every
  // bit of latency here matters: link-preview crawlers (WhatsApp's
  // especially) time out much faster than a browser tab would.
  const [product, activePromos] = await Promise.all([getProductById(id), getActivePromoCodes()]);
  if (!product) return fallbackImage(SITE_NAME);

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

  const photo = product.images[0] ? toOgCompatibleImageUrl(toUploadUrl(product.images[0])) : undefined;
  // product.name is always "<Bangla name> | <English name>". Satori has no
  // Bangla script shaping (it draws glyphs in raw Unicode order, so
  // pre-base vowel signs render in the wrong place — e.g. "একাডেমিক" comes
  // out "একাডেমকি") — so this image only ever shows the English half.
  const englishName = product.name.split("|").pop()?.trim() || product.name;
  // Long product names would otherwise overflow a fixed-height card — Satori
  // has no line-clamp support, so this is a plain, generous character cap.
  const title = englishName.length > 70 ? `${englishName.slice(0, 67)}...` : englishName;

  return toJpegResponse(new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: OG_INK }}>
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
                background: OG_PRIMARY,
              }}
            >
              <img src={OG_LOGO_URL} alt="" width={22} height={15} />
            </div>
            <div style={{ fontSize: 24, fontWeight: 700, color: OG_CREAM }}>{SITE_NAME}</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div
              style={{
                fontSize: 52,
                fontWeight: 800,
                lineHeight: 1.1,
                color: OG_CREAM,
                display: "flex",
              }}
            >
              {title}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              {discountedPrice !== undefined ? (
                <>
                  <div style={{ fontSize: 44, fontWeight: 800, color: OG_PRIMARY, display: "flex" }}>
                    {ogPrice(discountedPrice)}
                  </div>
                  <div
                    style={{
                      fontSize: 26,
                      color: OG_MUTED,
                      textDecoration: "line-through",
                      display: "flex",
                    }}
                  >
                    {ogPrice(product.price)}
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 44, fontWeight: 800, color: OG_PRIMARY, display: "flex" }}>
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
                  background: `linear-gradient(120deg, ${OG_PRIMARY}, #7be3a8)`,
                }}
              >
                {badge}
              </div>
            )}
          </div>

          <div style={{ fontSize: 20, color: OG_MUTED, display: "flex" }}>Shop now at {SITE_NAME}</div>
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
  ));
}
