"use client";

import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { IMAGE_ACCEPT, imageUploadError } from "@/lib/imageUpload";
import { Search } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import * as productService from "@/services/productService";
import * as promoService from "@/services/promoService";
import * as adService from "@/services/adService";
import { toUploadUrl } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { formatPromoDiscount } from "@/lib/promo";
import { SITE_URL } from "@/lib/seo";
import { Ad, AdPlatform, AdSourceType, AppliedPromo, Product } from "@/models";

function extractErrorMessage(err: unknown, fallback: string) {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback
  );
}

const SOURCE_OPTIONS: { value: AdSourceType; label: string }[] = [
  { value: "product", label: "A product" },
  { value: "promotion", label: "A promo code" },
  { value: "custom", label: "Custom / event" },
];

const PLATFORM_OPTIONS: { value: AdPlatform; label: string; note?: string }[] = [
  { value: "facebook", label: "Facebook" },
  { value: "instagram", label: "Instagram", note: "Requires an image" },
];

// Shared by onSelectProduct (picking a product inside the form) and the
// form's initial state (arriving with a product already picked, e.g. via
// Manage Products' "Create ad" shortcut) so both start from the same copy.
function productAdCopy(product: Product) {
  return {
    title: product.name,
    // The full product description, not just the name — editable afterwards,
    // same as every other auto-filled field here.
    caption: `${product.name} — now ${formatCurrency(product.price)}!\n\n${product.description}\n\nShop now while stocks last.`,
    link: `${SITE_URL}/shop/${product._id}`,
  };
}

