"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import * as promoService from "@/services/promoService";
import * as productService from "@/services/productService";
import { useDebouncedValue } from "@/controllers/useDebouncedValue";
import { PromoCode, Product } from "@/models";

const promoSchema = z
  .object({
    code: z.string().min(2, "Code is too short"),
    discountType: z.enum(["percentage", "flat"]),
    value: z.coerce.number().min(0, "Value can't be negative"),
    scope: z.enum(["all", "product"]),
    productIds: z.array(z.string()).optional(),
    isActive: z.boolean(),
    expiresAt: z.string().optional(),
    showOnSite: z.boolean(),
    // Empty = no limit.
    maxUses: z.string().regex(/^\d*$/, "Whole number, or leave empty").optional(),
    maxUsesPerCustomer: z.string().regex(/^\d*$/, "Whole number, or leave empty").optional(),
  })
  .superRefine((values, ctx) => {
    if (values.discountType === "percentage" && values.value > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["value"],
        message: "A percentage discount can't exceed 100",
      });
    }
    if (values.scope === "product" && !values.productIds?.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["productIds"],
        message: "Pick at least one product",
      });
    }
  });

type PromoFormValues = z.infer<typeof promoSchema>;

function extractErrorMessage(err: unknown, fallback: string) {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback
  );
}

interface PromoFormProps {
  editingPromo: PromoCode | null;
  products: Product[];
  onSaved: (promo: PromoCode) => void;
  onClose: () => void;
}

