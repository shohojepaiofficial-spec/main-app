"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import Link from "next/link";
import { IMAGE_ACCEPT, MAX_IMAGE_FILES, MAX_IMAGE_MB, splitValidImages } from "@/lib/imageUpload";
import { X, Download } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { toUploadUrl } from "@/lib/api";
import { downloadImage, filenameFor } from "@/lib/downloadImages";
import * as productService from "@/services/productService";
import { Product } from "@/models";
import { useVariantEditor } from "@/controllers/useVariantEditor";
import { ProductVariantsEditor } from "./ProductVariantsEditor";
import { MAX_PREORDER_DISCOUNT_PERCENT, ProductPreorderFields } from "./ProductPreorderFields";

// Mirrors server/src/models/Product.ts's MAX_DELIVERY_FEE — catches a typo'd
// fee (an extra digit) before it inflates every checkout with this product.
const MAX_DELIVERY_FEE = 5000;

const productSchema = z.object({
  name: z.string().min(2, "Name is too short"),
  description: z.string().min(10, "Description is too short"),
  price: z.coerce.number().min(0, "Price can't be negative"),
  stock: z.coerce.number().int("Stock must be a whole number").min(0, "Stock can't be negative"),
  category: z.string().min(2, "Category is required"),
  deliveryFeeInsideCity: z.coerce
    .number()
    .min(0, "Delivery fee can't be negative")
    .max(MAX_DELIVERY_FEE, `Delivery fee can't be more than ${MAX_DELIVERY_FEE} Tk`),
  deliveryFeeOutsideCity: z.coerce
    .number()
    .min(0, "Delivery fee can't be negative")
    .max(MAX_DELIVERY_FEE, `Delivery fee can't be more than ${MAX_DELIVERY_FEE} Tk`),
  isFeatured: z.boolean(),
  isActive: z.boolean(),
  weightKg: z.coerce.number().min(0.1, "Weight must be at least 0.1kg"),
  displayOrder: z.coerce.number().int("Display order must be a whole number"),
  preorderEnabled: z.boolean(),
  // "" or a yyyy-mm-dd from the date input.
  preorderShipDate: z.string(),
  // "" means no limit.
  preorderLimit: z
    .string()
    .refine((v) => v === "" || (Number.isInteger(Number(v)) && Number(v) >= 1), "Limit must be a whole number of at least 1"),
  preorderCodDiscount: z.coerce
    .number()
    .min(0, "Discount can't be negative")
    .max(MAX_PREORDER_DISCOUNT_PERCENT, `Discount can't be more than ${MAX_PREORDER_DISCOUNT_PERCENT}%`),
  preorderOnlineDiscount: z.coerce
    .number()
    .min(0, "Discount can't be negative")
    .max(MAX_PREORDER_DISCOUNT_PERCENT, `Discount can't be more than ${MAX_PREORDER_DISCOUNT_PERCENT}%`),
});

type ProductFormValues = z.infer<typeof productSchema>;

const MAX_IMAGES = MAX_IMAGE_FILES;

function extractErrorMessage(err: unknown, fallback: string) {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback
  );
}

interface ProductFormProps {
  editingProduct: Product | null;
  categories: string[];
  onSaved: (product: Product) => void;
  onClose: () => void;
}

