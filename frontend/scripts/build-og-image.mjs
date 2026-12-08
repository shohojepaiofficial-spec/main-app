// One-off generator for the static sitewide OG image (public/og-image.jpg).
// Not run at request time or build time — re-run manually with
// `node scripts/build-og-image.mjs` whenever the hero banner photo or
// brand copy changes, then commit the resulting JPEG.
// JPEG, not PNG: a photo-heavy PNG from this came out at 400KB+, and
// WhatsApp's link-preview crawler silently drops the image (title/
// description still show) once it gets much past a few hundred KB, even
// though Facebook's own Sharing Debugger doesn't mind. JPEG gets the same
// photo under 150KB with no visible quality loss.
import sharp from "sharp";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WIDTH = 1200;
const HEIGHT = 630;

const INK = "#12141a";
const CREAM = "#f7f3ee";
const PRIMARY = "#15914f";

async function main() {
  const bannerPath = path.join(__dirname, "og-source", "hero-banner.jpg");
  const logoPath = path.join(__dirname, "..", "public", "logo-icon-white.png");

  const background = await sharp(bannerPath)
    .resize(WIDTH, HEIGHT, { fit: "cover", position: "centre" })
    .toBuffer();

  const logo = await sharp(logoPath).resize(56, 38).toBuffer();

  const overlaySvg = Buffer.from(`
    <svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="fade" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="${INK}" stop-opacity="0.95" />
          <stop offset="55%" stop-color="${INK}" stop-opacity="0.55" />
          <stop offset="100%" stop-color="${INK}" stop-opacity="0" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" fill="url(#fade)" />
      <circle cx="78" cy="78" r="40" fill="url(#badge)" />
      <defs>
        <linearGradient id="badge" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${PRIMARY}" />
          <stop offset="100%" stop-color="#7be3a8" />
        </linearGradient>
      </defs>
      <text x="136" y="90" font-family="Arial, sans-serif" font-size="34" font-weight="700" fill="${CREAM}">Shohoje Pai</text>
      <text x="64" y="520" font-family="Arial, sans-serif" font-size="56" font-weight="800" fill="${CREAM}">Shop Easy. Live Easy</text>
      <text x="64" y="568" font-family="Arial, sans-serif" font-size="26" fill="#cfd3da">Quality products, cash on delivery, fast shipping</text>
    </svg>
  `);

  const logoComposite = { input: logo, left: 50, top: 59 };
  const overlayComposite = { input: overlaySvg, left: 0, top: 0 };

  const outPath = path.join(__dirname, "..", "public", "og-image.jpg");
  await sharp(background)
    .composite([overlayComposite, logoComposite])
    .jpeg({ quality: 82 })
    .toFile(outPath);

  console.log("Wrote", outPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
