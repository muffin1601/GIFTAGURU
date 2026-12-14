"use server";

import { revalidatePath } from "next/cache";
import { revalidateStorefront } from "@/lib/cache/storefront";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { logAdminAction } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { sendOrderStatusEmail } from "@/lib/email/service";
import { cancelOrder } from "@/lib/orders/cancel";
import { MIN_ORDER_QUANTITY } from "@/lib/config/store";

const statusFlow = {
  pending: ["confirmed", "processing", "cancelled"],
  confirmed: ["processing", "ready_to_ship", "cancelled"],
  paid: ["processing", "ready_to_ship", "cancelled", "refunded"],
  processing: ["ready_to_ship", "shipped", "cancelled"],
  ready_to_ship: ["shipped", "cancelled"],
  shipped: ["out_for_delivery", "delivered"],
  out_for_delivery: ["delivered"],
  delivered: ["refunded"],
  fulfilled: ["refunded"],
  cancelled: ["refunded"],
  refunded: [],
} as const;

const updateOrderStatusSchema = z.object({
  orderId: z.string().uuid(),
  status: z.enum(["pending", "confirmed", "paid", "processing", "ready_to_ship", "shipped", "out_for_delivery", "delivered", "fulfilled", "cancelled", "refunded"]),
  note: z.string().trim().max(1000).optional(),
});

const deliverySchema = z.object({
  orderId: z.string().uuid(),
  deliveryStatus: z.enum(["pending", "ready_to_ship", "shipped", "out_for_delivery", "delivered", "failed", "returned", "cancelled"]),
  courierName: z.string().trim().max(120).optional(),
  trackingNumber: z.string().trim().max(160).optional(),
  trackingUrl: z.string().trim().url().optional().or(z.literal("")),
  shippedAt: z.string().optional(),
  estimatedDeliveryAt: z.string().optional(),
  deliveredAt: z.string().optional(),
  deliveryNotes: z.string().trim().max(1000).optional(),
});

const deleteOrderSchema = z.object({
  orderId: z.string().uuid(),
  redirectToOrders: z.enum(["true"]).optional(),
});

export async function deleteOrderAction(
  _state: { error?: string; success?: string },
  formData: FormData,
): Promise<{ error?: string; success?: string }> {
  const admin = await requireAdmin();
  const parsed = deleteOrderSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Invalid order." };

  const order = await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUnique({
      where: { id: parsed.data.orderId },
      select: {
        id: true,
        orderNumber: true,
        email: true,
        total: true,
        status: true,
        paymentStatus: true,
        createdAt: true,
        discountUsage: { select: { discountId: true } },
      },
    });
    if (!existing) return null;

    await tx.order.delete({ where: { id: existing.id } });
    for (const { discountId } of existing.discountUsage) {
      await tx.discount.updateMany({
        where: { id: discountId, usedCount: { gt: 0 } },
        data: { usedCount: { decrement: 1 } },
      });
    }

    return existing;
  });

  if (!order) return { error: "Order not found." };

  await logAdminAction(admin, {
    action: "order.deleted",
    entityType: "order",
    entityId: order.id,
    before: order,
  });

  revalidatePath("/admin/orders");
  if (parsed.data.redirectToOrders) redirect("/admin/orders");
  return { success: `Order ${order.orderNumber} deleted.` };
}

