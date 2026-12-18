"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Pencil, Trash2, Loader2, Plus, Star, X, Megaphone, History, Images, StickyNote, EyeOff } from "lucide-react";
import { useRequirePermission } from "@/controllers/useRequirePermission";
import { useAuthController } from "@/controllers/useAuthController";
import { useAdminProducts, ProductFilters } from "@/controllers/useAdminProducts";
import { useDebouncedValue } from "@/controllers/useDebouncedValue";
import { ProductFormModal } from "@/views/ProductFormModal";
import { StockHistoryModal } from "@/views/StockHistoryModal";
import { ProductNotesModal } from "@/views/ProductNotesModal";
import { Pagination } from "@/views/Pagination";
import { toUploadUrl } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { confirmDialog } from "@/lib/confirm";
import { formatPriceRange, hasVariants } from "@/lib/variants";
import { Product } from "@/models";

const inputClass =
  "rounded-md border border-border bg-surface px-2 py-1.5 text-sm text-foreground";

// Same "running low" line the server uses (utils/lowStock.ts).
const LOW_STOCK_THRESHOLD = 5;

// A product's total stock can look healthy while individual sizes/colors
// have run out or are running low — this flags those under the total.
function VariantStockNote({ soldOut, low }: { soldOut: number; low: number }) {
  return (
    <>
      {soldOut > 0 && (
        <span className="block text-xs text-red-600">
          {soldOut} variant{soldOut === 1 ? "" : "s"} sold out
        </span>
      )}
      {low > 0 && (
        <span className="block text-xs text-yellow-700">
          {low} variant{low === 1 ? "" : "s"} running low
        </span>
      )}
    </>
  );
}

