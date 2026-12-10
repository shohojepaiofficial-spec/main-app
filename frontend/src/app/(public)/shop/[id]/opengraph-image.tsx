import { ImageResponse } from "next/og";
import { getProductById } from "@/services/productService";
import { toUploadUrl } from "@/lib/api";
import { SITE_NAME } from "@/lib/seo";
import { OG_SIZE, OG_CONTENT_TYPE, OG_INK, OG_CREAM, OG_PRIMARY, OG_LOGO_URL, toOgCompatibleImageUrl, toJpegResponse } from "@/lib/ogImage";

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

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
  const product = await getProductById(id);
  if (!product) return fallbackImage(SITE_NAME);

  const photo = product.images[0] ? toOgCompatibleImageUrl(toUploadUrl(product.images[0])) : undefined;
  if (!photo) return fallbackImage(SITE_NAME);

  return toJpegResponse(new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: OG_INK }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />

        <div
          style={{
            position: "absolute",
            top: 32,
            left: 32,
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "10px 18px 10px 10px",
            borderRadius: 999,
            background: "rgba(18, 20, 26, 0.72)",
          }}
        >
          <div
            style={{
              display: "flex",
              width: 36,
              height: 36,
              borderRadius: "50%",
              alignItems: "center",
              justifyContent: "center",
              background: OG_PRIMARY,
            }}
          >
            <img src={OG_LOGO_URL} alt="" width={18} height={12} />
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, color: OG_CREAM }}>{SITE_NAME}</div>
        </div>
      </div>
    ),
    size
  ));
}
