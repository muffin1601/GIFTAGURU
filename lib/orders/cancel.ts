import "server-only";

import type { OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sendAdminOrderCancelledEmail, sendOrderStatusEmail } from "@/lib/email/service";
import { CANCEL_REASONS, CUSTOMER_CANCELLABLE_STATUSES } from "@/lib/orders/progress";

/**
 * Statuses a customer may cancel from themselves. Once an order is packed it
 * is with the courier workflow, so later cancellations go through support.
 */
export const CUSTOMER_CANCELLABLE = CUSTOMER_CANCELLABLE_STATUSES as readonly OrderStatus[];
export { CANCEL_REASONS };

export type CancelResult = { ok: true; orderNumber: string; refundDue: boolean } | { ok: false; error: string };

/**
 * Cancels an order and returns its stock: an unpaid order's reservation is
 * released, a paid order's deducted stock is put back. A paid order stays
 * payment_status = paid until an admin issues the Razorpay refund and marks
 * it refunded, so the refund cannot be forgotten.
 *
 * Runs in a transaction that re-reads the order with a row lock, so a payment
 * capture or a second cancel arriving at the same moment cannot double-restock.
 */
export async function cancelOrder({
  orderId,
  by,
  actorId,
  reason,
}: {
  orderId: string;
  by: "customer" | "admin";
  actorId?: string | null;
  reason?: string;
}): Promise<CancelResult> {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM public.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) return { ok: false as const, error: "Order not found." };
    if (order.status === "cancelled") return { ok: false as const, error: "This order is already cancelled." };
    if (by === "customer" && !CUSTOMER_CANCELLABLE.includes(order.status)) {
      return { ok: false as const, error: "This order has already been packed or shipped, so it can't be cancelled online. Please contact us and we'll help." };
    }
    if (by === "admin" && ["delivered", "fulfilled", "refunded"].includes(order.status)) {
      return { ok: false as const, error: `A ${order.status} order cannot be cancelled.` };
    }

    const paid = order.paymentStatus === "paid";
    // A failed payment already released its reservation (markPaymentFailed).
    const holdsStock = paid || order.paymentStatus === "pending";

    if (holdsStock) {
      for (const item of order.items) {
        if (!item.variantId) continue;
        const rows = paid
          ? await tx.$queryRaw<Array<{ id: string; quantity_available: number }>>`
              update public.inventory set quantity_available = quantity_available + ${item.quantity}
              where variant_id = ${item.variantId}::uuid returning id, quantity_available`
          : await tx.$queryRaw<Array<{ id: string; quantity_available: number }>>`
              update public.inventory set quantity_reserved = greatest(quantity_reserved - ${item.quantity}, 0)
              where variant_id = ${item.variantId}::uuid returning id, quantity_available`;
        const inventory = rows[0];
        if (inventory) {
          await tx.inventoryAdjustment.create({
            data: {
              inventoryId: inventory.id,
              variantId: item.variantId,
              type: "order_released",
              quantityChange: paid ? item.quantity : 0,
              quantityAfter: inventory.quantity_available,
              reference: order.orderNumber,
              reason: paid ? "Order cancelled after payment; stock returned." : "Order cancelled before payment; reservation released.",
            },
          });
        }
      }
    }

    const note = [
      by === "customer" ? "Cancelled by customer." : "Cancelled by admin.",
      reason ? `Reason: ${reason}` : null,
      paid ? "Refund due." : null,
    ]
      .filter(Boolean)
      .join(" ");

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: "cancelled",
        deliveryStatus: "cancelled",
        deliveryNotes: order.deliveryNotes ? `${order.deliveryNotes}\n${note}` : note,
      },
    });
    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: "cancelled",
        fromPaymentStatus: order.paymentStatus,
        toPaymentStatus: order.paymentStatus,
        fromDeliveryStatus: order.deliveryStatus,
        toDeliveryStatus: "cancelled",
        actorId: actorId ?? null,
        note,
      },
    });

    return { ok: true as const, orderNumber: order.orderNumber, refundDue: paid };
  });

  if (result.ok) {
    await Promise.all([
      sendOrderStatusEmail(orderId, "cancelled"),
      sendAdminOrderCancelledEmail(orderId, { by, reason, refundDue: result.refundDue }),
    ]);
  }
  return result;
}
