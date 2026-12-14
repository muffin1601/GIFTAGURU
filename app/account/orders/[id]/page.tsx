import Link from "next/link";
import { notFound } from "next/navigation";
import Container from "@/components/ui/Container";
import { isSupabaseConfigured } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import { formatPrice } from "@/lib/utils";
import OrderProgress from "@/components/orders/OrderProgress";
import LiveOrderRefresh from "@/components/orders/LiveOrderRefresh";
import { CUSTOMER_CANCELLABLE_STATUSES, getOrderProgress, liveRefreshProps } from "@/lib/orders/progress";
import CancelOrderButton from "@/components/orders/CancelOrderButton";

export default async function AccountOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isSupabaseConfigured()) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  const order = await prisma.order.findFirst({
    where: { orderNumber: id, OR: [{ userId: user.id }, { email: user.email ?? "" }] },
    include: { items: { include: { variant: { select: { sku: true } } } }, statusHistory: { orderBy: { createdAt: "asc" } } },
  });
  if (!order) notFound();

  return (
    <Container className="py-16">
      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <section className="page-card p-6">
          <p className="text-sm font-semibold uppercase tracking-wide text-gold-600">Order tracking</p>
          <h1 className="mt-2 font-display text-4xl text-navy-950">{order.orderNumber}</h1>
          <OrderProgress className="mt-6" order={{ ...order, history: order.statusHistory }} />
          <LiveOrderRefresh {...liveRefreshProps(getOrderProgress({ ...order, history: order.statusHistory }))} />
          {CUSTOMER_CANCELLABLE_STATUSES.includes(order.status) ? (
            <CancelOrderButton orderNumber={order.orderNumber} paid={order.paymentStatus === "paid"} />
          ) : ["ready_to_ship", "shipped", "out_for_delivery"].includes(order.status) ? (
            <p className="mt-6 text-sm text-ink-600">
              This order is already packed or on its way, so it can&apos;t be cancelled online.{" "}
              <Link href="/contact" className="font-semibold text-navy-950 underline">Contact us</Link> and we&apos;ll help.
            </p>
          ) : null}
        </section>
        <aside className="page-card p-6">
          <h2 className="font-display text-2xl text-navy-950">Delivery</h2>
          <p className="text-sm">Courier: {order.courierName ?? "Pending"}</p>
          <p className="text-sm">Tracking: {order.trackingNumber ?? "Pending"}</p>
          {order.trackingUrl ? <Link href={order.trackingUrl} target="_blank" className="btn btn-primary mt-4">Track shipment</Link> : null}
          <h3 className="mt-6 font-semibold text-navy-950">Items</h3>
          <div className="mt-3 space-y-2">
            {order.items.map((item) => (
              <div key={item.id} className="flex justify-between gap-4 text-sm">
                <span>
                  {item.productName} x {item.quantity}
                  {item.variant?.sku ? <span className="block text-xs text-ink-600">Product code: {item.variant.sku}</span> : null}
                </span>
                <span>{formatPrice(Number(item.lineTotal))}</span>
              </div>
            ))}
          </div>
          <div className="mt-5 border-t border-navy-950/10 pt-4 font-semibold text-navy-950">
            Total {formatPrice(Number(order.total))}
          </div>
        </aside>
      </div>
    </Container>
  );
}

