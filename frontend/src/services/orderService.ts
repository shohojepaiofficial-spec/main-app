import { api } from "@/lib/api";
import {
  CustomerHistory,
  DeliveryQuote,
  FraudCheck,
  Order,
  OrderStats,
  OrderLineInput,
  OrderStatus,
  PathaoLocation,
  PaymentMethod,
  ProductSummary,
  ShippingDetails,
  ShippingDetailsInput,
  PathaoRef,
} from "@/models";

export const getMyOrders = async (): Promise<Order[]> => {
  const { data } = await api.get<Order[]>("/orders/my");
  return data;
};

export interface CreateOrderInput {
  items: OrderLineInput[];
  shippingAddress: ShippingDetailsInput;
  promoCode?: string;
  paymentMethod?: PaymentMethod;
}

// The server is the only source of truth for prices/delivery fees/discount —
// this just sends productId + quantity + where to ship it.
let pendingOrder: { fingerprint: string; key: string } | null = null;
export const createOrder = async (input: CreateOrderInput): Promise<Order> => {
  const fingerprint = JSON.stringify(input);
  if (pendingOrder?.fingerprint !== fingerprint) pendingOrder = { fingerprint, key: crypto.randomUUID() };
  const { data } = await api.post<Order>("/orders", input, { headers: { "Idempotency-Key": pendingOrder.key } });
  pendingOrder = null;
  return data;
};

// Live checkout preview of the delivery fee for the given address — a real
// Pathao price when the zila/upazila match a serviceable location, or the
// flat per-product fee otherwise. See server's orderController#getDeliveryQuote.
export interface DeliveryQuoteInput {
  items: OrderLineInput[];
  zila: string;
  upazila: string;
  // Pathao ids picked at checkout — priced exactly, no name matching.
  pathao?: PathaoRef;
}

export const getDeliveryQuote = async (input: DeliveryQuoteInput): Promise<DeliveryQuote> => {
  const { data } = await api.post<DeliveryQuote>("/orders/delivery-quote", input);
  return data;
};

// Delivered orders' products the current user hasn't reviewed yet.
export const getReviewableProducts = async (): Promise<ProductSummary[]> => {
  const { data } = await api.get<ProductSummary[]>("/orders/reviewable");
  return data;
};

// Self-service cancellation — only works while the order is still "pending".
export const cancelOrder = async (id: string): Promise<Order> => {
  const { data } = await api.patch<Order>(`/orders/${encodeURIComponent(id)}/cancel`);
  return data;
};

// Admin ("orders:manage") only, from here down.

export const getOrderStats = async (): Promise<OrderStats> => {
  const { data } = await api.get<OrderStats>("/orders/stats");
  return data;
};

export const getAllOrders = async (): Promise<Order[]> => {
  const { data } = await api.get<Order[]>("/orders");
  return data;
};

export const getOrderById = async (id: string): Promise<Order | null> => {
  try {
    const { data } = await api.get<Order>(`/orders/${encodeURIComponent(id)}`);
    return data;
  } catch (err) {
    if ((err as { response?: { status?: number } })?.response?.status === 404) return null;
    throw err;
  }
};

export const getCustomerHistory = async (orderId: string): Promise<CustomerHistory> => {
  const { data } = await api.get<CustomerHistory>(`/orders/${orderId}/customer-history`);
  return data;
};

// FraudBD's cross-courier history for this order's phone — a separate,
// on-demand check (not loaded with the rest of the order) since it's a
// paid-per-lookup third-party call.
export const getOrderFraudCheck = async (orderId: string): Promise<FraudCheck> => {
  const { data } = await api.get<FraudCheck>(`/orders/${orderId}/fraud-check`);
  return data;
};

export const updateOrderStatus = async (id: string, status: OrderStatus): Promise<Order> => {
  const { data } = await api.patch<Order>(`/orders/${id}/status`, { status });
  return data;
};

// A phone/walk-in order the admin enters on the customer's behalf — not
// restricted to Cash on Delivery, since the admin may be recording a
// payment that already happened outside the site.
export interface AdminCreateOrderInput {
  items: OrderLineInput[];
  shippingAddress: ShippingDetails;
  promoCode?: string;
  paymentMethod: PaymentMethod;
}

let pendingAdminOrder: { fingerprint: string; key: string } | null = null;
export const adminCreateOrder = async (input: AdminCreateOrderInput): Promise<Order> => {
  const fingerprint = JSON.stringify(input);
  if (pendingAdminOrder?.fingerprint !== fingerprint) pendingAdminOrder = { fingerprint, key: crypto.randomUUID() };
  const { data } = await api.post<Order>("/orders/admin", input, { headers: { "Idempotency-Key": pendingAdminOrder.key } });
  pendingAdminOrder = null;
  return data;
};

