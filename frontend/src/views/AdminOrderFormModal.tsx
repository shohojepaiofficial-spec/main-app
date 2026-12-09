"use client";

import { isBdMobile, BD_MOBILE_MESSAGE } from "@/lib/phone";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { Plus, Minus, Trash2, Search } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ZilaUpazilaFields } from "@/views/ZilaUpazilaFields";
import { PathaoLocationFields } from "@/views/PathaoLocationFields";
import { useCheckoutLocations } from "@/controllers/useCheckoutLocations";
import { PaymentMethodPicker, PAYMENT_METHODS } from "@/views/PaymentMethodPicker";
import * as productService from "@/services/productService";
import * as orderService from "@/services/orderService";
import * as promoService from "@/services/promoService";
import * as configService from "@/services/configService";
import { formatCurrency } from "@/lib/currency";
import { BANGLADESH_ZILAS } from "@/lib/bangladeshGeo";
import { calculateDeliveryTotal } from "@/lib/delivery";
import { variantLabel } from "@/lib/variants";
import { isOnPreorder, preorderSpotsLeft } from "@/lib/preorder";
import { AppliedPromo, DeliveryQuote, Product } from "@/models";

// Same debounce as CheckoutView's own live Pathao quote fetch.
const DELIVERY_QUOTE_DEBOUNCE_MS = 500;

function extractErrorMessage(err: unknown, fallback: string) {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback
  );
}

// Every method shown as selectable, unlike checkout's picker — an admin
// entering a phone order is just recording how the customer actually paid
// (possibly outside the site, e.g. a bKash transfer to the shop's own
// number), not triggering a live charge, so there's nothing to lock.
const ADMIN_PAYMENT_METHODS = PAYMENT_METHODS.map((m) => ({ ...m, available: true }));

interface OrderLineItem {
  // productId, or productId:variantId — two sizes of one product are two lines.
  key: string;
  productId: string;
  variantId?: string;
  name: string;
  price: number;
  stock: number;
  quantity: number;
  // Carried along so the flat delivery-fee fallback can be computed the same
  // way as checkout (see lib/delivery.ts#calculateDeliveryTotal) without a
  // second product fetch.
  deliveryFeeInsideCity: number;
  deliveryFeeOutsideCity: number;
}

// One pickable row per thing that can actually be ordered — a simple
// product, or each variant of a product with variants ("Hoodie — Black / L"),
// so the admin picks the exact size/color the customer asked for.
interface PickableItem {
  key: string;
  productId: string;
  variantId?: string;
  name: string;
  price: number;
  // How many can be ordered — for a pre-order, the spots left on its cap
  // (stock doesn't apply; the server checks the same way).
  stock: number;
  isPreorder: boolean;
  deliveryFeeInsideCity: number;
  deliveryFeeOutsideCity: number;
}

// A pre-order with no cap still needs a number for the quantity buttons.
const UNCAPPED_PREORDER_QUANTITY = 999;

function toPickableItems(product: Product): PickableItem[] {
  const isPreorder = isOnPreorder(product);
  const available = (stock: number) =>
    isPreorder ? Math.min(preorderSpotsLeft(product), UNCAPPED_PREORDER_QUANTITY) : stock;
  if (!product.variants?.length) {
    return [
      {
        key: product._id,
        productId: product._id,
        name: product.name,
        price: product.price,
        stock: available(product.stock),
        isPreorder,
        deliveryFeeInsideCity: product.deliveryFeeInsideCity,
        deliveryFeeOutsideCity: product.deliveryFeeOutsideCity,
      },
    ];
  }
  return product.variants.map((variant) => ({
    key: `${product._id}:${variant._id}`,
    productId: product._id,
    variantId: variant._id,
    name: `${product.name} — ${variantLabel(variant.selections)}`,
    price: variant.price,
    stock: available(variant.stock),
    isPreorder,
    deliveryFeeInsideCity: product.deliveryFeeInsideCity,
    deliveryFeeOutsideCity: product.deliveryFeeOutsideCity,
  }));
}