export async function updateOrderStatusAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const parsed = updateOrderStatusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid status update." };

  const order = await prisma.order.findUnique({ where: { id: parsed.data.orderId } });
  if (!order) return { error: "Order not found." };

  const allowed = statusFlow[order.status] as readonly string[];
  if (order.status !== parsed.data.status && !allowed.includes(parsed.data.status)) {
    return { error: `Cannot change order from ${order.status} to ${parsed.data.status}.` };
  }

  // Cancelling returns stock and flags any refund owed; shared with the
  // customer's own cancel so both paths behave identically.
  if (parsed.data.status === "cancelled" && order.status !== "cancelled") {
    const result = await cancelOrder({ orderId: order.id, by: "admin", actorId: admin.id, reason: parsed.data.note });
    if (!result.ok) return { error: result.error };
    await logAdminAction(admin, {
      action: "order.status_changed",
      entityType: "order",
      entityId: order.id,
      before: { status: order.status },
      after: { status: "cancelled", note: parsed.data.note, refundDue: result.refundDue },
    });
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${order.orderNumber}`);
    return {
      success: result.refundDue
        ? "Order cancelled and stock returned. A refund is due: issue it in Razorpay, then mark the order refunded."
        : "Order cancelled and stock returned.",
    };
  }

  const refunding = parsed.data.status === "refunded" && order.status !== "refunded";

  await prisma.$transaction([
    prisma.order.update({
      where: { id: order.id },
      data: {
        status: parsed.data.status,
        deliveryStatus: statusToDelivery(parsed.data.status, order.deliveryStatus),
        deliveredAt: parsed.data.status === "delivered" ? new Date() : order.deliveredAt,
        ...(refunding ? { paymentStatus: "refunded" as const } : {}),
      },
    }),
    prisma.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: parsed.data.status,
        ...(refunding ? { fromPaymentStatus: order.paymentStatus, toPaymentStatus: "refunded" as const } : {}),
        fromDeliveryStatus: order.deliveryStatus,
        toDeliveryStatus: statusToDelivery(parsed.data.status, order.deliveryStatus),
        actorId: admin.id,
        note: parsed.data.note,
      },
    }),
  ]);

  await logAdminAction(admin, {
    action: "order.status_changed",
    entityType: "order",
    entityId: order.id,
    before: { status: order.status },
    after: { status: parsed.data.status, note: parsed.data.note },
  });

  await sendOrderStatusEmail(order.id, parsed.data.status);
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${order.orderNumber}`);
  return { success: "Order status updated." };
}

export async function updateDeliveryAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const parsed = deliverySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid delivery details." };

  const order = await prisma.order.findUnique({ where: { id: parsed.data.orderId } });
  if (!order) return { error: "Order not found." };

  await prisma.$transaction([
    prisma.order.update({
      where: { id: order.id },
      data: {
        deliveryStatus: parsed.data.deliveryStatus,
        courierName: parsed.data.courierName || null,
        trackingNumber: parsed.data.trackingNumber || null,
        trackingUrl: parsed.data.trackingUrl || null,
        shippedAt: parsed.data.shippedAt ? new Date(parsed.data.shippedAt) : null,
        estimatedDeliveryAt: parsed.data.estimatedDeliveryAt ? new Date(parsed.data.estimatedDeliveryAt) : null,
        deliveredAt: parsed.data.deliveredAt ? new Date(parsed.data.deliveredAt) : null,
        deliveryNotes: parsed.data.deliveryNotes || null,
      },
    }),
    prisma.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromDeliveryStatus: order.deliveryStatus,
        toDeliveryStatus: parsed.data.deliveryStatus,
        toStatus: order.status,
        actorId: admin.id,
        note: parsed.data.deliveryNotes,
      },
    }),
  ]);

  await logAdminAction(admin, {
    action: "order.delivery_updated",
    entityType: "order",
    entityId: order.id,
    before: { deliveryStatus: order.deliveryStatus },
    after: { deliveryStatus: parsed.data.deliveryStatus, courierName: parsed.data.courierName, trackingNumber: parsed.data.trackingNumber },
  });

  await sendOrderStatusEmail(order.id, parsed.data.deliveryStatus);
  revalidatePath(`/admin/orders/${order.orderNumber}`);
  return { success: "Delivery details updated." };
}

export async function updateInventoryAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    inventoryId: z.string().uuid(),
    quantityAvailable: z.coerce.number().int().min(0),
    lowStockThreshold: z.coerce.number().int().min(0),
    reason: z.string().trim().max(300).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid inventory update." };

  const inventory = await prisma.inventory.findUnique({ where: { id: parsed.data.inventoryId } });
  if (!inventory) return { error: "Inventory record not found." };

  const quantityChange = parsed.data.quantityAvailable - inventory.quantityAvailable;
  await prisma.$transaction([
    prisma.inventory.update({
      where: { id: inventory.id },
      data: {
        quantityAvailable: parsed.data.quantityAvailable,
        lowStockThreshold: parsed.data.lowStockThreshold,
      },
    }),
    prisma.inventoryAdjustment.create({
      data: {
        inventoryId: inventory.id,
        variantId: inventory.variantId,
        type: "manual",
        quantityChange,
        quantityAfter: parsed.data.quantityAvailable,
        reason: parsed.data.reason,
        actorId: admin.id,
      },
    }),
  ]);

  await logAdminAction(admin, {
    action: "inventory.adjusted",
    entityType: "inventory",
    entityId: inventory.id,
    before: { quantityAvailable: inventory.quantityAvailable, lowStockThreshold: inventory.lowStockThreshold },
    after: { quantityAvailable: parsed.data.quantityAvailable, lowStockThreshold: parsed.data.lowStockThreshold, reason: parsed.data.reason },
  });

  revalidateStorefront();
  revalidatePath("/admin/inventory");
  return { success: "Inventory updated." };
}

