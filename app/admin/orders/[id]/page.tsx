import { notFound } from "next/navigation";
import ActionForm, { AdminInput, AdminSelect, AdminTextarea } from "@/components/admin/ActionForm";
import PrintOrderDocuments from "@/components/admin/PrintOrderDocuments";
import DeleteOrderButton from "@/components/admin/DeleteOrderButton";
import { updateDeliveryAction, updateOrderStatusAction } from "@/lib/actions/admin";
import { prisma } from "@/lib/prisma";
import { formatPrice } from "@/lib/utils";
import { GIFT_WRAP_PRICE } from "@/lib/config/store";
import OrderProgress from "@/components/orders/OrderProgress";
import LiveOrderRefresh from "@/components/orders/LiveOrderRefresh";
import { NEXT_ORDER_STATUS, getOrderProgress } from "@/lib/orders/progress";

const orderStatuses = ["pending", "confirmed", "paid", "processing", "ready_to_ship", "shipped", "out_for_delivery", "delivered", "fulfilled", "cancelled", "refunded"];
const deliveryStatuses = ["pending", "ready_to_ship", "shipped", "out_for_delivery", "delivered", "failed", "returned", "cancelled"];

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await prisma.order.findFirst({
    where: { OR: [{ id }, { orderNumber: id }] },
    include: {
      user: true,
      items: {
        include: {
          product: { include: { images: { orderBy: { sortOrder: "asc" }, take: 1 } } },
          variant: { select: { sku: true } },
        },
      },
      payments: { orderBy: { createdAt: "desc" } },
      statusHistory: { orderBy: { createdAt: "desc" }, include: { actor: { select: { fullName: true } } } },
      shipments: { orderBy: { createdAt: "asc" }, include: { items: { select: { productName: true, quantity: true } } } },
    },
  });
  if (!order) notFound();

  const address = order.shippingAddress as {
    name?: string;
    company?: string;
    phone?: string;
    line1?: string;
    line2?: string;
    landmark?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  } | null;
  const billing = order.billingAddress as {
    name?: string;
    company?: string;
    gstin?: string;
    line1?: string;
    city?: string;
    state?: string;
    postalCode?: string;
  } | null;
  const giftWrapTotal = order.items.reduce((sum, item) => {
    const customization = item.customization as { giftWrap?: boolean; giftWrapPrice?: number } | null;
    return sum + (customization?.giftWrap ? Number(customization.giftWrapPrice ?? GIFT_WRAP_PRICE) : 0);
  }, 0);

  const progress = getOrderProgress({ ...order, history: order.statusHistory });
  const nextStep = order.paymentStatus === "paid" ? NEXT_ORDER_STATUS[order.status] : undefined;

  return (
    <div className="space-y-8">
      {/* Picks up a payment confirmed by Razorpay while this page is open. */}
      <LiveOrderRefresh active={progress.awaitingPayment} intervalMs={20_000} />
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-gold-600">Order details</p>
        <h1 className="mt-2 font-display text-4xl text-navy-950">{order.orderNumber}</h1>
        <p className="mt-2 text-sm text-ink-600">{order.createdAt.toLocaleString("en-IN")}</p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <section className="panel p-5">
            <h2 className="font-display text-2xl text-navy-950">Order information</h2>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
              <Info label="Order status" value={order.status} />
              <Info label="Payment status" value={order.paymentStatus} />
              <Info label="Delivery status" value={order.deliveryStatus} />
              <Info label="Payment ID" value={order.payments[0]?.razorpayPaymentId ?? "Pending"} />
              <Info label="Razorpay order" value={order.payments[0]?.razorpayOrderId ?? "Not created"} />
              <Info label="Total" value={formatPrice(Number(order.total))} />
            </dl>
          </section>

          <PrintOrderDocuments
            orderNumber={order.orderNumber}
            placedAt={order.createdAt.toLocaleString("en-IN")}
            customerEmail={order.email}
            customerPhone={order.phone}
            total={formatPrice(Number(order.total))}
            items={order.items.map((item) => ({ name: item.productName, variant: item.variantName, quantity: item.quantity, sku: item.variant?.sku ?? item.productCode }))}
            shippingAddress={address ?? {}}
            shipments={order.shipments.map((shipment) => ({
              label: shipment.label,
              address: shipment.address as { name?: string; company?: string; phone?: string; line1?: string; line2?: string; landmark?: string; city?: string; state?: string; postalCode?: string; country?: string },
              items: shipment.items.map((item) => ({ name: item.productName, quantity: item.quantity })),
            }))}
          />

          <section className="panel p-5">
            <h2 className="font-display text-2xl text-navy-950">Customer and delivery</h2>
            <div className="mt-4 grid gap-5 text-sm md:grid-cols-3">
              <div>
                <h3 className="font-semibold text-navy-950">Customer</h3>
                <p className="mt-2">{address?.name ?? order.user?.fullName ?? "Guest"}</p>
                <p>{order.email}</p>
                <p>{order.phone}</p>
              </div>
              <div>
                <h3 className="font-semibold text-navy-950">Delivery address</h3>
                <p className="mt-2">{address?.line1}</p>
                <p>{address?.city}, {address?.state} {address?.postalCode}</p>
                <p>{address?.country ?? "IN"}</p>
              </div>
              <div>
                <h3 className="font-semibold text-navy-950">Billing</h3>
                {billing?.company ? <p className="mt-2">{billing.company}</p> : null}
                <p className={billing?.company ? "" : "mt-2"}>
                  GSTIN: {billing?.gstin ? <span className="font-mono font-semibold text-navy-950">{billing.gstin}</span> : <span className="text-ink-500">Not provided</span>}
                </p>
                {billing?.line1 ? (
                  <>
                    <p>{billing.name}</p>
                    <p>{billing.line1}</p>
                    <p>{billing.city}, {billing.state} {billing.postalCode}</p>
                  </>
                ) : null}
              </div>
            </div>
          </section>

          <section className="panel p-5">
            <h2 className="font-display text-2xl text-navy-950">Order items</h2>
            <div className="mt-4 divide-y divide-line">
              {order.items.map((item) => {
                const customization = item.customization as {
                  personalizationText?: string | null;
                  logoUrl?: string | null;
                  logoFileName?: string | null;
                  giftWrap?: boolean;
                  giftWrapPrice?: number;
                } | null;
                const image = item.product?.images[0]?.url;
                return (
                  <div key={item.id} className="grid gap-4 py-4 md:grid-cols-[88px_1fr_auto]">
                    <div className="relative aspect-square overflow-hidden border border-line bg-sunken">
                      {image ? (
                        // Product-image URLs are admin-managed and can point to external storage hosts.
                        // A native image avoids rejecting an order page when a host is not in Next's allow-list.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={image} alt={item.productName} className="h-full w-full object-contain p-2" />
                      ) : null}
                    </div>
                    <div className="text-sm">
                      <p className="font-semibold text-navy-950">{item.productName}</p>
                      <p className="text-ink-600">{item.variantName ?? "Standard"} · Qty {item.quantity}</p>
                      {item.variant?.sku ? <p className="mt-1 text-ink-600">Product code: {item.variant.sku}</p> : null}
                      {customization?.personalizationText ? <p className="mt-1">Personalization: {customization.personalizationText}</p> : null}
                      {customization?.logoFileName ? <p>Logo: {customization.logoFileName}</p> : null}
                      {customization?.logoUrl ? <a href={customization.logoUrl} target="_blank" rel="noreferrer" className="font-semibold text-gold-700">View logo</a> : null}
                      {customization?.giftWrap ? <p>Gift wrap: {formatPrice(Number(customization.giftWrapPrice ?? GIFT_WRAP_PRICE))}</p> : null}
                    </div>
                    <div className="text-sm font-semibold text-navy-950">{formatPrice(Number(item.lineTotal))}</div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Only present when the order actually splits. Without this,
              fulfilment staff would see one address on the order and have no
              way to know part of it goes somewhere else. */}
          {order.shipments.length > 0 ? (
            <section className="panel p-5">
              <h2 className="font-display text-2xl text-navy-950">
                Delivery destinations ({order.shipments.length})
              </h2>
              <p className="mt-1 text-sm text-ink-600">
                This order ships to more than one address. Each destination is charged and tracked
                separately.
              </p>
              <div className="mt-4 space-y-3">
                {order.shipments.map((shipment, index) => {
                  const to = shipment.address as {
                    name?: string;
                    phone?: string;
                    line1?: string;
                    line2?: string;
                    landmark?: string;
                    city?: string;
                    state?: string;
                    postalCode?: string;
                  } | null;

                  return (
                    <div key={shipment.id} className="border border-line p-4 text-sm">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <p className="font-semibold text-navy-950">
                          Destination {index + 1}
                          {shipment.label ? ` · ${shipment.label}` : ""}
                        </p>
                        <span className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-600">
                          {shipment.deliveryStatus.replaceAll("_", " ")}
                        </span>
                      </div>

                      <address className="mt-2 not-italic text-ink-700">
                        {to?.name}
                        {to?.phone ? ` · ${to.phone}` : ""}
                        <br />
                        {to?.line1}
                        {to?.line2 ? `, ${to.line2}` : ""}
                        {to?.landmark ? <><br />Near {to.landmark}</> : null}
                        <br />
                        {to?.city}, {to?.state} {to?.postalCode}
                      </address>

                      <ul className="mt-3 border-t border-line pt-3 text-ink-700">
                        {shipment.items.map((item, itemIndex) => (
                          <li key={itemIndex}>
                            {item.productName} &times; {item.quantity}
                          </li>
                        ))}
                      </ul>

                      <p className="mt-3 text-xs text-ink-600">
                        Merchandise {formatPrice(Number(shipment.subtotal))} · Shipping{" "}
                        {Number(shipment.shippingTotal) > 0
                          ? formatPrice(Number(shipment.shippingTotal))
                          : "Free"}
                        {shipment.trackingNumber ? ` · Tracking ${shipment.trackingNumber}` : ""}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section className="panel p-5">
            <h2 className="font-display text-2xl text-navy-950">Timeline</h2>
            <div className="mt-4 space-y-3">
              <div className="border border-line p-3 text-sm">
                <p className="font-semibold text-navy-950">Order placed</p>
                <p className="text-ink-600">{order.createdAt.toLocaleString("en-IN")}</p>
              </div>
              {order.statusHistory.map((entry) => (
                <div key={entry.id} className="border border-line p-3 text-sm">
                  <p className="font-semibold text-navy-950">{entry.toStatus.replaceAll("_", " ")}</p>
                  <p className="text-ink-600">{entry.createdAt.toLocaleString("en-IN")} · {entry.actor?.fullName ?? "System"}</p>
                  {entry.note ? <p className="mt-1 text-ink-700">{entry.note}</p> : null}
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="panel p-5">
            <h2 className="font-display text-xl text-navy-950">Order progress</h2>
            <OrderProgress className="mt-4" order={{ ...order, history: order.statusHistory }} />
            {nextStep ? (
              <ActionForm action={updateOrderStatusAction} submitLabel={`${nextStep.label} →`} className="mt-5 space-y-3 border-t border-line pt-4">
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="status" value={nextStep.status} />
                <AdminTextarea name="note" rows={2} placeholder="Note (optional)" />
                <p className="text-xs text-ink-600">The customer is emailed and their tracking page updates.</p>
              </ActionForm>
            ) : progress.awaitingPayment ? (
              <p className="mt-5 border-t border-line pt-4 text-sm text-ink-700">
                Awaiting payment. The order is accepted automatically once Razorpay confirms the payment.
              </p>
            ) : null}
          </section>

          <section className="panel p-5">
            <h2 className="font-display text-xl text-navy-950">Update status (manual)</h2>
            <ActionForm action={updateOrderStatusAction} submitLabel="Update order">
              <input type="hidden" name="orderId" value={order.id} />
              <AdminSelect name="status" defaultValue={order.status} options={orderStatuses} />
              <AdminTextarea name="note" rows={3} placeholder="Internal note" />
            </ActionForm>
          </section>

          <section className="panel p-5">
            <h2 className="font-display text-xl text-navy-950">Delivery management</h2>
            <ActionForm action={updateDeliveryAction} submitLabel="Save delivery">
              <input type="hidden" name="orderId" value={order.id} />
              <AdminSelect name="deliveryStatus" defaultValue={order.deliveryStatus} options={deliveryStatuses} />
              <AdminInput name="courierName" defaultValue={order.courierName ?? ""} placeholder="Courier name" />
              <AdminInput name="trackingNumber" defaultValue={order.trackingNumber ?? ""} placeholder="Tracking number" />
              <AdminInput name="trackingUrl" defaultValue={order.trackingUrl ?? ""} placeholder="Tracking URL" />
              <AdminInput name="shippedAt" type="date" defaultValue={dateValue(order.shippedAt)} />
              <AdminInput name="estimatedDeliveryAt" type="date" defaultValue={dateValue(order.estimatedDeliveryAt)} />
              <AdminInput name="deliveredAt" type="date" defaultValue={dateValue(order.deliveredAt)} />
              <AdminTextarea name="deliveryNotes" rows={3} defaultValue={order.deliveryNotes ?? ""} placeholder="Internal delivery notes" />
            </ActionForm>
          </section>

          <section className="border border-navy-950 bg-navy-950 p-5 text-cream-100">
            <h2 className="font-display text-xl">Totals</h2>
            <div className="mt-4 space-y-2 text-sm">
              <Row label="Product subtotal" value={formatPrice(Number(order.subtotal) - giftWrapTotal)} />
              <Row label="Gift wrap" value={formatPrice(giftWrapTotal)} />
              <Row label="Discount" value={formatPrice(Number(order.discountTotal))} />
              <Row label="Shipping" value={formatPrice(Number(order.shippingTotal))} />
              <Row label="GST" value={formatPrice(Number(order.taxTotal))} />
              <Row label="Final total" value={formatPrice(Number(order.total))} strong />
            </div>
          </section>

          <section className="panel border-red-200 p-5">
            <h2 className="font-display text-xl text-navy-950">Delete order</h2>
            <p className="mt-2 text-sm leading-6 text-ink-600">
              Permanently remove this order and all associated records.
            </p>
            <div className="mt-4">
              <DeleteOrderButton
                orderId={order.id}
                orderNumber={order.orderNumber}
                redirectAfterDelete
              />
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-ink-500">{label}</dt>
      <dd className="mt-1 font-semibold text-navy-950">{value}</dd>
    </div>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-4 ${strong ? "border-t border-white/15 pt-3 text-base font-semibold" : ""}`}><span>{label}</span><span>{value}</span></div>;
}

function dateValue(date: Date | null) {
  return date ? date.toISOString().slice(0, 10) : "";
}