function ProductPicker({ onAdd }: { onAdd: (item: PickableItem) => void }) {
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
          placeholder="Search products to add..."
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
            results.flatMap(toPickableItems).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onAdd(item);
                  setQuery("");
                  setResults([]);
                }}
                disabled={item.stock === 0}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-background disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="truncate">{item.name}</span>
                <span className="shrink-0 text-xs text-muted">
                  {formatCurrency(item.price)} &middot;{" "}
                  {item.isPreorder
                    ? item.stock === 0
                      ? "Pre-orders full"
                      : "Pre-order"
                    : item.stock === 0
                      ? "Out of stock"
                      : `${item.stock} in stock`}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

const manualOrderSchema = z.object({
  fullName: z.string().min(2, "Name is too short"),
  phone: z.string().refine(isBdMobile, BD_MOBILE_MESSAGE),
  email: z.union([z.string().email("Enter a valid email address"), z.literal("")]).optional(),
  zila: z.string().min(1, "Pick a Zila"),
  upazila: z.string().min(1, "Pick an Upazila"),
  addressLine: z.string().min(5, "Address is too short"),
  paymentMethod: z.enum(["cod", "bkash"]),
});
type ManualOrderValues = z.infer<typeof manualOrderSchema>;

interface AdminOrderFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}

