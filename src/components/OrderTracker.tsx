"use client";
import { useEffect, useRef, useState } from "react";
import { Bike, Check, ChefHat, PartyPopper, Receipt, ThumbsUp, type LucideIcon } from "lucide-react";
import { api, inr, type OrderView } from "./types";

const STEPS: { key: string; label: string; Icon: LucideIcon }[] = [
  { key: "PLACED", label: "Placed", Icon: Receipt },
  { key: "ACCEPTED", label: "Accepted", Icon: ThumbsUp },
  { key: "PREPARING", label: "Preparing", Icon: ChefHat },
  { key: "OUT_FOR_DELIVERY", label: "On the way", Icon: Bike },
  { key: "DELIVERED", label: "Delivered", Icon: PartyPopper },
];
const TERMINAL = new Set(["DELIVERED", "CANCELLED"]);

/** Live order card: subscribes to /api/orders/:id/stream (Server-Sent Events) and updates as the status changes. */
export function OrderTracker({ orderId, initial, onChange }: { orderId: string; initial?: OrderView; onChange?: () => void }) {
  const [order, setOrder] = useState<OrderView | undefined>(initial);
  const [live, setLive] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [err, setErr] = useState("");
  const last = useRef(initial?.status);

  useEffect(() => {
    if (order && TERMINAL.has(order.status)) return;
    const es = new EventSource(`/api/orders/${orderId}/stream`);
    es.onopen = () => setLive(true);
    es.addEventListener("order", (e) => {
      const o = JSON.parse((e as MessageEvent).data) as OrderView;
      setOrder(o);
      if (last.current !== o.status) { last.current = o.status; onChange?.(); }
      if (TERMINAL.has(o.status)) { es.close(); setLive(false); }
    });
    es.addEventListener("order-error", (e) => { setErr(JSON.parse((e as MessageEvent).data).message); es.close(); });
    es.onerror = () => setLive(false); // the browser reconnects on its own
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  async function cancel() {
    setCancelling(true); setErr("");
    const r = await api<OrderView & { error?: string }>(`/api/orders/${orderId}/cancel`, { method: "POST" });
    setCancelling(false);
    if (r.ok) { setOrder(r.data); onChange?.(); } else setErr(r.data?.error ?? "Could not cancel");
  }

  if (!order) return <div className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-500">Loading order…</div>;
  const cancelled = order.status === "CANCELLED";
  const idx = STEPS.findIndex((s) => s.key === order.status);

  return (
    <div className="anim-fade-up rounded-xl border border-stone-200 bg-white p-4 transition hover:shadow-md" role="status" aria-live="polite">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold">{order.restaurant.name}</div>
          <div className="text-xs text-stone-500">
            {order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")} · {inr(order.total)}
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${cancelled ? "bg-red-100 text-red-700" : order.status === "DELIVERED" ? "bg-emerald-100 text-emerald-700" : "bg-orange-100 text-brand-dark"}`}>
          {cancelled ? "Cancelled" : STEPS[idx]?.label}
        </span>
      </div>

      {!cancelled && (
        <ol className="mb-3 flex items-center">
          {STEPS.map((s, i) => (
            <li key={s.key} className="flex flex-1 items-center last:flex-none">
              <span title={s.label} className={`flex h-8 w-8 items-center justify-center rounded-full text-sm transition ${i <= idx ? "bg-brand text-white" : "bg-stone-100 text-stone-400"} ${i === idx && order.status !== "DELIVERED" ? "scale-110 animate-pulse ring-4 ring-orange-200" : ""} ${i === idx && order.status === "DELIVERED" ? "anim-pop" : ""}`}>{i < idx ? <Check className="h-4 w-4" /> : <s.Icon className="h-4 w-4" />}</span>
              {i < STEPS.length - 1 && <span className="mx-1 h-1 flex-1 overflow-hidden rounded bg-stone-200"><span className={`block h-full bg-brand transition-all duration-1000 ease-out ${i < idx ? "w-full" : "w-0"}`} /></span>}
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
        <span>
          {cancelled ? "This order was cancelled." : order.status === "DELIVERED" ? "Delivered. Enjoy your meal." : `Arriving in ~${order.eta_remaining_minutes} min · to ${order.delivery_address}`}
        </span>
        <span className="flex items-center gap-3">
          {!TERMINAL.has(order.status) && <span className={`flex items-center gap-1 ${live ? "text-emerald-600" : "text-stone-400"}`}><span className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-emerald-500" : "bg-stone-300"}`} />{live ? "live" : "reconnecting"}</span>}
          {order.can_cancel && (
            <button onClick={cancel} disabled={cancelling} className="press rounded-lg border border-stone-300 px-2.5 py-1 font-medium text-stone-700 transition hover:border-red-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50">
              {cancelling ? "Cancelling…" : "Cancel order"}
            </button>
          )}
        </span>
      </div>
      {err && <p role="alert" className="mt-2 text-xs text-red-600">{err}</p>}
    </div>
  );
}
