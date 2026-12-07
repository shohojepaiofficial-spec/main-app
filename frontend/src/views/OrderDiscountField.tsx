"use client";

import { useState } from "react";
import { Order } from "@/models";
import { OrderDiscountInput } from "@/services/orderService";

// Ad-hoc discount / delivery-fee waiver for this one order — only rendered
// for staff holding the orders:discount permission (separate, opt-in grant
// from orders:manage; see AdminOrderDetailView). A reason is required
// whenever the amount or the waiver actually changes anything, so there's
// always a record of why in the audit log.
export function OrderDiscountField({
  order,
  isSaving,
  onApply,
}: {
  order: Order;
  isSaving: boolean;
  onApply: (input: OrderDiscountInput) => void;
}) {
  const [amount, setAmount] = useState(order.adminDiscount ? String(order.adminDiscount) : "");
  const [waiveDelivery, setWaiveDelivery] = useState(order.deliveryFeeWaived ?? false);
  const [reason, setReason] = useState(order.adminDiscountReason ?? "");

  const numericAmount = Number(amount) || 0;
  const needsReason = numericAmount > 0 || waiveDelivery;
  const canSubmit = !isSaving && (numericAmount > 0 || waiveDelivery !== (order.deliveryFeeWaived ?? false) || numericAmount !== (order.adminDiscount ?? 0)) && (!needsReason || reason.trim());

  const submit = () => {
    if (!canSubmit) return;
    onApply({ amount: numericAmount, waiveDelivery, reason: reason.trim() });
  };

  return (
    <div className="mt-3 border-t border-border pt-3">
      <p className="mb-2 text-xs font-medium text-muted">Discount &amp; delivery waiver (your own call on this order)</p>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-sm">
            <span className="text-muted">৳</span>
            <input
              type="number"
              min={0}
              step="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="w-24 rounded-md border border-border bg-background px-2 py-1"
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={waiveDelivery}
              onChange={(e) => setWaiveDelivery(e.target.checked)}
            />
            Waive delivery fee (৳{order.deliveryFee})
          </label>
        </div>

        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          placeholder="Reason (required when applying a discount or waiving delivery)"
          className="w-full min-w-0 rounded-md border border-border bg-background px-2 py-1.5 text-sm"
        />

        <button
          onClick={submit}
          disabled={!canSubmit}
          className="shrink-0 self-start rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
        >
          {isSaving ? "Saving..." : "Apply"}
        </button>
      </div>
    </div>
  );
}