function ProductPicker({
  selected,
  onSelect,
}: {
  selected: Product | null;
  onSelect: (product: Product | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    if (!query.trim()) return;
    let ignore = false;
    const timer = setTimeout(() => {
      setIsSearching(true);
      productService
        .getProducts({ search: query, limit: 6 })
        .then((data) => {
          if (!ignore) setResults(data.items);
        })
        .catch(() => {})
        .finally(() => {
          if (!ignore) setIsSearching(false);
        });
    }, 300);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [query]);

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-2 rounded border border-border bg-background p-2">
        <div className="flex items-center gap-2 text-sm">
          {selected.images[0] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={toUploadUrl(selected.images[0])}
              alt=""
              className="h-8 w-8 rounded object-cover"
            />
          )}
          <span className="truncate">{selected.name}</span>
        </div>
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="shrink-0 text-xs font-medium text-primary hover:underline"
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded border border-border bg-background px-3 py-2">
        <Search size={14} className="shrink-0 text-muted" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!e.target.value.trim()) setResults([]);
          }}
          placeholder="Search products..."
          className="w-full bg-transparent text-sm outline-none"
        />
      </div>
      {query.trim() && (
        <div className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-border bg-surface shadow-lg">
          {isSearching ? (
            <p className="p-3 text-xs text-muted">Searching...</p>
          ) : results.length === 0 ? (
            <p className="p-3 text-xs text-muted">No products found</p>
          ) : (
            results.map((product) => (
              <button
                key={product._id}
                type="button"
                onClick={() => {
                  onSelect(product);
                  setQuery("");
                  setResults([]);
                }}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-background"
              >
                <span className="truncate">{product.name}</span>
                <span className="shrink-0 text-xs text-muted">{formatCurrency(product.price)}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

interface AdFormProps {
  initialProduct: Product | null;
  // Present only when reopening the drawer to edit a still-pending ad —
  // switches the form into update mode (prefilled fields, PATCH on save).
  editAd: Ad | null;
  onClose: () => void;
  onCreated: () => void;
  onUpdated: (id: string, input: adService.AdInput) => Promise<Ad>;
}

// Mounted fresh (via the `key` in AdminAdFormModal below, and the fact that
// it's only rendered at all while the drawer is open) every time the
// drawer opens, so all its state starts from the right place with no reset
// effect needed — same convention as ProductFormModal's ProductForm.
function AdForm({ initialProduct, editAd, onClose, onCreated, onUpdated }: AdFormProps) {
  const [sourceType, setSourceType] = useState<AdSourceType>(editAd?.sourceType ?? "product");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(initialProduct);
  const [activePromos, setActivePromos] = useState<AppliedPromo[]>([]);
  const [selectedPromoCode, setSelectedPromoCode] = useState(editAd?.promoCode?.code ?? "");
  const [title, setTitle] = useState(() => editAd?.title ?? (initialProduct ? productAdCopy(initialProduct).title : ""));
  const [caption, setCaption] = useState(() => editAd?.caption ?? (initialProduct ? productAdCopy(initialProduct).caption : ""));
  const [link, setLink] = useState(() => editAd?.link ?? (initialProduct ? productAdCopy(initialProduct).link : ""));
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  // Which of the product's own `images` to use, picked (multi-select) from
  // the thumbnail strip below — only meaningful while sourceType is
  // "product". Defaults to the ad's current images where those are still
  // among this product's photos, otherwise the product's first photo.
  const [selectedImages, setSelectedImages] = useState<string[]>(() => {
    if (!initialProduct) return [];
    const kept = editAd?.images.filter((img) => initialProduct.images.includes(img)) ?? [];
    return kept.length ? kept : initialProduct.images.slice(0, 1);
  });
  // The ad's current images for a promotion/custom source (no thumbnail
  // picker there), kept so "has an image" stays true in edit mode even
  // though nothing was re-uploaded this time.
  const [existingImages, setExistingImages] = useState<string[]>(
    editAd && editAd.sourceType !== "product" ? editAd.images : []
  );
  const [platforms, setPlatforms] = useState<AdPlatform[]>(editAd?.platforms ?? []);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let ignore = false;
    promoService
      .getActivePromoCodes()
      .then((data) => {
        if (!ignore) setActivePromos(data);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

  const selectedPromo = useMemo(
    () => activePromos.find((p) => p.code === selectedPromoCode) ?? null,
    [activePromos, selectedPromoCode]
  );

  // Auto-generate a starting title/caption/link from whatever's picked —
  // the admin can freely edit any of it afterwards.
  const onSelectProduct = (product: Product | null) => {
    setSelectedProduct(product);
    setSelectedImages(product?.images.slice(0, 1) ?? []);
    if (!product) return;
    const copy = productAdCopy(product);
    setTitle(copy.title);
    setCaption(copy.caption);
    setLink(copy.link);
  };

  const onSelectPromo = (code: string) => {
    setSelectedPromoCode(code);
    const promo = activePromos.find((p) => p.code === code);
    if (!promo) return;
    setTitle(`${promo.code} — ${formatPromoDiscount(promo)}`);
    setCaption(
      `Use code ${promo.code} for ${formatPromoDiscount(promo)}! Limited time only — shop now.`
    );
    // A multi-product promo has no single product to deep-link to — fall
    // back to the generic shop link with the code applied, same as a
    // sitewide promo.
    const singleProductId = promo.scope === "product" && promo.productIds?.length === 1 ? promo.productIds[0] : undefined;
    setLink(
      singleProductId
        ? `${SITE_URL}/shop/${singleProductId}?promo=${promo.code}`
        : `${SITE_URL}/shop?promo=${promo.code}`
    );
  };

  const togglePlatform = (platform: AdPlatform) => {
    setPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]
    );
  };

  const toggleProductImage = (src: string) => {
    setSelectedImages((prev) =>
      prev.includes(src) ? prev.filter((img) => img !== src) : [...prev, src]
    );
  };

  const hasImage =
    imageFiles.length > 0 || (sourceType === "product" ? selectedImages.length > 0 : existingImages.length > 0);

  const onSubmit = async () => {
    if (!title.trim() || !caption.trim()) {
      toast.error("Title and caption are required");
      return;
    }
    if (sourceType === "product" && !selectedProduct) {
      toast.error("Pick a product");
      return;
    }
    if (sourceType === "promotion" && !selectedPromo) {
      toast.error("Pick a promo code");
      return;
    }
    if (platforms.length === 0) {
      toast.error("Pick at least one platform");
      return;
    }
    if (platforms.includes("instagram") && !hasImage) {
      toast.error("Instagram posts require an image — upload one or pick a product that has one");
      return;
    }

    const input: adService.AdInput = {
      title: title.trim(),
      sourceType,
      productId: sourceType === "product" ? selectedProduct?._id : undefined,
      promoCode: sourceType === "promotion" ? selectedPromo?.code : undefined,
      caption: caption.trim(),
      link: link.trim() || undefined,
      platforms,
      images: imageFiles.length > 0 ? imageFiles : undefined,
      productImages: sourceType === "product" ? selectedImages : undefined,
    };

    setIsSubmitting(true);
    try {
      if (editAd) {
        await onUpdated(editAd._id, input);
        toast.success("Ad updated");
      } else {
        await adService.createAd(input);
        toast.success("Ad created");
        onCreated();
      }
      onClose();
    } catch (err) {
      toast.error(extractErrorMessage(err, editAd ? "Failed to update ad" : "Failed to create ad"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
        <div>
          <label className="text-sm font-medium">Based on</label>
          <div className="mt-1 flex gap-2">
            {SOURCE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setSourceType(opt.value);
                  setSelectedProduct(null);
                  setSelectedImages([]);
                  setSelectedPromoCode("");
                }}
                className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-medium ${
                  sourceType === opt.value
                    ? "border-primary bg-primary/5 text-primary"
                    : "border-border text-muted hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {sourceType === "product" && (
          <div>
            <label className="text-sm font-medium">Product</label>
            <div className="mt-1">
              <ProductPicker selected={selectedProduct} onSelect={onSelectProduct} />
            </div>
          </div>
        )}

        {sourceType === "promotion" && (
          <div>
            <label className="text-sm font-medium">Promo code</label>
            {activePromos.length === 0 ? (
              <p className="mt-1 text-xs text-muted">No active promo codes right now.</p>
            ) : (
              <select
                value={selectedPromoCode}
                onChange={(e) => onSelectPromo(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-background px-3 py-2 text-sm"
              >
                <option value="">Select a promo code</option>
                {activePromos.map((promo) => (
                  <option key={promo.code} value={promo.code}>
                    {promo.code} — {formatPromoDiscount(promo)}
                  </option>
                ))}
              </select>
            )}
            <p className="mt-1 text-xs text-muted">
              An image is pulled automatically from the promoted product, if it has one — upload
              one below to use something else.
            </p>
          </div>
        )}

        <div>
          <label className="text-sm font-medium">Internal title</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="For your own reference — not shown in the post"
            className="mt-1 w-full rounded border border-border bg-background px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="text-sm font-medium">Caption</label>
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={4}
            className="mt-1 w-full rounded border border-border bg-background px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="text-sm font-medium">Link (optional)</label>
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            className="mt-1 w-full rounded border border-border bg-background px-3 py-2 text-sm"
          />
          {platforms.includes("instagram") && link.trim() && (
            <p className="mt-1 text-xs text-amber-600">
              Instagram doesn&apos;t allow clickable links in feed posts — this link is used for Facebook only. For
              Instagram, update your bio link to point here instead, or add it as a Story with a link sticker.
            </p>
          )}
        </div>

        <div>
          <label className="text-sm font-medium">Images</label>
          <p className="mt-1 text-xs text-muted">
            Pick more than one to post a carousel (Instagram) / multi-photo post (Facebook).
          </p>

          {sourceType === "product" && selectedProduct && selectedProduct.images.length > 0 && imageFiles.length === 0 && (
            <>
              <p className="mt-1 text-xs text-muted">Pick which of this product&apos;s photos to use:</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {selectedProduct.images.map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => toggleProductImage(src)}
                    className={`relative h-14 w-14 shrink-0 overflow-hidden rounded border-2 ${
                      selectedImages.includes(src) ? "border-primary" : "border-transparent"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={toUploadUrl(src)} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-muted">Or upload different photos below instead.</p>
            </>
          )}

          {existingImages.length > 0 && imageFiles.length === 0 && (
            <div className="mt-1 flex flex-wrap items-center gap-2 rounded border border-border bg-background p-2">
              {existingImages.map((src) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={src} src={toUploadUrl(src)} alt="" className="h-10 w-10 rounded object-cover" />
              ))}
              <span className="text-xs text-muted">Current image(s) — upload below to replace them.</span>
            </div>
          )}

          {imageFiles.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center gap-2 rounded border border-border bg-background p-2">
              {imageFiles.map((file, i) => (
                <div key={i} className="relative h-14 w-14 shrink-0 overflow-hidden rounded">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={URL.createObjectURL(file)} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImageFiles((prev) => prev.filter((_, idx) => idx !== i))}
                    className="absolute right-0 top-0 rounded-bl bg-black/60 px-1 text-[10px] text-white"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}

          <input
            type="file"
            accept={IMAGE_ACCEPT}
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              for (const file of files) {
                const error = imageUploadError(file);
                if (error) {
                  toast.error(error);
                  e.target.value = "";
                  return;
                }
              }
              if (files.length === 0) return;
              setImageFiles((prev) => [...prev, ...files]);
              setExistingImages([]);
              e.target.value = "";
            }}
            className="mt-1 text-sm"
          />
        </div>

        <div>
          <label className="text-sm font-medium">Post to</label>
          <div className="mt-1 flex flex-col gap-1">
            {PLATFORM_OPTIONS.map((opt) => (
              <label key={opt.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={platforms.includes(opt.value)}
                  onChange={() => togglePlatform(opt.value)}
                />
                {opt.label}
                {opt.note && <span className="text-xs text-muted">({opt.note})</span>}
              </label>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onSubmit}
          disabled={isSubmitting}
          className="self-start rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {isSubmitting ? "Saving..." : "Save ad"}
        </button>
      </div>
  );
}

interface AdminAdFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
  onUpdated: (id: string, input: adService.AdInput) => Promise<Ad>;
  // Pre-fills the form with a product already picked — e.g. Manage
  // Products' "Create ad" shortcut.
  initialProduct?: Product | null;
  // The still-pending ad being edited, if any — switches the form into
  // update mode.
  editAd?: Ad | null;
}

export function AdminAdFormModal({
  isOpen,
  onClose,
  onCreated,
  onUpdated,
  initialProduct,
  editAd,
}: AdminAdFormModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={editAd ? "Edit ad" : "New ad"} widthClassName="max-w-lg">
      {isOpen && (
        <AdForm
          key={editAd?._id ?? initialProduct?._id ?? "new"}
          initialProduct={initialProduct ?? null}
          editAd={editAd ?? null}
          onClose={onClose}
          onCreated={onCreated}
          onUpdated={onUpdated}
        />
      )}
    </Modal>
  );
}
