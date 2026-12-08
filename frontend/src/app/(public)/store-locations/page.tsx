import type { Metadata } from "next";
import { getStoreLocations } from "@/services/storeLocationService";
import { StoreLocationsView } from "@/views/StoreLocationsView";

// Render on request instead of at build time — a build-time fetch here
// raced the backend during a deploy and stopped static generation partway
// through (20 of 42 pages), most likely because this was the only public
// page fetching from a brand-new backend route while that backend was
// mid-redeploy on the same push.
export const dynamic = "force-dynamic";

const title = "Our Stores";
const description = "Find our store locations, addresses and photos.";

export const metadata: Metadata = {
  title,
  description,
  // No `images` here — app/opengraph-image.tsx generates the default
  // branded image automatically for any page that doesn't set its own.
  alternates: { canonical: "/store-locations" },
  openGraph: { title, description, url: "/store-locations" },
  twitter: { title, description },
};

export default async function StoreLocationsPage() {
  const locations = await getStoreLocations();

  return (
    <main className="mx-auto max-w-5xl px-6 pb-16 pt-[calc(var(--navbar-height)+2rem)]">
      <h1 className="mb-6 text-2xl font-semibold">Our Stores</h1>
      <StoreLocationsView locations={locations} />
    </main>
  );
}
