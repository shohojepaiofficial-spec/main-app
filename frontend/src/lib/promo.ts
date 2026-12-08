import { AppliedPromo } from "@/models";
import { formatCurrency } from "@/lib/currency";

export const formatPromoDiscount = (promo: AppliedPromo) =>
  promo.discountType === "percentage" ? `${promo.value}% off` : `${formatCurrency(promo.value)} off`;

// Which of the active promo codes applies to one product: a code scoped to
// this exact product wins; otherwise fall back to a sitewide code, since
// either would give this product a discount. Shared by the shop/[id] page
// body and its opengraph-image route, so the rule can't quietly diverge
// between what the page shows and what the social preview shows.
export const pickProductPromo = (promos: AppliedPromo[], productId: string): AppliedPromo | undefined =>
  promos.find((p) => p.scope === "product" && p.productIds?.includes(productId)) ??
  promos.find((p) => p.scope === "all");

// Makes sure a link that's meant to carry a discount actually does, even if
// whoever wrote the href (an admin setting a banner's CTA, for instance)
// forgot to add it by hand. Works on relative paths like "/shop?category=x".
export const withPromoParam = (href: string, code?: string) => {
  if (!code) return href;
  const [path, query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  params.set("promo", code);
  return `${path}?${params.toString()}`;
};
