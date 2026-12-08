import type { Metadata } from "next";
import { getProductCategories } from "@/services/productService";
import { CategoryTile } from "@/views/CategoryTile";
import { T } from "@/components/ui/T";
import { DEFAULT_OG_IMAGE } from "@/lib/seo";

const title = "Categories";
const description = "Explore products by category.";

export const metadata: Metadata = {
  title,
  description,
  // Explicit images: Next doesn't merge openGraph.images from the root
  // layout once a page sets its own openGraph object — see DEFAULT_OG_IMAGE.
  alternates: { canonical: "/categories" },
  openGraph: { title, description, url: "/categories", images: [DEFAULT_OG_IMAGE] },
  twitter: { title, description, images: [DEFAULT_OG_IMAGE.url] },
};

export default async function CategoriesPage() {
  const categories = await getProductCategories();

  return (
    <main className="mx-auto max-w-5xl px-6 pb-16 pt-[calc(var(--navbar-height)+2rem)]">
      <h1 className="mb-6 text-2xl font-semibold">
        <T k="nav.categories">Categories</T>
      </h1>
      {categories.length === 0 ? (
        <p className="text-sm text-muted">
          <T k="category.empty">No categories yet.</T>
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {categories.map(({ category, count, nameBn, image }) => (
            <CategoryTile key={category} category={category} count={count} nameBn={nameBn} image={image} />
          ))}
        </div>
      )}
    </main>
  );
}
