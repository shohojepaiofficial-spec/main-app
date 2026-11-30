// Cross-origin Cloudinary/local upload URLs can't just be `<a download>`'d —
// browsers only honor the `download` attribute's filename (and some older
// ones ignore it entirely) for same-origin links, otherwise they just
// navigate. Fetching as a blob and downloading that object URL works
// regardless of origin and always gets the filename right.
async function downloadOne(url: string, filename: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}`);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

function extensionFromUrl(url: string): string {
  const match = /\.(jpg|jpeg|png|webp|gif|avif)(?:\?|$)/i.exec(url);
  return match ? match[1].toLowerCase() : "jpg";
}

export function filenameFor(baseName: string, index: number, url: string): string {
  const safeBase = baseName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "photo";
  return `${safeBase}-${index + 1}.${extensionFromUrl(url)}`;
}

export async function downloadImage(url: string, filename: string): Promise<void> {
  await downloadOne(url, filename);
}

// Sequential, not parallel/zipped — a plain loop with a short pause between
// each trigger so the browser doesn't treat a burst of simultaneous
// downloads as a popup-spam pattern and block the later ones. No zip
// dependency needed for the handful of images a gallery share realistically
// has selected at once.
export async function downloadImages(
  items: { url: string; filename: string }[],
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  for (let i = 0; i < items.length; i++) {
    await downloadOne(items[i].url, items[i].filename);
    onProgress?.(i + 1, items.length);
    if (i < items.length - 1) await new Promise((r) => setTimeout(r, 250));
  }
}