export async function updateBulkQuoteAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    id: z.string().uuid(),
    status: z.enum(["new", "contacted", "quoted", "negotiating", "converted", "closed", "won", "lost"]),
    adminNotes: z.string().trim().max(2000).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid enquiry update." };

  const before = await prisma.bulkQuoteRequest.findUnique({ where: { id: parsed.data.id }, select: { status: true } });
  await prisma.bulkQuoteRequest.update({
    where: { id: parsed.data.id },
    data: { status: parsed.data.status, adminNotes: parsed.data.adminNotes },
  });
  await logAdminAction(admin, {
    action: "bulk_quote.status_changed",
    entityType: "bulk_quote_request",
    entityId: parsed.data.id,
    before,
    after: { status: parsed.data.status },
  });
  revalidatePath("/admin/bulk-enquiries");
  return { success: "Bulk enquiry updated." };
}

export async function updateLeadAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    id: z.string().uuid(),
    status: z.enum(["new", "contacted", "qualified", "quoted", "negotiating", "converted", "closed"]),
    adminNotes: z.string().trim().max(2000).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid lead update." };

  const before = await prisma.lead.findUnique({ where: { id: parsed.data.id }, select: { status: true } });
  await prisma.lead.update({
    where: { id: parsed.data.id },
    data: { status: parsed.data.status, adminNotes: parsed.data.adminNotes },
  });
  await logAdminAction(admin, {
    action: "lead.status_changed",
    entityType: "lead",
    entityId: parsed.data.id,
    before,
    after: { status: parsed.data.status },
  });
  revalidatePath("/admin/leads");
  revalidatePath(`/admin/leads/${parsed.data.id}`);
  return { success: "Lead updated." };
}

export async function updateCustomizationAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    id: z.string().uuid(),
    status: z.enum(["pending", "in_review", "approved", "rejected", "completed"]),
    adminNotes: z.string().trim().max(2000).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid customization update." };

  await logAdminAction(admin, { action: "customization.status_changed", entityType: "customization_request", entityId: parsed.data.id, after: { status: parsed.data.status } });
  await prisma.customizationRequest.update({
    where: { id: parsed.data.id },
    data: { status: parsed.data.status, adminNotes: parsed.data.adminNotes },
  });
  revalidatePath("/admin/customizations");
  return { success: "Customization request updated." };
}

const optionalPositiveInteger = z.preprocess(
  (value) => value === "" || value === null ? undefined : value,
  z.coerce.number().int().min(1).optional(),
);

const optionalDate = z.preprocess(
  (value) => value === "" || value === null ? undefined : value,
  z.string().optional(),
);

const couponSchema = z.object({
  code: z.string().trim().min(3).max(40).transform((value) => value.toUpperCase()),
  description: z.string().trim().max(300).optional(),
  type: z.enum(["percentage", "fixed"]),
  value: z.coerce.number().positive(),
  minOrderValue: z.coerce.number().min(0).default(0),
  maxUses: optionalPositiveInteger,
  perUserLimit: optionalPositiveInteger,
  startsAt: optionalDate,
  expiresAt: optionalDate,
  isActive: z.string().optional().transform((value) => value === "true"),
}).superRefine((coupon, context) => {
  if (coupon.type === "percentage" && coupon.value > 100) {
    context.addIssue({ code: "custom", path: ["value"], message: "Percentage discounts cannot exceed 100%." });
  }
  if (coupon.startsAt && coupon.expiresAt && new Date(coupon.startsAt) >= new Date(coupon.expiresAt)) {
    context.addIssue({ code: "custom", path: ["expiresAt"], message: "Expiry date must be after the start date." });
  }
});

