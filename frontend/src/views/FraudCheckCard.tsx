"use client";

import { useState } from "react";
import { ShieldAlert, ShieldCheck, Loader2 } from "lucide-react";
import * as orderService from "@/services/orderService";
import { FraudBdResult } from "@/models";

// On-demand (not loaded with the rest of the order page) cross-courier
// history for this order's phone, via FraudBD — a paid-per-lookup third
// party, separate from CustomerHistoryCard's "orders placed with us"
// numbers. Catches a fraud pattern this store's own history can't, since
// it's pooled across every merchant FraudBD has data from.
export function FraudCheckCard({ orderId }: { orderId: string }) {
  const [state, setState] = useState<
    { status: "idle" } | { status: "loading" } | { status: "error"; message: string } | { status: "done"; live: boolean; result: FraudBdResult } | { status: "not-configured" }
  >({ status: "idle" });

  const run = async () => {
    setState({ status: "loading" });
    try {
      const check = await orderService.getOrderFraudCheck(orderId);
      if (!check.configured) return setState({ status: "not-configured" });
      if ("message" in check) return setState({ status: "error", message: check.message });
      setState({ status: "done", live: check.live, result: check.result });
    } catch (err) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        "Couldn't reach FraudBD. Try again shortly.";
      setState({ status: "error", message });
    }
  };

  return (
    <section className="rounded-lg border border-border bg-surface p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Fraud check (FraudBD)</h2>
        {state.status !== "idle" && state.status !== "loading" && (
          <button onClick={run} className="text-xs text-muted hover:text-foreground">
            Re-check
          </button>
        )}
      </div>

      {state.status === "idle" && (
        <button
          onClick={run}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-background"
        >
          <ShieldAlert size={16} /> Check this customer&apos;s delivery history
        </button>
      )}

      {state.status === "loading" && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Loader2 size={14} className="animate-spin" /> Checking across couriers...
        </p>
      )}

      {state.status === "not-configured" && (
        <p className="text-sm text-muted">FraudBD isn&apos;t connected on this server.</p>
      )}

      {state.status === "error" && (
        <p className="text-sm text-red-600">{state.message}</p>
      )}

      {state.status === "done" && (
        <div>
          {!state.live && (
            <p className="mb-2 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
              Sandbox data — this isn&apos;t your real FraudBD account yet.
            </p>
          )}
          <div className="mb-3 flex items-center gap-2">
            {state.result.cancelRate > 30 ? (
              <ShieldAlert size={18} className="text-red-600" />
            ) : (
              <ShieldCheck size={18} className="text-green-600" />
            )}
            <p className="text-sm">
              <span className="font-semibold">{state.result.successRate.toFixed(0)}%</span> success across{" "}
              {state.result.total} order{state.result.total === 1 ? "" : "s"} tracked by FraudBD
            </p>
          </div>
          <div className="flex flex-col gap-2">
            {Object.entries(state.result.summaries).map(([courier, summary]) => (
              <div key={courier} className="flex items-center justify-between rounded-md bg-background px-3 py-2 text-xs">
                <span className="font-medium">{courier}</span>
                {summary.data_type === "rating" ? (
                  <span className="text-muted">{summary.message ?? summary.customer_rating ?? "No rating"}</span>
                ) : (
                  <span className="text-muted">
                    {summary.success ?? 0} success / {summary.cancel ?? 0} cancelled of {summary.total ?? 0}
                  </span>
                )}
              </div>
            ))}
            {Object.keys(state.result.summaries).length === 0 && (
              <p className="text-xs text-muted">No history found with any tracked courier.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
