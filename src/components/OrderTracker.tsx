"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, BellOff, Bike, Check, ChefHat, Home, PartyPopper, Receipt, Store, ThumbsUp, type LucideIcon } from "lucide-react";
import { alertOnce, askNotifyPermission, setSound, soundOn, unlockAudio } from "./notify";
import { api, inr, type OrderView } from "./types";

const STEPS: { key: string; label: string; Icon: LucideIcon }[] = [
  { key: "PLACED", label: "Placed", Icon: Receipt },
  { key: "ACCEPTED", label: "Accepted", Icon: ThumbsUp },
  { key: "PREPARING", label: "Preparing", Icon: ChefHat },
  { key: "OUT_FOR_DELIVERY", label: "On the way", Icon: Bike },
  { key: "DELIVERED", label: "Delivered", Icon: PartyPopper },
];
const TERMINAL = new Set(["DELIVERED", "CANCELLED"]);
const PARTNERS = ["Ravi K.", "Imran S.", "Suresh P.", "Arjun M.", "Faisal A.", "Manoj T.", "Karthik R.", "Deepak N."];
const partnerFor = (id: string) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PARTNERS[h % PARTNERS.length]; };

/** Route drawn on a stylised map: restaurant (left) to the customer's door (right). Coordinates are in a 600×170 box. */
const ROUTE = "M64 128 C 170 128, 190 46, 310 74 S 470 140, 538 46";
const W = 600, H = 170;

let skew = 0; // server clock minus this browser's clock, so the rider is placed correctly even if the PC clock is off
let skewDone = false;
async function syncClock() {
  if (skewDone) return; skewDone = true;
  try { const t0 = Date.now(); const r = await fetch("/api/health", { cache: "no-store" }); const d = r.headers.get("date"); if (d) skew = Date.parse(d) - (t0 + Date.now()) / 2; } catch { /* keep 0 */ }
}

function headline(o: OrderView, partner: string, remaining: number) {
  switch (o.status) {
    case "PLACED": return { title: "Order received", sub: `Waiting for ${o.restaurant.name} to confirm` };
    case "ACCEPTED": return { title: "Restaurant accepted your order", sub: `${o.restaurant.name} is getting started` };
    case "PREPARING": return { title: "Your order is in the kitchen", sub: "Being freshly prepared. We will assign your delivery partner as soon as it is packed" };
    case "OUT_FOR_DELIVERY":
      return remaining <= 2
        ? { title: `${partner} is almost there`, sub: "Get ready to receive your order" }
        : { title: `${partner} picked up your order and is on the way`, sub: `Will reach you in about ${remaining} min` };
    case "DELIVERED": return { title: `${partner} has arrived`, sub: "Your order has reached your location. Enjoy your meal." };
    default: return { title: "Order cancelled", sub: "" };
  }
}