function couponData(coupon: z.infer<typeof couponSchema>) {
  return {
    code: coupon.code,
    description: coupon.description || null,
    type: coupon.type,
    value: coupon.value,
    minOrderValue: coupon.minOrderValue,
    maxUses: coupon.maxUses ?? null,
    perUserLimit: coupon.perUserLimit ?? null,
    startsAt: coupon.startsAt ? new Date(coupon.startsAt) : null,
    expiresAt: coupon.expiresAt ? new Date(coupon.expiresAt) : null,
    isActive: coupon.isActive,
  };
}

export async function createCouponAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const parsed = couponSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid coupon." };

  const existing = await prisma.discount.findUnique({ where: { code: parsed.data.code } });
  if (existing) return { error: "That coupon code already exists. Edit it below instead." };
  const coupon = await prisma.discount.create({ data: couponData(parsed.data) });
  await logAdminAction(admin, { action: "coupon.created", entityType: "discount", entityId: coupon.id, after: coupon });
  revalidatePath("/admin/coupons");
  return { success: "Coupon created." };
}

export async function updateCouponAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const parsed = couponSchema.safeExtend({ id: z.string().uuid() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid coupon." };

  const before = await prisma.discount.findUnique({ where: { id: parsed.data.id } });
  if (!before) return { error: "Coupon not found." };
  const clash = await prisma.discount.findFirst({ where: { code: parsed.data.code, id: { not: parsed.data.id } } });
  if (clash) return { error: "That coupon code is already in use." };

  const coupon = await prisma.discount.update({ where: { id: parsed.data.id }, data: couponData(parsed.data) });
  await logAdminAction(admin, { action: "coupon.updated", entityType: "discount", entityId: coupon.id, before, after: coupon });
  revalidatePath("/admin/coupons");
  return { success: "Coupon updated." };
}

export async function deleteCouponAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({ id: z.string().uuid() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Invalid coupon." };

  const coupon = await prisma.discount.findUnique({
    where: { id: parsed.data.id },
    include: { _count: { select: { usage: true } } },
  });
  if (!coupon) return { error: "Coupon not found." };
  if (coupon._count.usage > 0) return { error: "This coupon has order history. Deactivate it instead of deleting it." };

  await prisma.discount.delete({ where: { id: coupon.id } });
  await logAdminAction(admin, { action: "coupon.deleted", entityType: "discount", entityId: coupon.id, before: coupon });
  revalidatePath("/admin/coupons");
  return { success: "Coupon deleted." };
}

// Every key here is actually read back by lib/data/store-settings.ts and used
// to price checkout server-side (or shown as informational shipping copy).
// Previously this list also included store_name/contact_phone/whatsapp_number/
// support_email, which nothing ever read -- the form silently discarded them.
const NUMERIC_STORE_SETTINGS = ["minimum_quantity", "gift_wrap_price", "free_shipping_threshold", "shipping_charge", "gst_rate_percent"];
const TEXT_STORE_SETTINGS = ["shipping_message", "shipping_timeline"];

export async function updateStoreSettingsAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const entries = [...NUMERIC_STORE_SETTINGS, ...TEXT_STORE_SETTINGS];

  for (const key of NUMERIC_STORE_SETTINGS) {
    const raw = formData.get(key);
    if (raw !== null && !Number.isFinite(Number(raw))) {
      return { error: `${key.replaceAll("_", " ")} must be a number.` };
    }
  }
  if (Number(formData.get("minimum_quantity")) < MIN_ORDER_QUANTITY) {
    return { error: `Minimum order quantity must be at least ${MIN_ORDER_QUANTITY}.` };
  }
  await prisma.$transaction(async (tx) => {
    for (const key of entries) {
      const rawValue = String(formData.get(key) ?? "");
      const numeric = NUMERIC_STORE_SETTINGS.includes(key);
      await tx.storeSetting.upsert({ where: { key }, update: { value: numeric ? Number(rawValue) : rawValue }, create: { key, value: numeric ? Number(rawValue) : rawValue } });
    }
  });

  await logAdminAction(admin, { action: "store_settings.updated", entityType: "store_setting", after: Object.fromEntries(entries.map((key) => [key, formData.get(key)])) });
  revalidatePath("/admin/settings");
  revalidatePath("/", "layout");
  return { success: "Store settings updated." };
}

const addPriceTierSchema = z.object({
  productId: z.string().uuid(),
  minQuantity: z.coerce.number().int().min(MIN_ORDER_QUANTITY),
  unitPrice: z.coerce.number().min(0),
});

export async function addPriceTierAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const parsed = addPriceTierSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid price tier." };

  const product = await prisma.product.findUnique({ where: { id: parsed.data.productId }, select: { basePrice: true, slug: true } });
  if (!product) return { error: "Product not found." };
  if (parsed.data.unitPrice >= Number(product.basePrice)) {
    return { error: "Tier price must be lower than the base price to reward higher quantities." };
  }

  await prisma.productPriceTier.upsert({
    where: { productId_minQuantity: { productId: parsed.data.productId, minQuantity: parsed.data.minQuantity } },
    update: { unitPrice: parsed.data.unitPrice },
    create: { productId: parsed.data.productId, minQuantity: parsed.data.minQuantity, unitPrice: parsed.data.unitPrice },
  });

  await logAdminAction(admin, {
    action: "price_tier.saved",
    entityType: "product",
    entityId: parsed.data.productId,
    after: { minQuantity: parsed.data.minQuantity, unitPrice: parsed.data.unitPrice },
  });
  revalidateStorefront();
  revalidatePath(`/admin/products/${parsed.data.productId}`);
  revalidatePath(`/products/${product.slug}`);
  return { success: "Price tier saved." };
}

