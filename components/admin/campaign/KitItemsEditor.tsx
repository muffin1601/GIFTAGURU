"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

type Row = { productId: string | null; label: string; quantity: number };

/**
 * Kit contents editor. Each row can link a product from the existing catalogue
 * (picking one fills the label) and sets how many of it the kit contains. The
 * rows are serialised into a hidden `items` field and fully re-validated by
 * the server action.
 */
export default function KitItemsEditor({
  initial,
  catalogue,
}: {
  initial: Row[];
  catalogue: { id: string; name: string; status: string }[];
}) {
  const [rows, setRows] = useState<Row[]>(initial.length ? initial : [{ productId: null, label: "", quantity: 1 }]);
  const update = (index: number, patch: Partial<Row>) => setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const move = (index: number, delta: number) =>
    setRows((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });

  const serialised = JSON.stringify(rows.filter((row) => row.label.trim()).map((row) => ({ ...row, label: row.label.trim() })));

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-navy-950">Kit contents</legend>
      <p className="text-xs text-ink-600">Customers see the label exactly as written. Link a catalogue product where the item is one we already stock.</p>
      <input type="hidden" name="items" value={serialised} />
      {rows.map((row, index) => (
        <div key={index} className="grid gap-2 rounded border border-line p-2 sm:grid-cols-[5rem_1fr_1fr_auto]">
          <label className="text-xs">
            Qty
            <input type="number" min={1} max={100} value={row.quantity} onChange={(event) => update(index, { quantity: Math.max(1, Number(event.target.value) || 1) })} className="field-input mt-1" />
          </label>
          <label className="text-xs">
            Label shown to customers
            <input value={row.label} maxLength={160} onChange={(event) => update(index, { label: event.target.value })} className="field-input mt-1" placeholder="e.g. 2027 A5 diary" />
          </label>
          <label className="text-xs">
            Linked catalogue product (optional)
            <select
              value={row.productId ?? ""}
              onChange={(event) => {
                const product = catalogue.find((candidate) => candidate.id === event.target.value);
                update(index, { productId: product?.id ?? null, label: row.label || product?.name || "" });
              }}
              className="field-input mt-1"
            >
              <option value="">Not linked</option>
              {catalogue.map((product) => (
                <option key={product.id} value={product.id}>{product.name}{product.status !== "active" ? ` (${product.status})` : ""}</option>
              ))}
            </select>
          </label>
          <div className="flex items-end gap-1">
            <button type="button" className="admin-icon-btn" aria-label="Move item up" onClick={() => move(index, -1)}><ArrowUp className="size-4" /></button>
            <button type="button" className="admin-icon-btn" aria-label="Move item down" onClick={() => move(index, 1)}><ArrowDown className="size-4" /></button>
            <button type="button" className="admin-icon-btn" aria-label="Remove item" onClick={() => setRows((current) => current.filter((_, i) => i !== index))}><Trash2 className="size-4" /></button>
          </div>
        </div>
      ))}
      <button type="button" onClick={() => setRows((current) => [...current, { productId: null, label: "", quantity: 1 }])} className="btn btn-secondary py-1.5 text-xs">
        <Plus className="size-3.5" aria-hidden="true" /> Add item
      </button>
    </fieldset>
  );
}
