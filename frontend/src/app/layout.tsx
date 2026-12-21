import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Fraunces } from "next/font/google";
import Script from "next/script";
import { Toaster } from "react-hot-toast";
import { Providers } from "./providers";
import { ChatButtons } from "@/views/ChatButtons";
import { ConfirmDialog } from "@/views/ConfirmDialog";
import { SITE_NAME, SITE_DESCRIPTION, SITE_URL } from "@/lib/seo";
import { GTM_ID, isGtmConfigured } from "@/lib/gtm";
import { GA_MEASUREMENT_ID, isGaConfigured } from "@/lib/ga4";
import { getSocialLinks } from "@/services/siteSettingsService";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

// Italic-only, weight 500 — used for the hero banner's small eyebrow accent
// line (HeroSlider.tsx), nowhere else, so no need for other weights/styles.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  style: ["italic"],
  weight: ["500"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Shop Quality Products Online`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: `${SITE_NAME} — Shop Quality Products Online`,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    // Static file (public/og-image.jpg, built by scripts/build-og-image.mjs)
    // instead of a request-time generated one — the old one depended on a
    // live /banners fetch that silently failed in production (fell back to
    // a plain gradient card with no explanation). JPEG, not PNG: a PNG this
    // size (400KB+) gets dropped from WhatsApp's link preview (Meta's own
    // Sharing Debugger doesn't mind, but WhatsApp's crawler is much
    // stricter) — JPEG keeps the same photo under 150KB. Any page that
    // wants its own image (the shop product page) still sets its own via a
    // file-convention opengraph-image.tsx, which overrides this default.
    images: [{ url: "/og-image.jpg", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — Shop Quality Products Online`,
    description: SITE_DESCRIPTION,
    images: ["/og-image.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: "#15914f",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const social = await getSocialLinks();
  return (
    <html lang="en">
      {isGtmConfigured() && (
        // Google's own container snippet, loaded via next/script's
        // recommended `afterInteractive` strategy — see lib/gtm.ts.
        <Script id="gtm-base" strategy="afterInteractive">
          {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`}
        </Script>
      )}
      {isGaConfigured() && (
        // GA4's own gtag.js snippet — see lib/ga4.ts. Independent of the GTM
        // block above; a store can run either, both, or neither.
        <>
          <Script
            id="ga4-src"
            strategy="afterInteractive"
            src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
          />
          <Script id="ga4-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_MEASUREMENT_ID}');`}
          </Script>
        </>
      )}
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} ${fraunces.variable} antialiased`}
      >
        {isGtmConfigured() && (
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
            />
          </noscript>
        )}
        <Providers>
          {children}
          <ChatButtons whatsappNumber={social.whatsappNumber} facebookUrl={social.facebookUrl} />
          <ConfirmDialog />
          <Toaster position="top-center" />
        </Providers>
      </body>
    </html>
  );
}
