"use client";

import { useActionState, useState } from "react";
import { cancelMyOrderAction, type CancelState } from "@/lib/actions/orders";
import { CANCEL_REASONS } from "@/lib/orders/progress";

/** Customer self-cancel: reason, explicit confirmation, then the server action. */
export default function CancelOrderButton({ orderNumber, paid }: { orderNumber: string; paid: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<CancelState, FormData>(cancelMyOrderAction, {});

  if (state.success) {
    return <p role="status" className="mt-6 border border-line bg-sunken p-4 text-sm text-navy-950">{state.success}</p>;
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-6 text-sm font-semibold text-red-700 underline underline-offset-4">
        Cancel this order
      </button>
    );
  }

  return (
    <form action={action} className="mt-6 space-y-3 border border-red-200 bg-red-50/50 p-4 text-sm">
      <p className="font-semibold text-navy-950">Cancel order {orderNumber}?</p>
      <p className="text-ink-700">
        {paid
          ? "Your payment will be refunded to the original payment method within 5-7 working days."
          : "No payment has been taken for this order."}
      </p>
      <input type="hidden" name="orderNumber" value={orderNumber} />
      <label className="block">
        <span className="field-label">Reason</span>
        <select name="reason" required defaultValue="" className="field-input mt-1 w-full">
          <option value="" disabled>Choose a reason</option>
          {CANCEL_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="field-label">Anything else? (optional)</span>
        <textarea name="details" rows={2} maxLength={500} className="field-input mt-1 w-full" />
      </label>
      {state.error ? <p role="alert" className="field-error">{state.error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button disabled={pending} className="btn bg-red-700 text-white disabled:opacity-60">
          {pending ? "Cancelling…" : "Yes, cancel order"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn btn-secondary">Keep order</button>
      </div>
    </form>
  );
}