const deletePriceTierSchema = z.object({
  tierId: z.string().uuid(),
  productId: z.string().uuid(),
});

export async function deletePriceTierAction(_state: { error?: string; success?: string }, formData: FormData) {
  const admin = await requireAdmin();
  const parsed = deletePriceTierSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Invalid price tier." };

  const product = await prisma.product.findUnique({ where: { id: parsed.data.productId }, select: { slug: true } });
  await prisma.productPriceTier.delete({ where: { id: parsed.data.tierId } }).catch(() => null);

  await logAdminAction(admin, { action: "price_tier.removed", entityType: "product", entityId: parsed.data.productId, before: { tierId: parsed.data.tierId } });
  revalidateStorefront();
  revalidatePath(`/admin/products/${parsed.data.productId}`);
  if (product) revalidatePath(`/products/${product.slug}`);
  return { success: "Price tier removed." };
}

const updateCustomerRoleSchema = z.object({
  profileId: z.string().uuid(),
  role: z.enum(["customer", "admin", "super_admin"]),
});

export async function updateCustomerRoleAction(
  _state: { error?: string; success?: string },
  formData: FormData,
) {
  const admin = await requireAdmin();
  // Only a super_admin can grant or revoke admin access -- an ordinary admin
  // could otherwise promote themselves or anyone else to super_admin.
  if (admin.role !== "super_admin") {
    return { error: "Only a super admin can change account roles." };
  }

  const parsed = updateCustomerRoleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid role." };

  if (parsed.data.profileId === admin.id && parsed.data.role !== "super_admin") {
    return { error: "You cannot remove your own super admin access." };
  }

  const target = await prisma.profile.findUnique({ where: { id: parsed.data.profileId } });
  if (!target) return { error: "Account not found." };

  if (target.role === "super_admin" && parsed.data.role !== "super_admin") {
    const remaining = await prisma.profile.count({
      where: { role: "super_admin", id: { not: target.id } },
    });
    if (remaining === 0) {
      return { error: "At least one super admin must remain." };
    }
  }

  await prisma.profile.update({
    where: { id: parsed.data.profileId },
    data: { role: parsed.data.role },
  });

  await logAdminAction(admin, {
    action: "profile.role_changed",
    entityType: "profile",
    entityId: parsed.data.profileId,
    before: { role: target.role },
    after: { role: parsed.data.role },
  });
  revalidatePath(`/admin/customers/${parsed.data.profileId}`);
  revalidatePath("/admin/customers");
  return { success: `Role updated to ${parsed.data.role.replaceAll("_", " ")}.` };
}

function statusToDelivery(status: string, fallback: "pending" | "ready_to_ship" | "shipped" | "out_for_delivery" | "delivered" | "failed" | "returned" | "cancelled") {
  if (status === "ready_to_ship") return "ready_to_ship";
  if (status === "shipped") return "shipped";
  if (status === "out_for_delivery") return "out_for_delivery";
  if (status === "delivered" || status === "fulfilled") return "delivered";
  if (status === "cancelled") return "cancelled";
  return fallback;
}