// A phone/walk-in order the shop owner enters on a customer's behalf —
// same price/stock authority as the real checkout (see server's
// adminCreateOrder), just without requiring the customer to have an account.
export function AdminOrderFormModal({ isOpen, onClose, onCreated }: AdminOrderFormModalProps) {
  const [items, setItems] = useState<OrderLineItem[]>([]);
  // Same Pathao city/zone/area suggestion as the customer's own checkout
  // (see CheckoutView) — falls back to the plain Zila/Upazila list if
  // Pathao's lists can't be loaded.
  const locations = useCheckoutLocations();
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const [storeCity, setStoreCity] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    configService.getStoreCity().then(setStoreCity).catch(() => {});
  }, [isOpen]);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ManualOrderValues>({
    resolver: zodResolver(manualOrderSchema),
    defaultValues: {
      fullName: "",
      phone: "",
      email: "",
      zila: "",
      upazila: "",
      addressLine: "",
      paymentMethod: "cod",
    },
  });

  const zila = useWatch({ control, name: "zila" });
  const upazila = useWatch({ control, name: "upazila" });
  const paymentMethod = useWatch({ control, name: "paymentMethod" });

  useEffect(() => {
    if (locations.mode === "pathao" || !zila || !upazila) return;
    const valid = BANGLADESH_ZILAS.find((z) => z.zila === zila)?.upazilas.includes(upazila);
    if (!valid) setValue("upazila", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zila]);

  const pickCity = (id?: number) => {
    const city = locations.chooseCity(id);
    setValue("zila", city?.name ?? "");
    setValue("upazila", "");
  };
  const pickZone = (id?: number) => {
    const zone = locations.chooseZone(id);
    setValue("upazila", zone?.name ?? "");
  };

  // Same live Pathao delivery quote as CheckoutView, with the flat
  // per-product fee as the instant fallback — staff should see the same
  // delivery fee the customer's own checkout would have shown for this
  // address, not just the item total.
  const pathaoRef = locations.pathaoRef;
  const [liveQuote, setLiveQuote] = useState<(DeliveryQuote & { zila: string; upazila: string }) | null>(null);

  useEffect(() => {
    if (!zila || !upazila || items.length === 0) return;
    let ignore = false;
    const timer = setTimeout(() => {
      orderService
        .getDeliveryQuote({
          items: items.map((i) => ({ productId: i.productId, variantId: i.variantId, quantity: i.quantity })),
          zila,
          upazila,
          ...(pathaoRef ? { pathao: pathaoRef } : {}),
        })
        .then((quote) => {
          if (!ignore) setLiveQuote({ ...quote, zila, upazila });
        })
        .catch(() => {});
    }, DELIVERY_QUOTE_DEBOUNCE_MS);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [zila, upazila, items, pathaoRef]);

  const flatDeliveryFee = calculateDeliveryTotal(items, zila, storeCity);
  const hasLiveQuote = !!liveQuote && liveQuote.zila === zila && liveQuote.upazila === upazila;
  const deliveryFee = zila ? (hasLiveQuote ? liveQuote!.deliveryFee : flatDeliveryFee) : 0;

  const onApplyPromo = async () => {
    if (!promoCode.trim()) return;
    setIsApplyingPromo(true);
    try {
      const result = await promoService.validatePromoCode(promoCode.trim());
      setAppliedPromo(result);
      toast.success(`Code "${result.code}" applied`);
      setPromoCode("");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Invalid promo code"));
    } finally {
      setIsApplyingPromo(false);
    }
  };

  // Mirrors useCartStore's discountAmount — just enough to preview the
  // discount here; the server is still the source of truth at submit.
  const promoDiscount = (() => {
    if (!appliedPromo) return 0;
    const lines =
      appliedPromo.scope === "all"
        ? items
        : items.filter((i) => appliedPromo.productIds?.includes(i.productId));
    const lineTotal = lines.reduce((sum, i) => sum + i.price * i.quantity, 0);
    if (lineTotal === 0) return 0;
    return Math.round(
      appliedPromo.discountType === "percentage" ? lineTotal * (appliedPromo.value / 100) : Math.min(appliedPromo.value, lineTotal)
    );
  })();

  const addItem = (picked: PickableItem) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.key === picked.key);
      if (existing) {
        if (existing.quantity >= picked.stock) {
          toast.error("No more stock available");
          return prev;
        }
        return prev.map((i) => (i.key === picked.key ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [...prev, { ...picked, quantity: 1 }];
    });
  };

  const changeQuantity = (key: string, delta: number) => {
    setItems((prev) =>
      prev.map((i) =>
        i.key === key
          ? { ...i, quantity: Math.min(i.stock, Math.max(1, i.quantity + delta)) }
          : i
      )
    );
  };

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
  };

  const itemsTotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);

  const closeAndReset = () => {
    reset();
    setItems([]);
    setAppliedPromo(null);
    setPromoCode("");
    setLiveQuote(null);
    locations.reset();
    onClose();
  };

  const onSubmit = async (values: ManualOrderValues) => {
    if (items.length === 0) {
      toast.error("Add at least one product");
      return;
    }
    try {
      await orderService.adminCreateOrder({
        items: items.map((i) => ({ productId: i.productId, variantId: i.variantId, quantity: i.quantity })),
        shippingAddress: {
          fullName: values.fullName,
          phone: values.phone,
          email: values.email?.trim() || undefined,
          zila: values.zila,
          upazila: values.upazila,
          addressLine: values.addressLine,
          ...(locations.pathaoRef ? { pathao: locations.pathaoRef } : {}),
        },
        paymentMethod: values.paymentMethod,
        promoCode: appliedPromo?.code,
      });
      toast.success("Order created");
      onCreated();
      closeAndReset();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to create order"));
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={closeAndReset} title="New order" widthClassName="max-w-lg">
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <p className="rounded-md border border-border bg-surface p-2 text-xs text-muted">
          This records a phone/walk-in order on the customer&apos;s behalf. It&apos;ll show as
          &quot;entered by staff&quot; in the order list, unlike orders the customer places themselves.
        </p>
        <div>
          <label className="text-sm font-medium">Products</label>
          <div className="mt-1">
            <ProductPicker onAdd={addItem} />
          </div>
          {items.length > 0 && (
            <div className="mt-2 flex flex-col gap-2">
              {items.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 rounded border border-border p-2 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate">{item.name}</span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => changeQuantity(item.key, -1)}
                      className="rounded border border-border p-1 hover:bg-background"
                    >
                      <Minus size={12} />
                    </button>
                    <span className="w-6 text-center">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => changeQuantity(item.key, 1)}
                      className="rounded border border-border p-1 hover:bg-background"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  <span className="w-20 shrink-0 text-right">
                    {formatCurrency(item.price * item.quantity)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeItem(item.key)}
                    aria-label={`Remove ${item.name}`}
                    className="shrink-0 text-red-600 hover:text-red-700"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <div className="flex justify-between border-t border-border pt-2 text-sm">
                <span>Items total</span>
                <span>{formatCurrency(itemsTotal)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Delivery</span>
                <span>{zila ? formatCurrency(deliveryFee) : "Pick a district first"}</span>
              </div>
              {appliedPromo && (
                <div className="flex justify-between text-sm text-green-700">
                  <span>Discount ({appliedPromo.code})</span>
                  <span>-{formatCurrency(promoDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-medium">
                <span>Total</span>
                <span>{formatCurrency(Math.max(0, itemsTotal + deliveryFee - promoDiscount))}</span>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-sm font-medium">Customer name</label>
            <input
              {...register("fullName")}
              className="mt-1 w-full rounded border border-border bg-background px-3 py-2"
            />
            {errors.fullName && (
              <p className="mt-1 text-sm text-red-600">{errors.fullName.message}</p>
            )}
          </div>
          <div>
            <label className="text-sm font-medium">Phone</label>
            <input
              {...register("phone")}
              type="tel"
              className="mt-1 w-full rounded border border-border bg-background px-3 py-2"
            />
            {errors.phone && <p className="mt-1 text-sm text-red-600">{errors.phone.message}</p>}
          </div>
          <div>
            <label className="text-sm font-medium">Email (optional)</label>
            <input
              {...register("email")}
              type="email"
              className="mt-1 w-full rounded border border-border bg-background px-3 py-2"
            />
            {errors.email && <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>}
          </div>
        </div>

        {locations.mode === "loading" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-busy="true">
            <div className="h-[62px] animate-pulse rounded bg-background" />
            <div className="h-[62px] animate-pulse rounded bg-background" />
          </div>
        ) : locations.mode === "pathao" ? (
          <PathaoLocationFields
            cities={locations.cities}
            zones={locations.zones}
            areas={locations.areas}
            selection={locations.selection}
            isLoadingZones={locations.isLoadingZones}
            isLoadingAreas={locations.isLoadingAreas}
            onCity={pickCity}
            onZone={pickZone}
            onArea={locations.chooseArea}
            cityError={errors.zila ? "Pick your district" : undefined}
            zoneError={errors.upazila ? "Pick your thana / zone" : undefined}
          />
        ) : (
          <ZilaUpazilaFields
            zilaRegister={register("zila")}
            upazilaRegister={register("upazila")}
            selectedZila={zila}
            zilaError={errors.zila?.message}
            upazilaError={errors.upazila?.message}
          />
        )}

        <div>
          <label className="text-sm font-medium">House / Road / Area</label>
          <textarea
            {...register("addressLine")}
            rows={2}
            className="mt-1 w-full rounded border border-border bg-background px-3 py-2"
          />
          {errors.addressLine && (
            <p className="mt-1 text-sm text-red-600">{errors.addressLine.message}</p>
          )}
        </div>

        <div>
          <label className="text-sm font-medium">Promo code (optional)</label>
          {appliedPromo ? (
            <div className="mt-1 flex items-center justify-between rounded border border-border bg-background px-3 py-2 text-sm">
              <span>Code {appliedPromo.code} applied</span>
              <button
                type="button"
                onClick={() => setAppliedPromo(null)}
                className="text-xs text-muted underline hover:text-red-600"
              >
                Remove
              </button>
            </div>
          ) : (
            <div className="mt-1 flex gap-2">
              <input
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onApplyPromo();
                  }
                }}
                placeholder="e.g. SAVE10"
                className="flex-1 rounded border border-border bg-background px-3 py-2 uppercase"
              />
              <button
                type="button"
                onClick={onApplyPromo}
                disabled={isApplyingPromo || !promoCode.trim()}
                className="rounded border border-border px-3 py-2 text-sm font-medium hover:bg-surface disabled:opacity-50"
              >
                {isApplyingPromo ? "..." : "Apply"}
              </button>
            </div>
          )}
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium">Payment method</label>
          <PaymentMethodPicker
            value={paymentMethod}
            onChange={(method) => setValue("paymentMethod", method)}
            methods={ADMIN_PAYMENT_METHODS}
          />
          <p className="mt-1 text-xs text-muted">
            Anything other than Cash on Delivery just records how the customer actually paid —
            nothing is charged automatically.
          </p>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="self-start rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {isSubmitting ? "Creating..." : "Create order"}
        </button>
      </form>
    </Modal>
  );
}
