"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth/session";
import { CANCEL_REASONS, cancelOrder } from "@/lib/orders/cancel";
import { clientKey, consume } from "@/lib/rate-limit";

const cancelSchema = z.object({
  orderNumber: z.string().trim().min(1).max(40),
  reason: z.enum(CANCEL_REASONS, { message: "Please choose a reason." }),
  details: z.string().trim().max(500).optional(),
});

export type CancelState = { error?: string; success?: string };

/** Customer cancels their own order from the account order page. */
export async function cancelMyOrderAction(_state: CancelState, formData: FormData): Promise<CancelState> {
  const limit = consume(await clientKey("order-cancel"), 5, 60_000);
  if (!limit.ok) return { error: "Please wait a moment and try again." };

  const user = await getSessionUser();
  if (!user) return { error: "Please log in again to cancel this order." };

  const parsed = cancelSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form." };

  // Ownership: the same rule the order page uses to show the order.
  const order = await prisma.order.findFirst({
    where: { orderNumber: parsed.data.orderNumber, OR: [{ userId: user.id }, { email: user.email ?? "" }] },
    select: { id: true, orderNumber: true },
  });
  if (!order) return { error: "Order not found." };

  const reason = [parsed.data.reason, parsed.data.details].filter(Boolean).join(" - ");
  const result = await cancelOrder({ orderId: order.id, by: "customer", actorId: user.id, reason });
  if (!result.ok) return { error: result.error };

  revalidatePath(`/account/orders/${order.orderNumber}`);
  revalidatePath("/account/orders");
  revalidatePath("/admin/orders");
  return {
    success: result.refundDue
      ? "Your order is cancelled. Your refund will be processed to the original payment method within 5-7 working days."
      : "Your order is cancelled.",
  };
}
