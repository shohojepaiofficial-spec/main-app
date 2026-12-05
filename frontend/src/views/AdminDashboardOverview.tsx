"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, Boxes, AlertTriangle, Wallet, ArrowRight, MessageSquare, Server, Database } from "lucide-react";
import { useAuthController } from "@/controllers/useAuthController";
import { useSmsBalance } from "@/controllers/useSmsBalance";
import { useRailwayUsage } from "@/controllers/useRailwayUsage";
import { useDbUsage } from "@/controllers/useDbUsage";
import * as orderService from "@/services/orderService";
import * as productService from "@/services/productService";
import { formatCurrency } from "@/lib/currency";
import { OrderStats, ProductStats } from "@/models";

// Railway bills in USD, unlike the rest of this store (Taka) — formatCurrency
// would mislabel the amount with the wrong symbol.
const formatUsd = (amount: number) => `$${amount.toFixed(2)}`;

// Atlas's free M0 tier caps a cluster at 512MB (storage + indexes) — the
// threshold the dashboard warns against, since there's no API to ask Atlas
// for the plan's actual limit from inside the app.
const ATLAS_FREE_TIER_LIMIT_BYTES = 512 * 1024 * 1024;
const formatMb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

function StatTile({
  label,
  value,
  Icon,
  tone,
  hint,
}: {
  label: string;
  value: string;
  Icon: typeof ClipboardList;
  tone?: "warning";
  hint?: string;
}) {
  return (
    <div className="rounded-md border border-border bg-surface p-4">
      <div className="flex items-center gap-2 text-xs uppercase text-muted">
        <Icon size={14} className={tone === "warning" ? "text-yellow-600" : undefined} /> {label}
      </div>
      <p className={`mt-1 text-2xl font-semibold ${tone === "warning" ? "text-yellow-700" : ""}`}>
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

// Admin/coadmin landing screen — quick-glance operational numbers instead of
// the customer-facing "my orders" dashboard (DashboardOverview). Each
// section only fetches/renders if the signed-in account actually holds the
// relevant permission, same "only show what they're granted" rule as
// DashboardSidebar — an orders-only coadmin never sees a broken/empty
// products section, and vice versa.
export function AdminDashboardOverview() {
  const { user, hasPermission } = useAuthController();
  const canSeeOrders = hasPermission("orders:manage");
  const canSeeProducts = hasPermission("products:manage");
  const isAdmin = user?.role === "admin";

  const { smsBalance, hasError: smsBalanceError } = useSmsBalance(canSeeOrders);
  const { railwayUsage, hasError: railwayUsageError } = useRailwayUsage(isAdmin);
  const { dbUsage, hasError: dbUsageError } = useDbUsage(isAdmin);

  const [orderStats, setOrderStats] = useState<OrderStats | null>(null);
  const [productStats, setProductStats] = useState<ProductStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let ignore = false;
    Promise.all([
      canSeeOrders ? orderService.getOrderStats() : Promise.resolve(null),
      canSeeProducts ? productService.getProductStats() : Promise.resolve(null),
    ])
      .then(([orders, products]) => {
        if (ignore) return;
        setOrderStats(orders);
        setProductStats(products);
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setIsLoading(false);
      });
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="max-w-4xl p-6">
      <h1 className="mb-1 text-xl font-semibold">Welcome back{user ? `, ${user.name}` : ""}</h1>
      <p className="mb-6 text-sm text-muted">Here&apos;s how the store is doing right now.</p>

      {isLoading ? (
        <p className="text-sm text-muted">Loading overview...</p>
      ) : (
        <>
          {canSeeOrders && orderStats && (
            <div className="mb-8">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Orders</h2>
                <Link
                  href="/admin/orders"
                  className="flex items-center gap-1 text-xs text-muted hover:text-foreground"
                >
                  Manage orders <ArrowRight size={12} />
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatTile
                  label="Pending orders"
                  value={String(orderStats.pendingCount)}
                  Icon={ClipboardList}
                  tone={orderStats.pendingCount > 0 ? "warning" : undefined}
                />
                <StatTile label="Total orders" value={String(orderStats.totalOrders)} Icon={ClipboardList} />
                <StatTile label="Revenue" value={formatCurrency(orderStats.totalRevenue)} Icon={Wallet} />
                <StatTile
                  label="SMS balance"
                  value={
                    smsBalanceError
                      ? "Unavailable"
                      : !smsBalance
                        ? "…"
                        : !smsBalance.configured || smsBalance.balance === null
                          ? "Not connected"
                          : formatCurrency(smsBalance.balance)
                  }
                  Icon={MessageSquare}
                  tone={smsBalanceError || (smsBalance?.balance ?? Infinity) < 100 ? "warning" : undefined}
                />
              </div>
            </div>
          )}

          {canSeeProducts && productStats && (
            <div className="mb-8">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Products</h2>
                <Link
                  href="/admin/products"
                  className="flex items-center gap-1 text-xs text-muted hover:text-foreground"
                >
                  Manage products <ArrowRight size={12} />
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <StatTile label="Total products" value={String(productStats.totalProducts)} Icon={Boxes} />
                <StatTile
                  label="Low stock (≤5)"
                  value={String(productStats.lowStockCount)}
                  Icon={AlertTriangle}
                  tone={productStats.lowStockCount > 0 ? "warning" : undefined}
                />
              </div>

              {productStats.lowStockProducts.length > 0 && (
                <div className="mt-3 rounded-md border border-border bg-surface p-4">
                  <p className="mb-2 text-xs font-medium uppercase text-muted">Running low</p>
                  <div className="flex flex-col gap-2">
                    {productStats.lowStockProducts.map((p) => (
                      <div key={p.variantId ?? p._id} className="flex items-center justify-between text-sm">
                        <span className="truncate">
                          {p.name}
                          {p.variantLabel && <span className="text-muted"> · {p.variantLabel}</span>}
                        </span>
                        <span className="shrink-0 font-medium text-yellow-700">{p.stock} left</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {isAdmin && (
            <div className="mb-8">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Infrastructure</h2>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <StatTile
                  label="Railway credit"
                  value={
                    railwayUsageError
                      ? "Unavailable"
                      : !railwayUsage
                        ? "…"
                        : !railwayUsage.configured || !railwayUsage.usage
                          ? "Not connected"
                          : formatUsd(railwayUsage.usage.remainingUsageCreditBalance)
                  }
                  Icon={Server}
                  tone={
                    railwayUsageError ||
                    (railwayUsage?.usage?.remainingUsageCreditBalance ?? Infinity) < 5 ||
                    railwayUsage?.usage?.usageLimit?.isOverLimit
                      ? "warning"
                      : undefined
                  }
                  hint={
                    railwayUsage?.usage?.billingPeriod
                      ? `This period's usage: ${formatUsd(railwayUsage.usage.currentUsage)}`
                      : undefined
                  }
                />
                <StatTile
                  label="Database storage"
                  value={
                    dbUsageError
                      ? "Unavailable"
                      : !dbUsage
                        ? "…"
                        : formatMb(dbUsage.totalSize)
                  }
                  Icon={Database}
                  tone={
                    dbUsageError || (dbUsage?.totalSize ?? 0) > ATLAS_FREE_TIER_LIMIT_BYTES * 0.9
                      ? "warning"
                      : undefined
                  }
                  hint={dbUsage ? `Data: ${formatMb(dbUsage.dataSize)} · Indexes: ${formatMb(dbUsage.indexSize)}` : undefined}
                />
              </div>
            </div>
          )}

          {!canSeeOrders && !canSeeProducts && (
            <p className="text-sm text-muted">
              Nothing to show yet — ask an admin to grant you a permission from Manage Users.
            </p>
          )}
        </>
      )}
    </main>
  );
}