/** Live order card: subscribes to /api/orders/:id/stream (Server-Sent Events); shows the delivery partner riding to you. */
export function OrderTracker({ orderId, initial, onChange }: { orderId: string; initial?: OrderView; onChange?: () => void }) {
  const [order, setOrder] = useState<OrderView | undefined>(initial);
  const [live, setLive] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [sound, setSoundState] = useState(true);
  const [banner, setBanner] = useState<{ kind: "pickup" | "arrived"; text: string } | null>(null);
  const last = useRef(initial?.status);
  const pathRef = useRef<SVGPathElement>(null);
  const [len, setLen] = useState(0);
  const partner = useMemo(() => partnerFor(orderId), [orderId]);

  useEffect(() => { setSoundState(soundOn()); void syncClock(); setLen(pathRef.current?.getTotalLength() ?? 0); }, []);

  useEffect(() => {
    if (order && TERMINAL.has(order.status)) return;
    askNotifyPermission();
    const es = new EventSource(`/api/orders/${orderId}/stream`);
    es.onopen = () => setLive(true);
    es.addEventListener("order", (e) => {
      const o = JSON.parse((e as MessageEvent).data) as OrderView;
      setOrder(o);
      const prev = last.current;
      if (prev !== o.status) {
        last.current = o.status; onChange?.();
        if (prev && o.status === "OUT_FOR_DELIVERY") {
          const text = `${partner} picked up your order and is on the way`;
          if (alertOnce(`${orderId}:OFD`, "Order picked up", text, "pickup")) setBanner({ kind: "pickup", text });
        }
        if (prev && o.status === "DELIVERED") {
          const text = `${partner} has arrived at your location with your order`;
          if (alertOnce(`${orderId}:DELIVERED`, "Your driver has arrived", text, "arrived")) setBanner({ kind: "arrived", text });
        }
      }
      if (TERMINAL.has(o.status)) { es.close(); setLive(false); }
    });
    es.addEventListener("order-error", (e) => { setErr(JSON.parse((e as MessageEvent).data).message); es.close(); });
    es.onerror = () => setLive(false); // the browser reconnects on its own
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  // smooth rider movement while the order is out for delivery
  const moving = order?.status === "OUT_FOR_DELIVERY";
  useEffect(() => { if (!moving) return; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [moving]);
  useEffect(() => { if (banner?.kind === "pickup") { const t = setTimeout(() => setBanner(null), 6000); return () => clearTimeout(t); } }, [banner]);

  async function cancel() {
    setCancelling(true); setErr("");
    const r = await api<OrderView & { error?: string }>(`/api/orders/${orderId}/cancel`, { method: "POST" });
    setCancelling(false);
    if (r.ok) { setOrder(r.data); onChange?.(); } else setErr(r.data?.error ?? "Could not cancel");
  }

  if (!order) return <div className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-500">Loading order…</div>;
  const cancelled = order.status === "CANCELLED";
  const delivered = order.status === "DELIVERED";
  const idx = STEPS.findIndex((s) => s.key === order.status);

  // rider progress 0..1 along the route
  let progress = 0;
  if (delivered) progress = 1;
  else if (moving) {
    const t0 = Date.parse(order.timeline.find((t) => t.status === "OUT_FOR_DELIVERY")?.at ?? "") || now;
    const t1 = Date.parse(order.estimated_delivery_at) || t0 + 1;
    progress = Math.min(0.97, Math.max(0.02, (now + skew - t0) / Math.max(1, t1 - t0)));
  }
  const pt = len && pathRef.current ? pathRef.current.getPointAtLength((moving || delivered ? progress : 0.09) * len) : { x: 64, y: 128 };
  const rider = { left: `${(pt.x / W) * 100}%`, top: `${(pt.y / H) * 100}%` };
  const remaining = delivered ? 0 : order.eta_remaining_minutes;
  const h = headline(order, partner, remaining);

  return (
    <div className="anim-fade-up overflow-hidden rounded-xl border border-stone-200 bg-white" role="status" aria-live="polite">
      {banner && (
        <div className={`anim-fade-up relative flex items-center gap-2 px-4 py-2.5 text-sm font-semibold ${banner.kind === "arrived" ? "bg-emerald-600 text-white" : "bg-brand text-white"}`}>
          {banner.kind === "arrived" ? <PartyPopper className="h-4 w-4 anim-pop" /> : <Bike className="h-4 w-4" />}{banner.text}
          <button onClick={() => setBanner(null)} className="ml-auto text-white/80 hover:text-white" aria-label="Dismiss">✕</button>
        </div>
      )}

      <div className="p-4">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold">{order.restaurant.name}</div>
            <div className="truncate text-xs text-stone-500">{order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")} · {inr(order.total)}</div>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${cancelled ? "bg-red-100 text-red-700" : delivered ? "bg-emerald-100 text-emerald-700" : "bg-orange-100 text-brand-dark"}`}>
            {cancelled ? "Cancelled" : STEPS[idx]?.label}
          </span>
        </div>

        {!cancelled && (
          <>
            <div className="mb-2 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] font-bold leading-snug">{h.title}</p>
                <p className="text-xs text-stone-600">{h.sub}</p>
              </div>
              {!delivered && <div className="shrink-0 text-right"><div className="text-2xl font-extrabold leading-none tabular-nums">{remaining}<span className="ml-0.5 text-xs font-semibold text-stone-500">min</span></div><div className="text-[10px] uppercase tracking-wide text-stone-400">arriving</div></div>}
            </div>

            {/* map */}
            <div className="relative mx-auto aspect-[600/170] w-full max-w-[680px] overflow-hidden rounded-lg border border-stone-200 bg-[#f1f4ee]" aria-hidden="true">
              <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
                <g stroke="#e0e5da" strokeWidth="14" fill="none">
                  <path d="M0 40 H600" /><path d="M0 105 H600" /><path d="M0 160 H600" /><path d="M120 0 V170" /><path d="M300 0 V170" /><path d="M470 0 V170" />
                </g>
                <g stroke="#fff" strokeWidth="9" fill="none"><path d="M0 40 H600" /><path d="M0 105 H600" /><path d="M0 160 H600" /><path d="M120 0 V170" /><path d="M300 0 V170" /><path d="M470 0 V170" /></g>
                <rect x="140" y="52" width="46" height="40" rx="6" fill="#e3ead9" /><rect x="330" y="112" width="60" height="36" rx="6" fill="#dde8d2" /><rect x="490" y="108" width="50" height="40" rx="6" fill="#e3ead9" /><rect x="20" y="52" width="70" height="38" rx="6" fill="#e6e9df" />
                <path ref={pathRef} d={ROUTE} fill="none" stroke="#c9ccc4" strokeWidth="5" strokeDasharray="2 9" strokeLinecap="round" />
                <path d={ROUTE} fill="none" stroke="#e8501a" strokeWidth="5" strokeLinecap="round" pathLength={1} strokeDasharray={`${progress} 1`} style={{ transition: "stroke-dasharray .6s linear" }} />
              </svg>

              {/* restaurant */}
              <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${(64 / W) * 100}%`, top: `${(128 / H) * 100}%` }}>
                <span className={`grid h-9 w-9 place-items-center rounded-full border-2 border-white shadow-md ${order.status === "PREPARING" ? "bg-amber-500" : "bg-stone-800"} text-white`}><Store className="h-4 w-4" /></span>
                {order.status === "PREPARING" && [0, 1, 2].map((i) => <span key={i} className="absolute -top-2 h-3 w-1 rounded-full bg-stone-400/70" style={{ left: 8 + i * 9, animation: `steam 1.6s ${i * 0.4}s infinite ease-out` }} />)}
              </div>
              {/* home */}
              <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${(538 / W) * 100}%`, top: `${(46 / H) * 100}%` }}>
                {delivered && <span className="absolute left-1/2 top-1/2 h-9 w-9 rounded-full bg-emerald-400" style={{ animation: "ring-out 1.4s ease-out infinite" }} />}
                <span className={`relative grid h-9 w-9 place-items-center rounded-full border-2 border-white text-white shadow-md ${delivered ? "bg-emerald-600" : "bg-brand"}`}><Home className="h-4 w-4" /></span>
              </div>
              {/* delivery partner */}
              <div className="absolute z-10" style={{ ...rider, transform: "translate(-50%, -50%)", transition: "left .6s linear, top .6s linear" }}>
                <span className="relative grid h-10 w-10 place-items-center rounded-full border-2 border-white bg-white shadow-lg" style={{ animation: moving ? "ride-bob .7s ease-in-out infinite" : undefined }}>
                  <Bike className={`h-5 w-5 ${delivered ? "text-emerald-600" : "text-brand"}`} />
                </span>
              </div>
              {delivered && [0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i} className="absolute top-2 h-2 w-2 rounded-sm" style={{ left: `${72 + i * 3.5}%`, background: ["#e8501a", "#16a34a", "#f59e0b", "#3b82f6"][i % 4], animation: `confetti-fall 1.6s ${i * 0.12}s ease-in infinite` }} />)}
              <span className="absolute bottom-1.5 left-2 rounded bg-white/85 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">{order.restaurant.name}</span>
              <span className="absolute bottom-1.5 right-2 rounded bg-white/85 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">Your location</span>
            </div>

            {(moving || delivered) && (
              <div className="mt-3 flex items-center gap-3 rounded-lg bg-stone-50 p-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-stone-900 text-sm font-bold text-white">{partner[0]}</span>
                <div className="min-w-0 text-sm"><div className="font-semibold">{partner}</div><div className="text-xs text-stone-500">Your delivery partner · {delivered ? "arrived" : "on the way"}</div></div>
              </div>
            )}

            <ol className="mt-4 flex items-center">
              {STEPS.map((s, i) => (
                <li key={s.key} className="flex flex-1 items-center last:flex-none">
                  <span title={s.label} className={`flex h-8 w-8 items-center justify-center rounded-full text-sm transition ${i <= idx ? "bg-brand text-white" : "bg-stone-100 text-stone-400"} ${i === idx && !delivered ? "scale-110 animate-pulse ring-4 ring-orange-200" : ""} ${i === idx && delivered ? "anim-pop" : ""}`}>{i < idx || delivered ? <Check className="h-4 w-4" /> : <s.Icon className="h-4 w-4" />}</span>
                  {i < STEPS.length - 1 && <span className="mx-1 h-1 flex-1 overflow-hidden rounded bg-stone-200"><span className={`block h-full bg-brand transition-all duration-1000 ease-out ${i < idx ? "w-full" : "w-0"}`} /></span>}
                </li>
              ))}
            </ol>
          </>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
          <span className="min-w-0">{cancelled ? "This order was cancelled." : `Delivering to ${order.delivery_address}`}</span>
          <span className="flex items-center gap-3">
            {!TERMINAL.has(order.status) && (
              <>
                <span className={`flex items-center gap-1 ${live ? "text-emerald-600" : "text-stone-400"}`}><span className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-emerald-500" : "bg-stone-300"}`} />{live ? "live" : "reconnecting"}</span>
                <button onClick={() => { const n = !sound; setSound(n); setSoundState(n); if (n) unlockAudio(); }} aria-pressed={sound} aria-label={sound ? "Mute arrival sound" : "Unmute arrival sound"} title={sound ? "Arrival sound on" : "Arrival sound off"} className="press rounded-md p-1 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900">{sound ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}</button>
              </>
            )}
            {order.can_cancel && (
              <button onClick={cancel} disabled={cancelling} className="press rounded-lg border border-stone-300 px-2.5 py-1 font-medium text-stone-700 transition hover:border-red-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50">
                {cancelling ? "Cancelling…" : "Cancel order"}
              </button>
            )}
          </span>
        </div>
        {err && <p role="alert" className="mt-2 text-xs text-red-600">{err}</p>}
      </div>
    </div>
  );
}
