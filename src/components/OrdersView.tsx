"use client";
import { useEffect, useState } from "react";
import { Receipt } from "lucide-react";
import { OrderTracker } from "./OrderTracker";
import { api, inr, type OrderView } from "./types";

export function OrdersView({ onChange }: { onChange: () => void }) {
  const [orders, setOrders] = useState<OrderView[] | null>(null);
  useEffect(() => { void api<{ orders: OrderView[] }>("/api/orders").then((r) => setOrders(r.ok ? r.data.orders : [])); }, []);
  if (!orders) return <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="skeleton h-40 rounded-2xl" />)}</div>;
  if (!orders.length) return <div className="anim-fade-up rounded-2xl border border-stone-200 bg-white p-14 text-center"><Receipt className="mx-auto h-10 w-10 text-stone-300" strokeWidth={1.5} /><p className="mt-3 font-semibold">No orders yet</p><p className="text-sm text-stone-500">Your orders and live tracking will show up here.</p></div>;
  return (
    <div className="space-y-4">
      <h1 className="anim-fade-up text-2xl font-bold tracking-tight">Your orders</h1>
      {orders.map((o, i) => (
        <div key={o.order_id} className="anim-fade-up" style={{ animationDelay: `${i * 0.05}s` }}>
          <OrderTracker orderId={o.order_id} initial={o} onChange={onChange} />
          <p className="mt-1 px-2 text-xs text-stone-500">{o.restaurant.name} · {o.items.map((x) => `${x.quantity}× ${x.name}`).join(", ")} · {inr(o.total)}</p>
        </div>
      ))}
    </div>
  );
}
