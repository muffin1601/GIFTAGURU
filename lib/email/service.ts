import "server-only";

import { isEmailConfigured, siteUrl } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { STORE_CONTACT } from "@/lib/config/store";
import {
  adminNotificationTemplate,
  confirmSignupEmailTemplate,
  customerNoticeTemplate,
  escapeHtml,
  orderEmailTemplate,
  resetPasswordEmailTemplate,
  type EmailOrder,
} from "@/lib/email/templates";

type SendEmailInput = {
  eventKey: string;
  type: string;
  to: string;
  subject: string;
  html: string;
  orderId?: string;
};

const RESEND_ENDPOINT = "https://api.resend.com/emails";

export async function sendTransactionalEmail(input: SendEmailInput) {
  const from = process.env.EMAIL_FROM || `Gifta Guru <${STORE_CONTACT.email}>`;
  const apiKey = process.env.RESEND_API_KEY;

  const existing = await prisma.emailEvent.findUnique({ where: { eventKey: input.eventKey } }).catch(() => null);
  if (existing?.status === "sent" || existing?.status === "skipped") return existing;

  if (!isEmailConfigured()) {
    console.info(`Email skipped; RESEND_API_KEY is not configured. event=${input.eventKey}`);
    return prisma.emailEvent.upsert({
      where: { eventKey: input.eventKey },
      update: { status: "skipped", errorMessage: "RESEND_API_KEY is not configured." },
      create: {
        eventKey: input.eventKey,
        type: input.type,
        recipient: input.to,
        subject: input.subject,
        orderId: input.orderId,
        status: "skipped",
        errorMessage: "RESEND_API_KEY is not configured.",
      },
    });
  }

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ from, to: input.to, subject: input.subject, html: input.html }),
    });
    const payload = (await response.json()) as { id?: string; message?: string };

    if (!response.ok) throw new Error(payload.message ?? "Resend rejected the email.");

    return prisma.emailEvent.upsert({
      where: { eventKey: input.eventKey },
      update: { status: "sent", providerId: payload.id, sentAt: new Date(), errorMessage: null },
      create: {
        eventKey: input.eventKey,
        type: input.type,
        recipient: input.to,
        subject: input.subject,
        orderId: input.orderId,
        status: "sent",
        providerId: payload.id,
        sentAt: new Date(),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown email error.";
    console.error(`Email failed. event=${input.eventKey} message=${message}`);
    return prisma.emailEvent.upsert({
      where: { eventKey: input.eventKey },
      update: { status: "failed", errorMessage: message },
      create: {
        eventKey: input.eventKey,
        type: input.type,
        recipient: input.to,
        subject: input.subject,
        orderId: input.orderId,
        status: "failed",
        errorMessage: message,
      },
    });
  }
}

export const SIGNUP_CONFIRMATION_TYPE = "signup_confirmation";

/**
 * `sendTransactionalEmail` short-circuits on an already-"sent" eventKey, which
 * is correct for order mail (one receipt per order) but fatal for confirmation
 * mail: with a fixed key of `signup:<email>:confirm`, every resend after the
 * first was silently swallowed. Each attempt therefore gets its own key, and
 * abuse is bounded by `confirmationEmailCooldownRemaining` instead.
 */
export async function sendSignupConfirmationEmail(
  email: string,
  confirmationUrl: string,
  attemptKey: string = "initial",
) {
  return sendTransactionalEmail({
    eventKey: `signup:${email}:confirm:${attemptKey}`,
    type: SIGNUP_CONFIRMATION_TYPE,
    to: email,
    subject: "Confirm your Gifta Guru account",
    html: confirmSignupEmailTemplate(confirmationUrl),
  });
}

export const PASSWORD_RESET_TYPE = "password_reset";

/**
 * Password reset mail, sent through Resend like everything else.
 *
 * Supabase's `resetPasswordForEmail` would send this through Supabase's own
 * SMTP using their default template -- unbranded, and from
 * noreply@mail.app.supabase.io. Generating the link with the admin API and
 * delivering it ourselves keeps every customer email on one mailer and one
 * design.
 */
export async function sendPasswordResetEmail(email: string, resetUrl: string, attemptKey: string = "initial") {
  return sendTransactionalEmail({
    eventKey: `reset:${email}:${attemptKey}`,
    type: PASSWORD_RESET_TYPE,
    to: email,
    subject: "Reset your Gifta Guru password",
    html: resetPasswordEmailTemplate(resetUrl),
  });
}

/**
 * Per-address, per-type throttle measured against the last attempt actually
 * recorded. Supabase rate-limits its own mailer, but these emails go through
 * Resend, so the ceiling has to live here.
 *
 * Returns the seconds remaining before another send is allowed, or 0.
 */
export async function emailCooldownRemaining(email: string, type: string, windowSeconds = 60) {
  const last = await prisma.emailEvent
    .findFirst({
      where: { recipient: email, type },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    })
    .catch(() => null);

  if (!last) return 0;
  const elapsed = (Date.now() - last.createdAt.getTime()) / 1000;
  return elapsed >= windowSeconds ? 0 : Math.ceil(windowSeconds - elapsed);
}

export async function sendOrderReceivedEmail(orderId: string) {
  const order = await getEmailOrder(orderId);
  if (!order) return null;

  return sendTransactionalEmail({
    eventKey: `order:${orderId}:received:customer`,
    type: "order_received",
    to: order.email,
    subject: `Order received ${order.orderNumber}`,
    orderId,
    html: orderEmailTemplate("Order received", "We have received your Gifta Guru order and will review it shortly.", order),
  });
}

export async function sendOrderStatusEmail(orderId: string, status: string) {
  const order = await getEmailOrder(orderId);
  if (!order) return null;

  const subject = `Order ${order.orderNumber}: ${status.replaceAll("_", " ")}`;
  return sendTransactionalEmail({
    eventKey: `order:${orderId}:status:${status}`,
    type: `order_${status}`,
    to: order.email,
    subject,
    orderId,
    html: orderEmailTemplate(subject, STATUS_EMAIL_INTRO[status] ?? "Your order status has been updated.", order),
  });
}

const STATUS_EMAIL_INTRO: Record<string, string> = {
  payment_successful: "Payment received. Your order is accepted and our team will start preparing it.",
  processing: "Your gifts are now being prepared.",
  ready_to_ship: "Your order is packed and ready for courier pickup.",
  shipped: "Your order has been shipped.",
  out_for_delivery: "Your order is out for delivery and should arrive today.",
  delivered: "Your order has been delivered. Thank you for gifting with Gifta Guru.",
  cancelled:
    "Your order has been cancelled. If you already paid, your refund will be processed to the original payment method within 5-7 working days.",
  refunded: "Your refund has been issued to the original payment method. It may take a few working days to show in your account.",
  payment_failed: "Your payment did not go through. If any amount was deducted, it is reversed automatically by your bank. You can place the order again from your cart.",
};

export async function sendAdminNewOrderEmail(orderId: string) {
  const order = await getEmailOrder(orderId);
  if (!order) return null;

  // Sent when checkout creates the order, before the customer pays, so it is
  // labelled as awaiting payment. sendAdminPaymentReceivedEmail follows once
  // the payment is captured, so the inbox separates real orders from
  // abandoned checkouts.
  return sendTransactionalEmail({
    eventKey: `order:${orderId}:received:admin`,
    type: "admin_new_order",
    to: process.env.ADMIN_EMAIL || STORE_CONTACT.email,
    subject: `New order ${order.orderNumber} - ${formatNumber(order.total)} (awaiting payment)`,
    orderId,
    html: adminNotificationTemplate("New order placed - awaiting payment", adminOrderLines(order)),
  });
}

/** Admin notice that an order's payment was captured -- the order is real. */
export async function sendAdminPaymentReceivedEmail(orderId: string) {
  const order = await getEmailOrder(orderId);
  if (!order) return null;

  return sendTransactionalEmail({
    eventKey: `order:${orderId}:paid:admin`,
    type: "admin_order_paid",
    to: process.env.ADMIN_EMAIL || STORE_CONTACT.email,
    subject: `PAID: order ${order.orderNumber} - ${formatNumber(order.total)}`,
    orderId,
    html: adminNotificationTemplate("Payment received - ready to process", adminOrderLines(order)),
  });
}

/** Admin notice that an order was cancelled, flagging any refund still owed. */
export async function sendAdminOrderCancelledEmail(
  orderId: string,
  { by, reason, refundDue }: { by: "customer" | "admin"; reason?: string; refundDue: boolean },
) {
  const order = await getEmailOrder(orderId);
  if (!order) return null;

  return sendTransactionalEmail({
    eventKey: `order:${orderId}:cancelled:admin`,
    type: "admin_order_cancelled",
    to: process.env.ADMIN_EMAIL || STORE_CONTACT.email,
    subject: `CANCELLED${by === "customer" ? " by customer" : ""}: order ${order.orderNumber}${refundDue ? ` - refund ${formatNumber(order.total)} due` : ""}`,
    orderId,
    html: adminNotificationTemplate(`Order cancelled by ${by}`, [
      reason ? `<strong>Reason:</strong> ${escapeHtml(reason)}` : "",
      refundDue
        ? `<strong>Refund due:</strong> ${formatNumber(order.total)}. Issue it from the Razorpay dashboard, then set the order to "refunded" in the admin panel.`
        : "<strong>No refund needed:</strong> the order was not paid.",
      "Stock for this order has been returned to inventory.",
      ...adminOrderLines(order),
    ].filter(Boolean)),
  });
}

/** A payment was captured for an order that had already been cancelled. */
export async function sendAdminLatePaymentEmail(orderId: string) {
  const order = await getEmailOrder(orderId);
  if (!order) return null;

  return sendTransactionalEmail({
    eventKey: `order:${orderId}:paid-after-cancel:admin`,
    type: "admin_order_paid_after_cancel",
    to: process.env.ADMIN_EMAIL || STORE_CONTACT.email,
    subject: `REFUND DUE: payment received for cancelled order ${order.orderNumber} - ${formatNumber(order.total)}`,
    orderId,
    html: adminNotificationTemplate("Payment received for a cancelled order", [
      `The customer cancelled this order, but their payment of ${formatNumber(order.total)} went through afterwards.`,
      'Issue the refund from the Razorpay dashboard, then set the order to "refunded" in the admin panel.',
      ...adminOrderLines(order),
    ]),
  });
}

function adminOrderLines(order: EmailOrder) {
  const address = order.shippingAddress ?? {};
  const field = (key: string) => (typeof address[key] === "string" ? (address[key] as string).trim() : "");
  const shipTo = [field("line1"), field("line2"), field("city"), field("state"), field("postalCode")].filter(Boolean).join(", ");

  return [
    `<strong>Order:</strong> ${escapeHtml(order.orderNumber)}`,
    `<strong>Amount:</strong> ${formatNumber(order.total)} (payment: ${escapeHtml((order.paymentStatus ?? "pending").replaceAll("_", " "))})`,
    `<strong>Customer:</strong> ${escapeHtml(field("name") || "N/A")}${field("company") ? ` (${escapeHtml(field("company"))})` : ""}`,
    `<strong>Contact:</strong> ${escapeHtml(order.email)} / ${escapeHtml(order.phone)}`,
    `<strong>GSTIN:</strong> ${typeof order.billingAddress?.gstin === "string" && order.billingAddress.gstin ? escapeHtml(order.billingAddress.gstin) : "Not provided"}`,
    `<strong>Ship to:</strong> ${shipTo ? escapeHtml(shipTo) : "N/A"}`,
    `<strong>Items:</strong><br>${(order.items ?? [])
      .map((item) => `${escapeHtml(item.productName)} x ${item.quantity} = ${formatNumber(item.lineTotal)}`)
      .join("<br>")}`,
    `<strong>Admin link:</strong> ${siteUrl()}/admin/orders/${encodeURIComponent(order.orderNumber)}`,
  ];
}

export async function sendBulkEnquiryEmail(enquiryId: string) {
  const enquiry = await prisma.bulkQuoteRequest.findUnique({ where: { id: enquiryId } });
  if (!enquiry) return null;

  await sendTransactionalEmail({
    eventKey: `bulk:${enquiryId}:customer`,
    type: "bulk_enquiry_received",
    to: enquiry.email,
    subject: "Bulk enquiry received",
    html: customerNoticeTemplate("Bulk Gifting", "Bulk enquiry received", [
      `Hi ${escapeHtml(enquiry.fullName)}, we have received your bulk gifting enquiry.`,
      "Our team will contact you shortly with next steps.",
    ]),
  });

  return sendTransactionalEmail({
    eventKey: `bulk:${enquiryId}:admin`,
    type: "admin_bulk_enquiry",
    to: process.env.ADMIN_EMAIL || STORE_CONTACT.email,
    subject: "New bulk enquiry",
    html: adminNotificationTemplate("New bulk enquiry", [
      `Customer: ${escapeHtml(enquiry.fullName)}`,
      `Company: ${enquiry.companyName ? escapeHtml(enquiry.companyName) : "N/A"}`,
      `Product: ${enquiry.productInterest ? escapeHtml(enquiry.productInterest) : "N/A"}`,
      `Quantity: ${enquiry.quantity ?? "N/A"}`,
    ]),
  });
}

export async function sendCustomizationRequestEmail(orderId: string) {
  return sendTransactionalEmail({
    eventKey: `customization:${orderId}:admin`,
    type: "admin_customization_request",
    to: process.env.ADMIN_EMAIL || STORE_CONTACT.email,
    subject: "New customization request",
    orderId,
    html: adminNotificationTemplate("New customization request", [
      `Order ID: ${orderId}`,
      `Admin link: ${siteUrl()}/admin/orders/${orderId}`,
    ]),
  });
}

export async function sendLeadEmails(leadId: string) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) return null;

  await sendTransactionalEmail({
    eventKey: `lead:${leadId}:customer`,
    type: "lead_customer_confirmation",
    to: lead.email,
    subject: "Thanks for contacting Gifta Guru",
    html: customerNoticeTemplate("Enquiry Received", "Thanks for contacting Gifta Guru", [
      `Hi ${escapeHtml(lead.name)}, thank you for reaching out to Gifta Guru.`,
      "We have received your enquiry and our corporate gifting team will contact you shortly.",
      `Requirement: ${escapeHtml(lead.message)}`,
      lead.quantity ? `Estimated quantity: ${escapeHtml(lead.quantity)}` : "",
    ].filter(Boolean)),
  });

  return sendTransactionalEmail({
    eventKey: `lead:${leadId}:admin`,
    type: "admin_new_lead",
    to: process.env.ADMIN_EMAIL || STORE_CONTACT.email,
    subject: `New ${lead.type.replaceAll("_", " ")} lead`,
    html: adminNotificationTemplate("New lead received", [
      `Lead type: ${escapeHtml(lead.type)}`,
      `Source: ${escapeHtml(lead.source)}`,
      `Customer: ${escapeHtml(lead.name)}`,
      `Company: ${lead.company ? escapeHtml(lead.company) : "N/A"}`,
      `Email: ${escapeHtml(lead.email)}`,
      `Phone: ${escapeHtml(lead.phone)}`,
      `Quantity: ${lead.quantity ? escapeHtml(lead.quantity) : "N/A"}`,
      `Product: ${lead.productName ? escapeHtml(lead.productName) : "N/A"}`,
      `Requirement: ${escapeHtml(lead.message)}`,
      `Admin link: ${siteUrl()}/admin/leads/${lead.id}`,
    ]),
  });
}

async function getEmailOrder(orderId: string): Promise<EmailOrder | null> {
  const order = await prisma.order.findFirst({
    where: { OR: [{ id: orderId }, { orderNumber: orderId }] },
    include: { items: true },
  });
  if (!order) return null;

  return {
    orderNumber: order.orderNumber,
    total: Number(order.total),
    email: order.email,
    phone: order.phone,
    status: order.status,
    paymentStatus: order.paymentStatus,
    deliveryStatus: order.deliveryStatus,
    courierName: order.courierName,
    trackingNumber: order.trackingNumber,
    trackingUrl: order.trackingUrl,
    shippingAddress: order.shippingAddress as Record<string, unknown>,
    billingAddress: order.billingAddress as Record<string, unknown> | null,
    items: order.items.map((item) => ({
      productName: item.productName,
      quantity: item.quantity,
      lineTotal: Number(item.lineTotal),
    })),
  };
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}
