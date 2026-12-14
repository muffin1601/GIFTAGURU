/**
 * The customer-facing order journey, derived from an order's status fields
 * and its status history. Pure and client-safe: used by the account order
 * page, the order confirmation page, guest tracking and the admin order page,
 * so every view shows the same steps.
 */

export type OrderStepKey = "placed" | "accepted" | "processing" | "ready_to_ship" | "shipped" | "out_for_delivery" | "delivered";

export const ORDER_STEPS: { key: OrderStepKey; label: string; detail: string }[] = [
  { key: "placed", label: "Order placed", detail: "We have received your order." },
  { key: "accepted", label: "Payment received · Order accepted", detail: "Payment confirmed and your order is accepted." },
  { key: "processing", label: "Being prepared", detail: "Your gifts are being prepared and customised." },
  { key: "ready_to_ship", label: "Packed · Ready to ship", detail: "Packed and waiting for courier pickup." },
  { key: "shipped", label: "Shipped", detail: "Handed to the courier." },
  { key: "out_for_delivery", label: "Out for delivery", detail: "Arriving today." },
  { key: "delivered", label: "Delivered", detail: "Delivered. Thank you for gifting with us." },
];

/** Admin "move forward" target for each order status. Unpaid and closed orders have none. */
export const NEXT_ORDER_STATUS: Record<string, { status: string; label: string } | undefined> = {
  confirmed: { status: "processing", label: "Start preparing" },
  paid: { status: "processing", label: "Start preparing" },
  processing: { status: "ready_to_ship", label: "Mark packed · ready to ship" },
  ready_to_ship: { status: "shipped", label: "Mark shipped" },
  shipped: { status: "out_for_delivery", label: "Mark out for delivery" },
  out_for_delivery: { status: "delivered", label: "Mark delivered" },
  // Only offered while payment_status is paid, i.e. a refund is still owed.
  cancelled: { status: "refunded", label: "Mark refunded (after Razorpay refund)" },
};

/** Statuses a customer may cancel from themselves (mirrors lib/orders/cancel.ts). */
export const CUSTOMER_CANCELLABLE_STATUSES = ["pending", "confirmed", "paid", "processing"];

export const CANCEL_REASONS = [
  "Ordered by mistake",
  "Need to change items or quantity",
  "Delivery date does not work for us",
  "Found a better price",
  "Event or requirement cancelled",
  "Other",
] as const;

type When = Date | string;

export type OrderProgressInput = {
  status: string;
  paymentStatus: string;
  deliveryStatus: string;
  createdAt: When;
  history?: { toStatus: string; toPaymentStatus?: string | null; toDeliveryStatus?: string | null; createdAt: When }[];
};

export type OrderProgressStep = (typeof ORDER_STEPS)[number] & { state: "done" | "current" | "upcoming"; at: string | null };

export type OrderProgress = {
  steps: OrderProgressStep[];
  /** Set when the order left the normal journey (cancelled, refunded, payment failed). */
  halted: { title: string; detail: string } | null;
  /** True once nothing further will change, so live polling can stop. */
  final: boolean;
  awaitingPayment: boolean;
};

const STEP_INDEX: Record<string, number> = {
  confirmed: 1,
  paid: 1,
  processing: 2,
  ready_to_ship: 3,
  shipped: 4,
  out_for_delivery: 5,
  delivered: 6,
  fulfilled: 6,
};

function stepIndexFor(status?: string | null, deliveryStatus?: string | null, paymentStatus?: string | null) {
  return Math.max(
    status ? STEP_INDEX[status] ?? 0 : 0,
    deliveryStatus && deliveryStatus !== "pending" ? STEP_INDEX[deliveryStatus] ?? 0 : 0,
    paymentStatus === "paid" ? 1 : 0,
  );
}

const formatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

function format(value: When) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : formatter.format(date);
}

export function getOrderProgress(order: OrderProgressInput): OrderProgress {
  const current = stepIndexFor(order.status, order.deliveryStatus, order.paymentStatus);

  // Earliest time each step was reached, from the history log.
  const reachedAt: (string | null)[] = ORDER_STEPS.map(() => null);
  reachedAt[0] = format(order.createdAt);
  const history = [...(order.history ?? [])].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  for (const entry of history) {
    const index = stepIndexFor(entry.toStatus, entry.toDeliveryStatus, entry.toPaymentStatus);
    for (let step = 1; step <= index; step++) reachedAt[step] ??= format(entry.createdAt);
  }

  const terminal = current === ORDER_STEPS.length - 1;
  const steps = ORDER_STEPS.map((step, index) => ({
    ...step,
    state: index < current || (terminal && index === current) ? ("done" as const) : index === current ? ("current" as const) : ("upcoming" as const),
    at: index <= current ? reachedAt[index] : null,
  }));

  let halted: OrderProgress["halted"] = null;
  if (order.status === "refunded" || order.paymentStatus === "refunded") {
    halted = { title: "Cancelled · Refunded", detail: "This order was cancelled and the refund has been issued to the original payment method." };
  } else if ((order.status === "cancelled" || order.deliveryStatus === "cancelled") && order.paymentStatus === "paid") {
    halted = { title: "Cancelled · Refund in progress", detail: "This order was cancelled. Your refund will be processed to the original payment method within 5-7 working days." };
  } else if (order.status === "cancelled" || order.deliveryStatus === "cancelled") {
    halted = { title: "Order cancelled", detail: "This order was cancelled. No payment was taken." };
  } else if (order.paymentStatus === "failed" && current === 0) {
    halted = { title: "Payment failed", detail: "The payment did not go through, so the order is on hold. You can place it again from your cart." };
  } else if (order.deliveryStatus === "failed" || order.deliveryStatus === "returned") {
    halted = { title: order.deliveryStatus === "failed" ? "Delivery attempt failed" : "Returned to us", detail: "Our team will contact you to arrange delivery." };
  }

  return {
    steps,
    halted,
    final: terminal || (halted !== null && halted.title !== "Delivery attempt failed" && halted.title !== "Cancelled · Refund in progress"),
    awaitingPayment: current === 0 && !halted,
  };
}

/**
 * Cadence for LiveOrderRefresh on customer order pages: every 15s while a
 * payment confirmation is expected (the moment a shopper is actually
 * watching), every minute for fulfilment updates, which move on a scale of
 * hours, and not at all once the order is final.
 */
export function liveRefreshProps(progress: Pick<OrderProgress, "final" | "awaitingPayment">) {
  return { active: !progress.final, intervalMs: progress.awaitingPayment ? 15_000 : 60_000 };
}
