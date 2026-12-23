"use client";
import { useState } from "react";
import { Minus, Plus, ShoppingBag, MapPin, Clock, Info, AlertTriangle } from "lucide-react";
import { DietMark } from "./RestaurantPage";
import { GroupHost } from "./GroupHost";
import { splitSize } from "./art";
import { api, inr, type Cart } from "./types";

export function CartPanel({ cart, onChange, disabled, onChangeLocation }: { cart: Cart | null; onChange: (c: Cart) => void; disabled?: boolean; onChangeLocation?: () => void }) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function act(path: string, init: RequestInit) {
    setBusy(true); setErr("");
    const r = await api<Cart & { error?: string }>(path, init);
    setBusy(false);
    if (r.ok) onChange(r.data); else setErr(r.data?.error ?? "Could not update the cart");
  }
  const setQty = (id: string, q: number) => act(`/api/cart/items/${id}`, { method: "PATCH", body: JSON.stringify({ quantity: q }) });
  const empty = !cart || cart.items.length === 0;

  return (
    <section aria-label="Your cart" className="rounded-xl border border-stone-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="inline-flex items-center gap-2 font-semibold"><ShoppingBag className="h-[18px] w-[18px] text-stone-500" />Cart {cart && cart.item_count > 0 && <span className="rounded-full bg-stone-900 px-2 py-0.5 text-xs font-bold text-white">{cart.item_count}</span>}</h2>
        {!empty && <button disabled={busy || disabled} onClick={() => act("/api/cart", { method: "DELETE" })} className="text-xs font-medium text-stone-500 transition hover:text-red-600 disabled:opacity-50">Clear cart</button>}
      </div>

      {empty ? (
        <div className="py-8 text-center"><ShoppingBag className="mx-auto h-9 w-9 text-stone-300" strokeWidth={1.5} /><p className="mt-2 text-sm font-medium">Your cart is empty</p><p className="text-xs text-stone-500">Add dishes from a restaurant or ask Genie.</p></div>
      ) : (
        <>
          <p className="mb-1 text-xs font-medium uppercase tracking-wider text-stone-500">From</p>
          <p className="mb-2 font-semibold">{cart!.restaurant?.name}</p>
          <ul className="divide-y divide-stone-100">
            {cart!.items.map((i) => (
              <li key={i.dish_id} className="anim-fade-up flex items-center gap-3 py-2.5 text-sm">
                <DietMark type={i.veg_type} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{splitSize(i.name).base}{splitSize(i.name).size ? <span className="font-normal text-stone-500"> · {splitSize(i.name).size}</span> : null}</span>
                  <span className="text-xs text-stone-500">{inr(i.unit_price)} each{i.allergens.length ? ` · contains ${i.allergens.join(", ").replaceAll("_", " ")}` : ""}</span>
                </span>
                <span className="flex items-center overflow-hidden rounded-lg border border-stone-300">
                  <button aria-label={`Decrease ${i.name}`} disabled={busy || disabled} onClick={() => setQty(i.dish_id, i.quantity - 1)} className="press px-2 py-1.5 transition hover:bg-stone-100 disabled:opacity-50"><Minus className="h-3.5 w-3.5" /></button>
                  <span className="min-w-6 text-center text-sm font-semibold" aria-live="polite">{i.quantity}</span>
                  <button aria-label={`Increase ${i.name}`} disabled={busy || disabled} onClick={() => setQty(i.dish_id, i.quantity + 1)} className="press px-2 py-1.5 transition hover:bg-stone-100 disabled:opacity-50"><Plus className="h-3.5 w-3.5" /></button>
                </span>
                <span className="w-16 text-right font-semibold tabular-nums">{inr(i.line_total)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1.5 border-t border-stone-200 pt-3 text-sm">
            <div className="flex justify-between"><dt className="text-stone-600">Item total</dt><dd className="tabular-nums">{inr(cart!.subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-stone-600">Delivery fee</dt><dd className="font-medium text-emerald-700">Free</dd></div>
            <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-bold"><dt>Total</dt><dd className="tabular-nums">{inr(cart!.total)}</dd></div>
            <div className="flex items-center gap-1.5 pt-1 text-xs text-stone-500"><Clock className="h-3.5 w-3.5" />Estimated delivery in {cart!.eta_minutes} min</div>
            <div className="flex items-start justify-between gap-2 text-xs text-stone-500"><dt className="flex shrink-0 items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />Deliver to</dt>
              <dd className="flex min-w-0 items-center gap-2"><span className="truncate" title={cart!.delivery_address}>{cart!.delivery_address}</span>
                {onChangeLocation && <button onClick={onChangeLocation} className="press shrink-0 font-semibold text-brand hover:underline">Change</button>}</dd></div>
          </dl>
          {cart!.over_budget && <p className="mt-3 flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />This is {inr(cart!.total - cart!.budget)} over your {inr(cart!.budget)} budget.</p>}
          {cart!.requires_extra_confirmation && <p className="mt-2 flex gap-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />Orders above {inr(cart!.extra_confirmation_threshold)} need a second confirmation of the amount.</p>}
          {cart!.problems.length > 0 && <p role="alert" className="mt-2 flex gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{cart!.problems[0].message}</p>}
          <GroupHost restaurantId={cart!.restaurant?.restaurant_id ?? null} onImported={onChange} disabled={disabled} />
        </>
      )}
      {err && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
    </section>
  );
}