function ProductFilterBar({
  categories,
  filters,
  onChange,
}: {
  categories: string[];
  filters: ProductFilters;
  onChange: (next: ProductFilters) => void;
}) {
  const [searchInput, setSearchInput] = useState(filters.search ?? "");
  const debouncedSearch = useDebouncedValue(searchInput);

  useEffect(() => {
    if (debouncedSearch !== (filters.search ?? "")) {
      onChange({ ...filters, search: debouncedSearch || undefined });
    }
    // Only fire when the debounced value settles, not on every filters change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const hasActiveFilters =
    !!filters.search || !!filters.category || !!filters.stockStatus || !!filters.deliveryType || !!filters.dateFrom || !!filters.dateTo;

  const clearAll = () => {
    setSearchInput("");
    onChange({});
  };

  return (
    <div className="mb-4 flex flex-wrap items-end gap-3 rounded-md border border-border bg-background p-3">
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted">Search</label>
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Product name..."
          className={`${inputClass} w-44`}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted">Category</label>
        <select
          value={filters.category ?? ""}
          onChange={(e) => onChange({ ...filters, category: e.target.value || undefined })}
          className={inputClass}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted">Stock</label>
        <select
          value={filters.stockStatus ?? ""}
          onChange={(e) =>
            onChange({ ...filters, stockStatus: (e.target.value || undefined) as ProductFilters["stockStatus"] })
          }
          className={inputClass}
        >
          <option value="">All stock levels</option>
          <option value="in_stock">In stock</option>
          <option value="low_stock">Low stock</option>
          <option value="out_of_stock">Out of stock</option>
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted">Delivery</label>
        <select
          value={filters.deliveryType ?? ""}
          onChange={(e) =>
            onChange({ ...filters, deliveryType: (e.target.value || undefined) as ProductFilters["deliveryType"] })
          }
          className={inputClass}
        >
          <option value="">Any delivery fee</option>
          <option value="free">Free delivery</option>
          <option value="paid">Paid delivery</option>
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted">Added from</label>
        <input
          type="date"
          value={filters.dateFrom ?? ""}
          onChange={(e) => onChange({ ...filters, dateFrom: e.target.value || undefined })}
          className={inputClass}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted">Added to</label>
        <input
          type="date"
          value={filters.dateTo ?? ""}
          onChange={(e) => onChange({ ...filters, dateTo: e.target.value || undefined })}
          className={inputClass}
        />
      </div>
      {hasActiveFilters && (
        <button
          onClick={clearAll}
          className="flex items-center gap-1 rounded-md px-2 py-1.5 text-sm text-muted hover:text-foreground"
        >
          <X size={14} /> Clear filters
        </button>
      )}
    </div>
  );
}

export function AdminProductsView() {
  const { isChecking, isAllowed } = useRequirePermission("products:manage");
  const { hasPermission } = useAuthController();
  const canManageAds = hasPermission("ads:manage");
  const {
    products,
    isLoading,
    deletingId,
    remove,
    upsert,
    categories,
    categoryOptions,
    filters,
    setFilters,
    page,
    totalPages,
    setPage,
  } = useAdminProducts();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [notesProduct, setNotesProduct] = useState<Product | null>(null);

  if (isChecking || !isAllowed) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted">
        Checking your session...
      </div>
    );
  }

  const openAddForm = () => {
    setEditingProduct(null);
    setIsFormOpen(true);
  };

  const openEditForm = (product: Product) => {
    setEditingProduct(product);
    setIsFormOpen(true);
  };

  const onDelete = async (product: Product) => {
    const confirmed = await confirmDialog(`Delete "${product.name}"? This can't be undone.`, {
      title: "Delete product",
      confirmLabel: "Delete",
      danger: true,
    });
    if (confirmed) remove(product._id);
  };

  return (
    <main className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold mb-1">Manage products</h1>
          <p className="text-sm text-muted">Add, edit, and remove products from the catalog.</p>
        </div>
        <button
          onClick={openAddForm}
          className="flex items-center gap-1.5 bg-primary text-primary-foreground rounded-md px-3 py-2 text-sm font-medium hover:bg-primary-hover"
        >
          <Plus size={16} /> Add product
        </button>
      </div>

      <ProductFilterBar categories={categories} filters={filters} onChange={setFilters} />

      {isLoading ? (
        <p className="text-sm text-muted">Loading products...</p>
      ) : products.length === 0 ? (
        <p className="text-sm text-muted">
          {Object.values(filters).some(Boolean)
            ? "No products match these filters."
            : "No products yet — add your first one."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-border bg-background text-xs uppercase text-muted">
                <th className="py-2 pl-4 pr-4 font-medium">Product</th>
                <th className="py-2 pr-4 font-medium">Category</th>
                <th className="py-2 pr-4 font-medium">Price</th>
                <th className="py-2 pr-4 font-medium">Delivery (in/out)</th>
                <th className="py-2 pr-4 font-medium">Stock</th>
                <th className="py-2 pr-4 font-medium">Order</th>
                <th className="py-2 pr-4 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product._id} className="border-b border-border last:border-b-0">
                  <td className="py-3 pl-4 pr-4 align-top">
                    <div className="flex items-center gap-3">
                      {product.images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={toUploadUrl(product.images[0])}
                          alt=""
                          className="w-10 h-10 rounded object-cover border border-border shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded bg-background border border-border shrink-0" />
                      )}
                      <div>
                        <p className="flex items-center gap-1 text-sm font-medium">
                          {product.name}
                          {product.isFeatured && (
                            <Star size={12} className="fill-primary text-primary" aria-label="Featured" />
                          )}
                          {product.isActive === false && (
                            <span className="flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-[10px] uppercase text-muted">
                              <EyeOff size={10} /> Off
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted">
                          {product.images.length} image{product.images.length === 1 ? "" : "s"}
                          {hasVariants(product) &&
                            ` · ${product.variants!.length} variant${product.variants!.length === 1 ? "" : "s"}`}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-4 align-top text-sm text-muted">{product.category}</td>
                  <td className="py-3 pr-4 align-top text-sm">{formatPriceRange(product)}</td>
                  <td className="py-3 pr-4 align-top text-sm">
                    {product.deliveryFeeInsideCity > 0 ? formatCurrency(product.deliveryFeeInsideCity) : "Free"} /{" "}
                    {product.deliveryFeeOutsideCity > 0 ? formatCurrency(product.deliveryFeeOutsideCity) : "Free"}
                  </td>
                  <td className="py-3 pr-4 align-top text-sm">
                    {product.stock}
                    {hasVariants(product) && (
                      <VariantStockNote
                        soldOut={product.variants!.filter((v) => v.stock === 0).length}
                        low={product.variants!.filter((v) => v.stock > 0 && v.stock <= LOW_STOCK_THRESHOLD).length}
                      />
                    )}
                    {product.preorder?.enabled && (
                      <p className="text-xs font-medium text-primary">
                        Pre-order · {product.preorder.reserved}
                        {product.preorder.limit ? ` / ${product.preorder.limit}` : ""} taken
                      </p>
                    )}
                  </td>
                  <td className="py-3 pr-4 align-top text-sm text-muted">{product.displayOrder ?? 0}</td>
                  <td className="py-3 pr-4 align-top">
                    <div className="flex items-center gap-3">
                      <Link
                        href={`/admin/products/${product._id}/gallery`}
                        aria-label={`Photo gallery for ${product.name}`}
                        title="Photo gallery"
                        className="text-muted hover:text-foreground"
                      >
                        <Images size={16} />
                      </Link>
                      {canManageAds && (
                        <Link
                          href={`/admin/ads?productId=${product._id}`}
                          aria-label={`Create ad for ${product.name}`}
                          title="Create ad"
                          className="text-muted hover:text-foreground"
                        >
                          <Megaphone size={16} />
                        </Link>
                      )}
                      <button
                        onClick={() => setHistoryProduct(product)}
                        aria-label={`Stock history for ${product.name}`}
                        title="Stock history"
                        className="text-muted hover:text-foreground"
                      >
                        <History size={16} />
                      </button>
                      <button
                        onClick={() => setNotesProduct(product)}
                        aria-label={`Notes for ${product.name}`}
                        title="Notes"
                        className="text-muted hover:text-foreground"
                      >
                        <StickyNote size={16} />
                      </button>
                      <button
                        onClick={() => openEditForm(product)}
                        aria-label={`Edit ${product.name}`}
                        className="text-muted hover:text-foreground"
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        onClick={() => onDelete(product)}
                        disabled={deletingId === product._id}
                        aria-label={`Delete ${product.name}`}
                        className="text-red-600 hover:text-red-700 disabled:opacity-50"
                      >
                        {deletingId === product._id ? (
                          <Loader2 className="animate-spin" size={16} />
                        ) : (
                          <Trash2 size={16} />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} onChange={setPage} />

      <ProductFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        editingProduct={editingProduct}
        categories={categoryOptions}
        onSaved={upsert}
      />

      <StockHistoryModal product={historyProduct} onClose={() => setHistoryProduct(null)} />
      <ProductNotesModal product={notesProduct} onClose={() => setNotesProduct(null)} />
    </main>
  );
}