// Mounted fresh (via the `key` in PromoCodeFormModal below) each time the
// drawer opens or the target changes — same pattern as ProductForm/BannerForm.
function PromoForm({ editingPromo, products, onSaved, onClose }: PromoFormProps) {
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<PromoFormValues>({
    resolver: zodResolver(promoSchema),
    defaultValues: editingPromo
      ? {
          code: editingPromo.code,
          discountType: editingPromo.discountType,
          value: editingPromo.value,
          scope: editingPromo.scope,
          productIds: editingPromo.products?.map((p) => p.id) ?? [],
          isActive: editingPromo.isActive,
          expiresAt: editingPromo.expiresAt ? editingPromo.expiresAt.slice(0, 10) : "",
          showOnSite: editingPromo.showOnSite,
          maxUses: editingPromo.maxUses ? String(editingPromo.maxUses) : "",
          maxUsesPerCustomer: editingPromo.maxUsesPerCustomer ? String(editingPromo.maxUsesPerCustomer) : "",
        }
      : {
          code: "",
          discountType: "percentage",
          value: 10,
          scope: "all",
          productIds: [],
          isActive: true,
          expiresAt: "",
          showOnSite: false,
          maxUses: "",
          maxUsesPerCustomer: "1",
        },
  });

  const scope = useWatch({ control, name: "scope" });
  const productIds = useWatch({ control, name: "productIds" }) ?? [];

  // Selected products, kept as {id, name} pairs rather than just ids — an
  // editing promo's product can be outside whatever page of `products` (or
  // whatever's currently matched by a search) is loaded, so this is the
  // only reliable source of the name to actually display for a selected
  // chip. Seeded from the promo being edited, then added to as the admin
  // searches and picks more.
  const [selectedProducts, setSelectedProducts] = useState<{ id: string; name: string }[]>(
    editingPromo?.products ?? []
  );

  const [searchQuery, setSearchQuery] = useState("");
  const debouncedQuery = useDebouncedValue(searchQuery);
  const [searchResults, setSearchResults] = useState<Product[]>(products);
  const [isSearching, setIsSearching] = useState(false);

  // The initial `products` prop (the first page, unfiltered) is only a
  // starting point — re-queries the server as the admin types, so picking a
  // product isn't limited to whatever page happened to load first (the
  // product picker used to cap at the first 48 products with no way to
  // reach anything past that).
  useEffect(() => {
    let ignore = false;
    setIsSearching(true);
    productService
      .getProducts({ search: debouncedQuery || undefined, limit: 48 })
      .then((page) => {
        if (!ignore) setSearchResults(page.items);
      })
      .finally(() => {
        if (!ignore) setIsSearching(false);
      });
    return () => {
      ignore = true;
    };
  }, [debouncedQuery]);

  const selectedIds = useMemo(() => new Set(productIds), [productIds]);

  const addProduct = (product: Product) => {
    if (selectedIds.has(product._id)) return;
    const next = [...selectedProducts, { id: product._id, name: product.name }];
    setSelectedProducts(next);
    setValue("productIds", next.map((p) => p.id), { shouldValidate: true });
  };

  const removeProduct = (id: string) => {
    const next = selectedProducts.filter((p) => p.id !== id);
    setSelectedProducts(next);
    setValue("productIds", next.map((p) => p.id), { shouldValidate: true });
  };

  const onSubmit = async (values: PromoFormValues) => {
    const input = {
      code: values.code,
      discountType: values.discountType,
      value: values.value,
      scope: values.scope,
      productIds: values.scope === "product" ? values.productIds : undefined,
      isActive: values.isActive,
      expiresAt: values.expiresAt || null,
      showOnSite: values.showOnSite,
      maxUses: Number(values.maxUses) > 0 ? Number(values.maxUses) : null,
      maxUsesPerCustomer: Number(values.maxUsesPerCustomer) > 0 ? Number(values.maxUsesPerCustomer) : null,
    };

    try {
      const promo = editingPromo
        ? await promoService.updatePromoCode(editingPromo.id, input)
        : await promoService.createPromoCode(input);
      toast.success(editingPromo ? "Promo code updated" : "Promo code created");
      onSaved(promo);
      onClose();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to save promo code"));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-3">
      <div>
        <label className="text-sm font-medium">Code</label>
        <input
          {...register("code")}
          placeholder="e.g. SUMMER20"
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1 uppercase"
        />
        {errors.code && <p className="text-red-600 text-sm mt-1">{errors.code.message}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-sm font-medium">Discount type</label>
          <select
            {...register("discountType")}
            className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
          >
            <option value="percentage">Percentage</option>
            <option value="flat">Flat amount</option>
          </select>
        </div>
        <div>
          <label className="text-sm font-medium">Value</label>
          <input
            {...register("value")}
            type="number"
            step="0.01"
            min="0"
            className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
          />
          {errors.value && <p className="text-red-600 text-sm mt-1">{errors.value.message}</p>}
        </div>
      </div>

      <div>
        <label className="text-sm font-medium">Applies to</label>
        <select
          {...register("scope")}
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        >
          <option value="all">All products</option>
          <option value="product">Specific product(s)</option>
        </select>
      </div>

      {scope === "product" && (
        <div>
          <label className="text-sm font-medium">Products</label>

          {selectedProducts.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-1 mb-2">
              {selectedProducts.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1 rounded-full bg-surface border border-border pl-2.5 pr-1 py-1 text-xs"
                >
                  {p.name}
                  <button
                    type="button"
                    onClick={() => removeProduct(p.id)}
                    className="rounded-full p-0.5 hover:bg-border"
                    aria-label={`Remove ${p.name}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products by name..."
            className="w-full border border-border rounded px-3 py-2 bg-background"
          />
          <div className="mt-1 max-h-48 overflow-y-auto rounded border border-border">
            {isSearching ? (
              <p className="px-3 py-2 text-sm text-muted">Searching...</p>
            ) : searchResults.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted">No products found.</p>
            ) : (
              searchResults.map((product) => (
                <button
                  key={product._id}
                  type="button"
                  disabled={selectedIds.has(product._id)}
                  onClick={() => addProduct(product)}
                  className="flex w-full items-center justify-between px-3 py-2 text-sm text-left hover:bg-surface disabled:opacity-40 disabled:cursor-not-allowed border-b border-border last:border-b-0"
                >
                  {product.name}
                  {selectedIds.has(product._id) && <span className="text-xs text-muted">Added</span>}
                </button>
              ))
            )}
          </div>
          {/* 48-at-a-time, same cap as the rest of the admin — search to
              narrow down to a product outside whatever page loaded first. */}
          <p className="text-xs text-muted mt-1">Showing up to 48 matches — search by name to narrow down.</p>
          {errors.productIds && (
            <p className="text-red-600 text-sm mt-1">{errors.productIds.message}</p>
          )}
        </div>
      )}

      <div>
        <label className="text-sm font-medium">Expires (optional)</label>
        <input
          {...register("expiresAt")}
          type="date"
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-sm font-medium">Total uses (optional)</label>
          <input
            {...register("maxUses")}
            inputMode="numeric"
            placeholder="No limit"
            className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
          />
          {errors.maxUses && <p className="text-red-600 text-sm mt-1">{errors.maxUses.message}</p>}
        </div>
        <div>
          <label className="text-sm font-medium">Uses per customer</label>
          <input
            {...register("maxUsesPerCustomer")}
            inputMode="numeric"
            placeholder="No limit"
            className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
          />
          {errors.maxUsesPerCustomer && <p className="text-red-600 text-sm mt-1">{errors.maxUsesPerCustomer.message}</p>}
        </div>
      </div>
      {editingPromo && (
        <p className="text-xs text-muted">
          Used {editingPromo.usedCount} time{editingPromo.usedCount === 1 ? "" : "s"} so far (cancelled orders don&apos;t count).
        </p>
      )}

      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" {...register("isActive")} />
        Active
      </label>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" {...register("showOnSite")} className="mt-1" />
        <span>
          <span className="font-medium">Show on site</span>
          <span className="block text-xs text-muted">
            Lists the code in the site&apos;s announcement strip and product badges. Leave off for a code you only
            give to some people — they can still type it at checkout.
          </span>
        </span>
      </label>

      <button
        type="submit"
        disabled={isSubmitting}
        className="bg-primary text-primary-foreground rounded px-3 py-2 font-normal hover:bg-primary-hover disabled:opacity-50 mt-2"
      >
        {isSubmitting ? "Saving..." : editingPromo ? "Save changes" : "Create promo code"}
      </button>
    </form>
  );
}

interface PromoCodeFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingPromo: PromoCode | null;
  products: Product[];
  onSaved: (promo: PromoCode) => void;
}

export function PromoCodeFormModal({
  isOpen,
  onClose,
  editingPromo,
  products,
  onSaved,
}: PromoCodeFormModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingPromo ? "Edit promo code" : "Create promo code"}
      widthClassName="max-w-md"
    >
      {isOpen && (
        <PromoForm
          key={editingPromo?.id ?? "new"}
          editingPromo={editingPromo}
          products={products}
          onSaved={onSaved}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}
