import mongoose, { ClientSession, Types } from "mongoose";
import { Order, IOrder } from "../models/Order";
import { Product } from "../models/Product";
import { SharedCart } from "../models/SharedCart";
import { orderStockMovements, recordStockMovements } from "./stockLedger";
import { notifyOrderStatus } from "./orderStatusEmail";
import { notifyStaff } from "./notify";
import { releasePromoUse } from "./promoUsage";
import { staffNewOrderNotification, staffPaymentReviewNotification, staffCourierCancelledNotification } from "./notificationMessages";

// The only legal non-cancel path: each stage moves to exactly the next one,
// no skipping (pending straight to delivered) and no going backwards.
// "cancelled" isn't on this ladder — it's handled as its own case wherever
// this is read.
const FORWARD_STEP: Record<Exclude<IOrder["status"], "cancelled">, number> = {
  pending: 0,
  paid: 1,
  shipped: 2,
  delivered: 3,
};

export async function restoreInventory(order: Pick<IOrder, "_id" | "items">, session: ClientSession) {
  // Operations on one transaction session must be sequential.
  for (const item of order.items) {
    const filter = item.isPreorder
      ? { _id: item.product, "preorder.reserved": { $gte: item.quantity } }
      : item.variant ? { _id: item.product, "variants._id": item.variant } : { _id: item.product };
    const increments = item.isPreorder ? { "preorder.reserved": -item.quantity }
      : item.variant ? { "variants.$.stock": item.quantity, stock: item.quantity } : { stock: item.quantity };
    const result = await Product.updateOne(filter, { $inc: increments }, { session });
    if (result.matchedCount !== 1) throw Object.assign(new Error("Inventory needs review before cancellation"), { status: 409 });
  }
  await recordStockMovements(orderStockMovements(order.items, "cancellation", { order: order._id as Types.ObjectId }), session);
}

export async function transitionOrder(
  id: unknown,
  status: IOrder["status"],
  // `silent` skips the customer email, for a change the customer was never
  // told the first half of (an order whose payment couldn't even be started).
  // `actor` is the staff member making the change, kept on the history entry.
  options: { owner?: string; pendingOnly?: boolean; transactionId?: string; paymentFailed?: boolean; silent?: boolean; actor?: { id?: string; name: string } } = {},
) {
  const session = await mongoose.startSession();
  let changedFrom: IOrder["status"] | undefined;
  try {
    const result = await session.withTransaction(async () => {
      changedFrom = undefined;
      const current = await Order.findById(id).session(session);
      if (!current) throw Object.assign(new Error("Order not found"), { status: 404 });
      // Someone else's order is "not found", same as a missing one, so ids can't be probed.
      if (options.owner && current.user?.toString() !== options.owner) {
        throw Object.assign(new Error("Order not found"), { status: 404 });
      }
      if (current.status === status) return current;
      if (current.status === "cancelled" || (options.pendingOnly && current.status !== "pending")) {
        throw Object.assign(new Error("This order can no longer change to that status"), { status: 409 });
      }
      if (status === "cancelled" && current.status === "pending" && current.bkashPaymentID && !options.paymentFailed) {
        throw Object.assign(new Error("Payment must be reconciled before cancellation"), { status: 409 });
      }
      // Every non-cancel move has to be exactly the next stage — no skipping
      // (e.g. pending straight to delivered) and no going backwards. Checked
      // before the payment-verification gate below so a skip attempt gets
      // the clearer "must go in order" message instead of a misleading
      // "payment must be verified" one.
      if (status !== "cancelled" && FORWARD_STEP[status] !== FORWARD_STEP[current.status] + 1) {
        throw Object.assign(new Error(`Orders must go through each stage in order — can't change from "${current.status}" to "${status}"`), { status: 409 });
      }
      if (current.source === "online" && current.paymentMethod === "bkash" && status === "paid" && !options.transactionId) {
        throw Object.assign(new Error("Online payment must be verified before fulfillment"), { status: 409 });
      }
      const updated = await Order.findOneAndUpdate(
        { _id: current._id, status: current.status },
        { $push: { statusHistory: { status, at: new Date(), ...(options.actor ? { ...(options.actor.id ? { by: options.actor.id } : {}), byName: options.actor.name } : {}) } }, $set: { status, ...(status === "delivered" && !current.deliveredAt ? { deliveredAt: new Date() } : {}), ...(status === "cancelled" && current.bkashTrxID ? { paymentReviewRequired: true } : {}), ...(status === "cancelled" && current.courierConsignmentId ? { courierCancellationNeeded: true } : {}), ...(options.transactionId ? { bkashTrxID: options.transactionId } : {}) } },
        { session, returnDocument: "after" },
      );
      if (!updated) throw Object.assign(new Error("Order changed; please retry"), { status: 409 });
      if (status === "cancelled") {
        await restoreInventory(current, session);
        await releasePromoUse(current.promoCode, session);
        // Only a still-pending online payment may release its own cart claim.
        if (current.sharedCartId && current.paymentMethod !== "cod") {
          await SharedCart.updateOne(
            { _id: current.sharedCartId, claimedOrder: current._id, fulfilledOrder: { $exists: false } },
            { $unset: { claimedOrder: 1 } }, { session },
          );
        }
      }
      if (status === "paid" && current.sharedCartId) {
        await SharedCart.updateOne(
          { _id: current.sharedCartId, claimedOrder: current._id, fulfilledOrder: { $exists: false } },
          { $set: { fulfilledOrder: current._id, fulfilledBy: current.user } }, { session },
        );
      }
      changedFrom = current.status;
      return updated;
    });
    // Only after the transaction has committed, and never awaited: the
    // customer is told about a change that really happened, and a mail
    // failure can't undo it. Every status change in the app comes through
    // here, so this one call covers staff, bulk, customer and payment paths.
    if (changedFrom && status !== "pending" && !options.silent) notifyOrderStatus(String(result._id), status, changedFrom);
    if (changedFrom) notifyStaffOfTransition(result, status, changedFrom);
    return result;
  } finally { await session.endSession(); }
}

// Staff alerts that hang off a status change (after commit, never awaited):
// an online payment arriving is a new order to pack; a cancelled order that
// was already paid needs a refund by hand. A COD order is announced by
// createOrder itself, since it never passes through "paid" from checkout.
function notifyStaffOfTransition(order: IOrder, status: IOrder["status"], from: IOrder["status"]) {
  if (status === "paid" && from === "pending" && order.paymentMethod !== "cod" && order.source === "online") {
    notifyStaff("orders:manage", staffNewOrderNotification({
      id: String(order._id), totalAmount: order.totalAmount, paymentMethod: order.paymentMethod, customerName: order.shippingAddress?.fullName,
    }));
  }
  if (status === "cancelled" && order.bkashTrxID) {
    notifyStaff("orders:manage", staffPaymentReviewNotification(String(order._id), "A paid order was cancelled — refund it by hand."));
  }
  if (status === "cancelled" && order.courierConsignmentId) {
    notifyStaff("orders:manage", staffCourierCancelledNotification(String(order._id), order.courierConsignmentId));
  }
}
