import Link from "next/link";
import { OrderStatus, PaymentStatus, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatPrice } from "@/lib/utils";
import PrintOrderDocuments from "@/components/admin/PrintOrderDocuments";
import DeleteOrderButton from "@/components/admin/DeleteOrderButton";
import ActionForm, { AdminSelect } from "@/components/admin/ActionForm";
import { OrderProgressCompact } from "@/components/orders/OrderProgress";
import LiveOrderRefresh from "@/components/orders/LiveOrderRefresh";
import { updateOrderStatusAction } from "@/lib/actions/admin";
import { NEXT_ORDER_STATUS } from "@/lib/orders/progress";

const orderStatuses: OrderStatus[] = ["pending", "confirmed", "processing", "ready_to_ship", "shipped", "out_for_delivery", "delivered", "cancelled", "refunded"];
const paymentStatuses: PaymentStatus[] = ["pending", "paid", "failed", "refunded"];

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string; status?: string; payment?: string; sort?: string; page?: string }>;
}) {
  const params = await searchParams;
  const page = Math.max(Number(params?.page ?? 1), 1);
  const pageSize = 20;
  const q = params?.q?.trim();
  const status = orderStatuses.includes(params?.status as OrderStatus) ? params?.status as OrderStatus : undefined;
  const payment = paymentStatuses.includes(params?.payment as PaymentStatus) ? params?.payment as PaymentStatus : undefined;

  const where: Prisma.OrderWhereInput = {
    ...(status ? { status } : {}),
    ...(payment ? { paymentStatus: payment } : {}),
    ...(q
      ? {
          OR: [
            { orderNumber: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: params?.sort === "oldest" ? { createdAt: "asc" } : { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        user: { select: { fullName: true } },
        items: { select: { productName: true, variantName: true, productCode: true, quantity: true } },
        shipments: { include: { items: { select: { productName: true, quantity: true } } } },
        statusHistory: { select: { toStatus: true, toPaymentStatus: true, toDeliveryStatus: true, createdAt: true } },
      },
    }),
    prisma.order.count({ where }),
  ]);

  return (
    <div className="space-y-6">
      {/* New orders and payments confirmed by Razorpay appear without a reload. */}
      <LiveOrderRefresh intervalMs={30_000} />
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-gold-600">Sales</p>
        <h1 className="mt-2 font-display text-4xl text-navy-950">Orders</h1>
      </div>

      <form className="panel grid gap-3 p-4 md:grid-cols-[1fr_180px_180px_140px]">
        <input name="q" defaultValue={q} placeholder="Search order, email, phone" className="field-input text-sm" />
        <select name="status" defaultValue={status ?? ""} className="field-input text-sm">
          <option value="">All statuses</option>
          {orderStatuses.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
        </select>
        <select name="payment" defaultValue={payment ?? ""} className="field-input text-sm">
          <option value="">All payments</option>
          {paymentStatuses.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <button className="btn btn-primary">Filter</button>
      </form>

      <div className="panel overflow-x-auto">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-sunken text-xs uppercase tracking-wide text-ink-600">
              <tr>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Progress</th>
                <th className="px-4 py-3">Update status</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {orders.map((order) => {
                const address = order.shippingAddress as { name?: string; company?: string; phone?: string; line1?: string; line2?: string; landmark?: string; city?: string; state?: string; postalCode?: string; country?: string } | null;
                return (
                  <tr key={order.id}>
                    <td className="px-4 py-3 font-semibold text-navy-950"><Link href={`/admin/orders/${order.orderNumber}`}>{order.orderNumber}</Link></td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-navy-950">{address?.name ?? order.user?.fullName ?? "Guest"}</p>
                      <p className="text-ink-600">{order.email}</p>
                      <p className="text-ink-500">{order.phone}</p>
                    </td>
                    <td className="px-4 py-3">{formatPrice(Number(order.total))}</td>
                    <td className="px-4 py-3"><OrderProgressCompact order={{ ...order, history: order.statusHistory }} /></td>
                    <td className="px-4 py-3">
                      <div className="flex min-w-48 flex-col gap-2">
                        {order.paymentStatus === "paid" && NEXT_ORDER_STATUS[order.status] ? (
                          <ActionForm action={updateOrderStatusAction} submitLabel={`${NEXT_ORDER_STATUS[order.status]!.label} →`} className="space-y-1">
                            <input type="hidden" name="orderId" value={order.id} />
                            <input type="hidden" name="status" value={NEXT_ORDER_STATUS[order.status]!.status} />
                          </ActionForm>
                        ) : null}
                        <details className="text-xs">
                          <summary className="cursor-pointer text-ink-600">Change status…</summary>
                          <ActionForm action={updateOrderStatusAction} submitLabel="Update" className="mt-2 space-y-2">
                            <input type="hidden" name="orderId" value={order.id} />
                            <AdminSelect name="status" defaultValue={order.status} options={orderStatuses} />
                          </ActionForm>
                        </details>
                      </div>
                    </td>
                    <td className="px-4 py-3">{order.createdAt.toLocaleDateString("en-IN")}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-2">
                        <PrintOrderDocuments
                          variant="slip-button"
                          orderNumber={order.orderNumber}
                          placedAt={order.createdAt.toLocaleString("en-IN")}
                          customerEmail={order.email}
                          customerPhone={order.phone}
                          total={formatPrice(Number(order.total))}
                          items={order.items.map((item) => ({ name: item.productName, variant: item.variantName, sku: item.productCode, quantity: item.quantity }))}
                          shippingAddress={address ?? {}}
                          shipments={order.shipments.map((shipment) => ({
                            label: shipment.label,
                            address: shipment.address as { name?: string; company?: string; phone?: string; line1?: string; line2?: string; landmark?: string; city?: string; state?: string; postalCode?: string; country?: string },
                            items: shipment.items.map((item) => ({ name: item.productName, quantity: item.quantity })),
                          }))}
                        />
                        <DeleteOrderButton orderId={order.id} orderNumber={order.orderNumber} compact />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {orders.length === 0 ? <p className="p-6 text-sm text-ink-600">No orders match the current filters.</p> : null}
      </div>

      <div className="flex items-center justify-between text-sm text-ink-600">
        <span>Showing {orders.length} of {total}</span>
        <div className="flex gap-2">
          {page > 1 ? <Link href={`/admin/orders?page=${page - 1}`} className="btn btn-secondary">Previous</Link> : null}
          {page * pageSize < total ? <Link href={`/admin/orders?page=${page + 1}`} className="btn btn-secondary">Next</Link> : null}
        </div>
      </div>
    </div>
  );
}
