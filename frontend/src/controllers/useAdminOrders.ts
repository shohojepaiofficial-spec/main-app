"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import * as orderService from "@/services/orderService";
import { Order, OrderStatus } from "@/models";

// Manage Orders list: loading, selection and bulk status changes.
// Single-order actions live in useAdminOrderDetail.

export function useAdminOrders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);

  const reload = () => {
    setIsLoading(true);
    return orderService
      .getAllOrders()
      .then((data) => setOrders(data))
      .catch(() => toast.error("Failed to load orders"))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    let ignore = false;
    orderService
      .getAllOrders()
      .then((data) => {
        if (!ignore) setOrders(data);
      })
      .catch(() => {
        if (!ignore) toast.error("Failed to load orders");
      })
      .finally(() => {
        if (!ignore) setIsLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, []);

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = (ids: string[]) => setSelectedIds(new Set(ids));
  const clearSelection = () => setSelectedIds(new Set());

  const bulkUpdateStatus = async (status: OrderStatus) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setIsBulkUpdating(true);
    try {
      const { updated, failed } = await orderService.bulkUpdateOrderStatus(ids, status);
      const byId = new Map(updated.map((o) => [o._id, o]));
      setOrders((prev) => prev.map((o) => byId.get(o._id) ?? o));
      // Partial success is reported as exactly that, not silently or as a
      // blanket failure — some orders in a mixed batch can legitimately be
      // ineligible (e.g. one already cancelled) while the rest still update.
      if (failed.length === 0) {
        toast.success(`Updated ${updated.length} order${updated.length === 1 ? "" : "s"}`);
      } else if (updated.length === 0) {
        toast.error(`Couldn't update any of the ${failed.length} selected order${failed.length === 1 ? "" : "s"}: ${failed[0].message}`);
      } else {
        toast.error(`Updated ${updated.length}, but ${failed.length} couldn't change: ${failed[0].message}`);
      }
      // Only clear orders that actually succeeded — a failed order stays
      // selected so staff can see which one(s) need a different action.
      setSelectedIds(new Set(failed.map((f) => f.id)));
    } catch {
      toast.error("Failed to update selected orders");
    } finally {
      setIsBulkUpdating(false);
    }
  };

  return { orders, isLoading, reload, selectedIds, toggleSelected, selectAll, clearSelection, isBulkUpdating, bulkUpdateStatus };
}