export interface BulkUpdateResult {
  updated: Order[];
  // Orders that couldn't make this transition (e.g. one already-cancelled
  // order mixed into a batch) — the rest of the batch still goes through,
  // this is just the per-order exceptions.
  failed: { id: string; message: string }[];
}

export const bulkUpdateOrderStatus = async (ids: string[], status: OrderStatus): Promise<BulkUpdateResult> => {
  const { data } = await api.patch<BulkUpdateResult>("/orders/bulk/status", { ids, status });
  return data;
};

export const addOrderNote = async (id: string, text: string): Promise<Order> => {
  const { data } = await api.post<Order>(`/orders/${id}/notes`, { text });
  return data;
};

// Requires orders:discount — a separate, opt-in grant from orders:manage.
export interface OrderDiscountInput {
  amount: number;
  waiveDelivery: boolean;
  reason: string;
}

export const applyOrderDiscount = async (id: string, input: OrderDiscountInput): Promise<Order> => {
  const { data } = await api.patch<Order>(`/orders/${id}/discount`, input);
  return data;
};

export interface CourierInfoInput {
  provider?: "pathao" | "other";
  courierName?: string;
  consignmentId?: string;
  // Save even though Pathao has the parcel going to a different phone.
  confirmMismatch?: boolean;
  trackingStatus?: string;
  note?: string;
}

// Manual courier entry — works with or without Pathao actually connected.
export const updateCourierInfo = async (id: string, input: CourierInfoInput): Promise<Order> => {
  const { data } = await api.patch<Order>(`/orders/${id}/courier`, input);
  return data;
};

export const getPathaoCities = async (): Promise<PathaoLocation[]> => {
  const { data } = await api.get<PathaoLocation[]>("/orders/pathao/cities");
  return data;
};

export const getPathaoZones = async (cityId: number): Promise<PathaoLocation[]> => {
  const { data } = await api.get<PathaoLocation[]>(`/orders/pathao/cities/${cityId}/zones`);
  return data;
};

export const getPathaoAreas = async (zoneId: number): Promise<PathaoLocation[]> => {
  const { data } = await api.get<PathaoLocation[]>(`/orders/pathao/zones/${zoneId}/areas`);
  return data;
};

export interface BookPathaoOrderInput {
  cityId: number;
  zoneId: number;
  areaId?: number;
  weightKg: number;
  description?: string;
  specialInstruction?: string;
}

export const bookPathaoOrder = async (id: string, input: BookPathaoOrderInput): Promise<Order> => {
  const { data } = await api.post<Order>(`/orders/${id}/pathao`, input);
  return data;
};

export const refreshPathaoStatus = async (id: string): Promise<Order> => {
  const { data } = await api.post<Order>(`/orders/${id}/pathao/refresh`);
  return data;
};

// After cancelling the parcel in Pathao's merchant panel: drop the booking
// so the order can be booked again (history is kept).
export const removeCourierBooking = async (id: string): Promise<Order> => {
  const { data } = await api.delete<Order>(`/orders/${id}/courier`);
  return data;
};

// Staff booked on Pathao's own site with this order's id as the Merchant
// Order ID; Pathao's first update fills in the consignment number.
export const markBookedOnPathaoSite = async (id: string): Promise<Order> => {
  const { data } = await api.post<Order>(`/orders/${id}/courier/booked-on-pathao`);
  return data;
};

// Re-check a saved Pathao number that couldn't be checked when typed.
export const verifyCourierConsignment = async (id: string): Promise<Order> => {
  const { data } = await api.post<Order>(`/orders/${id}/courier/verify`);
  return data;
};

// Pathao's lists for the checkout address picker (from the server's cache).
// Any failure means "use our own Zila/Upazila list instead".
export const getCheckoutCities = async (): Promise<PathaoLocation[]> => {
  const { data } = await api.get<PathaoLocation[]>("/orders/locations/cities");
  return data;
};

export const getCheckoutZones = async (cityId: number): Promise<PathaoLocation[]> => {
  const { data } = await api.get<PathaoLocation[]>(`/orders/locations/cities/${cityId}/zones`);
  return data;
};

export const getCheckoutAreas = async (zoneId: number): Promise<PathaoLocation[]> => {
  const { data } = await api.get<PathaoLocation[]>(`/orders/locations/zones/${zoneId}/areas`);
  return data;
};
