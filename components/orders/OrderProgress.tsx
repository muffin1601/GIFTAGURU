import { Check, CircleAlert } from "lucide-react";
import { getOrderProgress, type OrderProgressInput } from "@/lib/orders/progress";

/** One-line progress for tables: current step name, a segmented bar and payment state. */
export function OrderProgressCompact({ order }: { order: OrderProgressInput }) {
  const { steps, halted, awaitingPayment } = getOrderProgress(order);
  const reached = steps.filter((step) => step.state !== "upcoming").length;
  const label = halted ? halted.title : awaitingPayment ? "Awaiting payment" : steps[reached - 1].label;

  return (
    <div className="min-w-44">
      <p className={`font-semibold ${halted ? "text-red-700" : awaitingPayment ? "text-gold-700" : "text-navy-950"}`}>{label}</p>
      <div className="mt-1.5 flex gap-0.5" aria-label={`Step ${reached} of ${steps.length}`}>
        {steps.map((step, index) => (
          <span
            key={step.key}
            className={`h-1.5 flex-1 rounded-full ${halted ? "bg-red-200" : index < reached ? "bg-navy-950" : "bg-line"}`}
          />
        ))}
      </div>
      <p className="mt-1 text-xs text-ink-600">
        Step {reached}/{steps.length} · Payment {order.paymentStatus}
      </p>
    </div>
  );
}

/**
 * Vertical step tracker for an order. No hooks, so it renders in server pages
 * and inside client components (guest tracking) alike.
 */
export default function OrderProgress({ order, className = "" }: { order: OrderProgressInput; className?: string }) {
  const { steps, halted, awaitingPayment } = getOrderProgress(order);

  return (
    <div className={className}>
      {halted ? (
        <div role="status" className="mb-5 flex gap-3 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{halted.title}</p>
            <p className="mt-1">{halted.detail}</p>
          </div>
        </div>
      ) : null}

      <ol className="relative" aria-label="Order progress">
        {steps.map((step, index) => {
          const last = index === steps.length - 1;
          const done = step.state === "done";
          const current = step.state === "current";
          return (
            <li key={step.key} className="relative flex gap-4 pb-6 last:pb-0" aria-current={current ? "step" : undefined}>
              {!last ? (
                <span
                  aria-hidden="true"
                  className={`absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5 ${done ? "bg-navy-950" : "bg-line"}`}
                />
              ) : null}
              <span
                aria-hidden="true"
                className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2 text-xs font-semibold ${
                  done
                    ? "border-navy-950 bg-navy-950 text-white"
                    : current
                      ? "border-gold-600 bg-white text-gold-700 ring-4 ring-gold-600/15"
                      : "border-line bg-white text-ink-500"
                }`}
              >
                {done ? <Check className="size-4" /> : index + 1}
              </span>
              <div className="min-w-0 pt-1 text-sm">
                <p className={`font-semibold ${done || current ? "text-navy-950" : "text-ink-500"}`}>
                  {step.label}
                  {current && !halted ? <span className="ml-2 text-xs font-semibold uppercase tracking-wide text-gold-700">Current</span> : null}
                </p>
                {step.at ? <p className="mt-0.5 text-ink-600">{step.at}</p> : null}
                {current && !halted ? (
                  <p className="mt-1 text-ink-700">
                    {awaitingPayment ? "Waiting for payment confirmation. This updates automatically." : step.detail}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