// Mounted fresh (via the `key` in ProductFormModal below) every time the
// drawer opens or the target product changes, so all its state — the form
// values and the image lists — starts from the right place with no reset
// effect needed.
function ProductForm({ editingProduct, categories, onSaved, onClose }: ProductFormProps) {
  const [existingImages, setExistingImages] = useState<string[]>(editingProduct?.images ?? []);
  const [newImages, setNewImages] = useState<File[]>([]);
  // Bytes, not just a percent, so the label can show "X.X of Y.Y MB" —
  // the request bundles every image into one multipart body, so this is the
  // whole request's progress, not any single image's.
  const [uploadProgress, setUploadProgress] = useState<{ loaded: number; total: number } | null>(null);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: editingProduct
      ? {
          name: editingProduct.name,
          description: editingProduct.description,
          price: editingProduct.price,
          stock: editingProduct.stock,
          category: editingProduct.category,
          deliveryFeeInsideCity: editingProduct.deliveryFeeInsideCity,
          deliveryFeeOutsideCity: editingProduct.deliveryFeeOutsideCity,
          isFeatured: editingProduct.isFeatured,
          isActive: editingProduct.isActive ?? true,
          weightKg: editingProduct.weightKg,
          displayOrder: editingProduct.displayOrder ?? 0,
          preorderEnabled: !!editingProduct.preorder?.enabled,
          preorderShipDate: editingProduct.preorder?.shipDate?.slice(0, 10) ?? "",
          preorderLimit: editingProduct.preorder?.limit ? String(editingProduct.preorder.limit) : "",
          preorderCodDiscount: editingProduct.preorder?.codDiscountPercent ?? 0,
          preorderOnlineDiscount: editingProduct.preorder?.onlineDiscountPercent ?? 0,
        }
      : {
          name: "",
          description: "",
          price: 0,
          stock: 0,
          category: "",
          deliveryFeeInsideCity: 0,
          deliveryFeeOutsideCity: 0,
          isFeatured: false,
          isActive: true,
          weightKg: 0.5,
          displayOrder: 0,
          preorderEnabled: false,
          preorderShipDate: "",
          preorderLimit: "",
          preorderCodDiscount: 0,
          preorderOnlineDiscount: 0,
        },
  });

  const newImagePreviews = useMemo(
    () => newImages.map((file) => URL.createObjectURL(file)),
    [newImages]
  );
  useEffect(() => {
    return () => newImagePreviews.forEach((url) => URL.revokeObjectURL(url));
  }, [newImagePreviews]);

  const totalImages = existingImages.length + newImages.length;

  const category = useWatch({ control, name: "category" }) ?? "";
  const preorderEnabled = useWatch({ control, name: "preorderEnabled" });
  const basePrice = useWatch({ control, name: "price" });
  const variantEditor = useVariantEditor({
    product: editingProduct,
    category,
    basePrice: String(basePrice ?? ""),
  });
  const imageChoices = [
    ...existingImages.map((src) => ({ value: src, src: toUploadUrl(src) })),
    ...newImages.map((file, i) => ({ value: file, src: newImagePreviews[i] })),
  ];

  const onDownloadImage = async (src: string, index: number) => {
    try {
      await downloadImage(toUploadUrl(src), filenameFor(editingProduct?.name ?? "product", index, src));
    } catch {
      toast.error("Failed to download image");
    }
  };

  const onFilesSelected = (files: FileList | null) => {
    if (!files) return;
    // Read the FileList into a plain array right away: the caller resets
    // the <input>'s value immediately after calling this (see below), which
    // clears this same live FileList — reading it lazily inside the
    // setNewImages updater (React defers that callback until after this
    // event handler returns) used to see an already-emptied FileList and
    // silently drop every selected file.
    const { valid: selected, errors } = splitValidImages(Array.from(files));
    errors.forEach((error) => toast.error(error));
    setNewImages((prev) => [...prev, ...selected].slice(0, MAX_IMAGES - existingImages.length));
  };

  const onSubmit = async (values: ProductFormValues) => {
    const variantError = variantEditor.validate();
    if (variantError) {
      toast.error(variantError);
      return;
    }
    const variantPayload = variantEditor.toPayload(existingImages, newImages);
    const {
      preorderEnabled: enabled,
      preorderShipDate,
      preorderLimit,
      preorderCodDiscount,
      preorderOnlineDiscount,
      ...productValues
    } = values;
    const preorder: productService.PreorderInput = {
      enabled,
      shipDate: preorderShipDate || undefined,
      limit: preorderLimit ? Number(preorderLimit) : undefined,
      codDiscountPercent: preorderCodDiscount,
      onlineDiscountPercent: preorderOnlineDiscount,
    };
    setUploadProgress(newImages.length ? { loaded: 0, total: 1 } : null);
    const onUploadProgress: productService.UploadProgressHandler = (loaded, total) =>
      setUploadProgress({ loaded, total });
    try {
      const product = editingProduct
        ? await productService.updateProduct(
            editingProduct._id,
            { ...productValues, ...variantPayload, preorder, newImages, existingImages },
            onUploadProgress
          )
        : await productService.createProduct(
            { ...productValues, ...variantPayload, preorder, newImages },
            onUploadProgress
          );
      toast.success(editingProduct ? "Product updated" : "Product created");
      onSaved(product);
      onClose();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to save product"));
    } finally {
      setUploadProgress(null);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-3">
      <div>
        <label className="text-sm font-medium">Name</label>
        <input
          {...register("name")}
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        />
        {errors.name && <p className="text-red-600 text-sm mt-1">{errors.name.message}</p>}
      </div>

      <div>
        <label className="text-sm font-medium">Description</label>
        <textarea
          {...register("description")}
          rows={4}
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        />
        {errors.description && (
          <p className="text-red-600 text-sm mt-1">{errors.description.message}</p>
        )}
      </div>

      {variantEditor.hasVariants ? (
        <p className="text-sm text-muted rounded bg-surface border border-border px-3 py-2">
          Price and stock are set per variant below.
        </p>
      ) : (
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-sm font-medium">Price</label>
          <input
            {...register("price")}
            type="number"
            step="0.01"
            min="0"
            className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
          />
          {errors.price && <p className="text-red-600 text-sm mt-1">{errors.price.message}</p>}
        </div>
        <div>
          <label className="text-sm font-medium">Stock</label>
          <input
            {...register("stock")}
            type="number"
            min="0"
            className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
          />
          {errors.stock && <p className="text-red-600 text-sm mt-1">{errors.stock.message}</p>}
        </div>
      </div>
      )}

      <div>
        <label className="text-sm font-medium">Delivery fee</label>
        <div className="grid grid-cols-2 gap-3 mt-1">
          <div>
            <input
              {...register("deliveryFeeInsideCity")}
              type="number"
              step="0.01"
              min="0"
              max={MAX_DELIVERY_FEE}
              placeholder="Inside Sylhet city"
              className="w-full border border-border rounded px-3 py-2 bg-background"
            />
            <p className="text-xs text-muted mt-1">Inside Sylhet city</p>
            {errors.deliveryFeeInsideCity && (
              <p className="text-red-600 text-sm mt-1">{errors.deliveryFeeInsideCity.message}</p>
            )}
          </div>
          <div>
            <input
              {...register("deliveryFeeOutsideCity")}
              type="number"
              step="0.01"
              min="0"
              max={MAX_DELIVERY_FEE}
              placeholder="Outside Sylhet city"
              className="w-full border border-border rounded px-3 py-2 bg-background"
            />
            <p className="text-xs text-muted mt-1">Outside Sylhet city</p>
            {errors.deliveryFeeOutsideCity && (
              <p className="text-red-600 text-sm mt-1">{errors.deliveryFeeOutsideCity.message}</p>
            )}
          </div>
        </div>
        <p className="text-xs text-muted mt-1">
          Flat fees you set yourself for shipping this item — not calculated from any courier&apos;s rates.
        </p>
      </div>

      <div>
        <label className="text-sm font-medium">Weight (kg)</label>
        <input
          {...register("weightKg")}
          type="number"
          step="0.1"
          min="0.1"
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        />
        {errors.weightKg && <p className="text-red-600 text-sm mt-1">{errors.weightKg.message}</p>}
        <p className="text-xs text-muted mt-1">
          Used to size a live Pathao delivery quote at checkout — never shown to the customer.
          {variantEditor.hasVariants && " Variants can override it (e.g. a 1kg tub vs. a 250g one)."}
        </p>
      </div>

      <div>
        <label className="text-sm font-medium">Category</label>
        <select
          {...register("category")}
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        >
          <option value="">Choose a category</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <p className="text-xs text-muted mt-1">
          Not in the list? Add it under <Link href="/admin/categories" className="underline">Categories</Link> first.
        </p>
        {errors.category && (
          <p className="text-red-600 text-sm mt-1">{errors.category.message}</p>
        )}
      </div>

      <div>
        <label className="text-sm font-medium">Display order</label>
        <input
          {...register("displayOrder")}
          type="number"
          step="1"
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        />
        {errors.displayOrder && <p className="text-red-600 text-sm mt-1">{errors.displayOrder.message}</p>}
        <p className="text-xs text-muted mt-1">
          Lower numbers show first on the shop page and the homepage&apos;s Featured section. Ties fall
          back to newest-first. Defaults to 0.
        </p>
      </div>

      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" {...register("isFeatured")} />
        Feature on homepage
      </label>

      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" {...register("isActive")} />
        Live (visible on the storefront)
      </label>
      <p className="text-xs text-muted -mt-2">
        Off keeps this product saved to the dashboard but hidden from the public shop.
      </p>

      <ProductPreorderFields
        register={register}
        errors={errors}
        enabled={preorderEnabled}
        savedEnabled={!!editingProduct?.preorder?.enabled}
        reserved={editingProduct?.preorder?.reserved ?? 0}
      />

      <div>
        <label className="text-sm font-medium">Images</label>
        <div className="flex flex-wrap gap-2 mt-2">
          {existingImages.map((src, i) => (
            <div
              key={src}
              className="relative w-16 h-16 rounded overflow-hidden border border-border"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={toUploadUrl(src)} alt="" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => onDownloadImage(src, i)}
                className="absolute bottom-0 left-0 bg-black/60 text-white rounded-tr p-0.5"
                aria-label="Download image"
              >
                <Download size={12} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setExistingImages((prev) => prev.filter((s) => s !== src));
                  variantEditor.clearImage(src);
                }}
                className="absolute top-0 right-0 bg-black/60 text-white rounded-bl p-0.5"
                aria-label="Remove image"
              >
                <X size={12} />
              </button>
            </div>
          ))}
          {newImagePreviews.map((src, i) => (
            <div
              key={src}
              className="relative w-16 h-16 rounded overflow-hidden border border-border"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => {
                  variantEditor.clearImage(newImages[i]);
                  setNewImages((prev) => prev.filter((_, idx) => idx !== i));
                }}
                className="absolute top-0 right-0 bg-black/60 text-white rounded-bl p-0.5"
                aria-label="Remove image"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
        <input
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          disabled={totalImages >= MAX_IMAGES}
          onChange={(e) => {
            onFilesSelected(e.target.files);
            e.target.value = "";
          }}
          className="mt-2 text-sm disabled:opacity-50"
        />
        <p className="text-xs text-muted mt-1">
          {totalImages} of {MAX_IMAGES} images used ({MAX_IMAGES - totalImages} left) · JPG, PNG, WebP or GIF · up to{" "}
          {MAX_IMAGE_MB}MB per image. No animation; up to 20 megapixels.
        </p>
        {uploadProgress && (
          <div className="mt-2">
            <div className="h-1.5 w-full rounded bg-border overflow-hidden">
              <div
                className="h-full bg-primary transition-all"
                style={{
                  width: `${Math.min(100, Math.round((uploadProgress.loaded / uploadProgress.total) * 100))}%`,
                }}
              />
            </div>
            <p className="text-xs text-muted mt-1">
              Uploading {(uploadProgress.loaded / 1024 / 1024).toFixed(1)} of{" "}
              {(uploadProgress.total / 1024 / 1024).toFixed(1)} MB (
              {Math.min(100, Math.round((uploadProgress.loaded / uploadProgress.total) * 100))}%)
            </p>
          </div>
        )}
      </div>

      <ProductVariantsEditor editor={variantEditor} category={category} imageChoices={imageChoices} />

      <button
        type="submit"
        disabled={isSubmitting}
        className="bg-primary text-primary-foreground rounded px-3 py-2 font-normal hover:bg-primary-hover disabled:opacity-50 mt-2"
      >
        {isSubmitting ? (uploadProgress ? "Uploading..." : "Saving...") : editingProduct ? "Save changes" : "Add product"}
      </button>
    </form>
  );
}

interface ProductFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingProduct: Product | null;
  categories: string[];
  onSaved: (product: Product) => void;
}

export function ProductFormModal({
  isOpen,
  onClose,
  editingProduct,
  categories,
  onSaved,
}: ProductFormModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingProduct ? "Edit product" : "Add product"}
      widthClassName="max-w-2xl"
    >
      {isOpen && (
        <ProductForm
          key={editingProduct?._id ?? "new"}
          editingProduct={editingProduct}
          categories={categories}
          onSaved={onSaved}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}
