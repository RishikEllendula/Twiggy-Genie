"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AuthScreen } from "./AuthScreen";
import { CartPanel } from "./CartPanel";
import { Chat } from "./Chat";
import dynamic from "next/dynamic";
import { ChevronDown, Compass, MapPin, Receipt, Settings2, ShoppingBag, Sparkles, X, CheckCircle2, AlertTriangle } from "lucide-react";
import { Footer } from "./Footer";
import { Logo } from "./Logo";
import { Explore } from "./Explore";
import { OrdersView } from "./OrdersView";
import { ProfileDialog } from "./ProfileDialog";
import { RestaurantPage } from "./RestaurantPage";
import { unlockAudio } from "./notify";
import { allergenLabel, api, inr, type AddToCart, type Cart, type OrderView, type UserProfile, type View } from "./types";

const LocationPicker = dynamic(() => import("./LocationPicker").then((m) => m.LocationPicker), { ssr: false });

/* eslint-disable @typescript-eslint/no-explicit-any */
const STATUS_LABEL: Record<string, string> = { PLACED: "Placed", ACCEPTED: "Accepted", PREPARING: "Preparing", OUT_FOR_DELIVERY: "On the way", DELIVERED: "Delivered", CANCELLED: "Cancelled" };

/** URL hash <-> view, so the browser Back button and reloads behave like real pages. */
function parseHash(h: string): View {
  const m = h.replace(/^#\/?/, "").split("/");
  if (m[0] === "restaurant" && m[1]) return { name: "restaurant", id: m[1] };
  if (m[0] === "genie") return { name: "genie" };
  if (m[0] === "orders") return { name: "orders" };
  return { name: "explore" };
}
const toHash = (v: View) => (v.name === "explore" ? "#/" : v.name === "restaurant" ? `#/restaurant/${v.id}` : `#/${v.name}`);

interface ToastMsg { id: number; text: string; kind: "ok" | "err" }

export function GenieApp() {
  const [user, setUser] = useState<UserProfile | null | undefined>(undefined);
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [view, setViewState] = useState<View>({ name: "explore" });
  const [drawer, setDrawer] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [prompt, setPrompt] = useState<{ text: string; n: number } | null>(null);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const [swap, setSwap] = useState<{ dishId: string; qty: number; from: string; to?: string } | null>(null);
  const [bump, setBump] = useState(0);
  const toastId = useRef(0);

  useEffect(() => {
    const read = () => setViewState(parseHash(window.location.hash));
    read(); window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const go = useCallback((v: View) => { window.location.hash = toHash(v); window.scrollTo({ top: 0, behavior: "smooth" }); }, []);

  const toast = useCallback((text: string, kind: "ok" | "err" = "ok") => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  const refreshCart = useCallback(async () => { const r = await api<Cart>("/api/cart"); if (r.ok) setCart(r.data); }, []);
  const refreshOrders = useCallback(async () => { const r = await api<{ orders: OrderView[] }>("/api/orders"); if (r.ok) setOrders(r.data.orders.slice(0, 4)); }, []);
  const refreshAll = useCallback(() => { void refreshCart(); void refreshOrders(); }, [refreshCart, refreshOrders]);
  const setCartAnimated = useCallback((c: Cart) => { setCart((old) => { if ((old?.item_count ?? 0) !== c.item_count) setBump((b) => b + 1); return c; }); }, []);

  // browsers only allow sound after a user gesture: unlock it on the first click so the arrival chime can play later
  useEffect(() => {
    const unlock = () => { unlockAudio(); window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); };
    window.addEventListener("pointerdown", unlock); window.addEventListener("keydown", unlock);
    return () => { window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); };
  }, []);
  useEffect(() => { void api<{ user: UserProfile }>("/api/auth/me").then((r) => setUser(r.ok ? r.data.user : null)); }, []);
  useEffect(() => { if (user) refreshAll(); }, [user, refreshAll]);

  /** Add / set a dish from the browsing UI. The SERVER applies every guardrail; we only translate its answer. */
  const add: AddToCart = useCallback(async (dishId, qty, mode = "add") => {
    const r = await api<Cart & { error?: string; code?: string }>("/api/cart/items", { method: "POST", body: JSON.stringify({ dish_id: dishId, quantity: qty, mode }) });
    if (r.ok) { setCartAnimated(r.data); if (mode === "add") toast("Added to cart"); return true; }
    if (r.data?.code === "DIFFERENT_RESTAURANT") { setSwap({ dishId, qty, from: cart?.restaurant?.name ?? "another restaurant" }); return false; }
    toast(r.data?.error ?? "Could not add that", "err");
    return false;
  }, [cart, setCartAnimated, toast]);

  async function confirmSwap() {
    if (!swap) return;
    const s = swap; setSwap(null);
    await api("/api/cart", { method: "DELETE" });
    const r = await api<Cart>("/api/cart/items", { method: "POST", body: JSON.stringify({ dish_id: s.dishId, quantity: s.qty, mode: "set" }) });
    if (r.ok) { setCartAnimated(r.data); toast("Started a new cart"); } else await refreshCart();
  }

  const askGenie = useCallback((text: string) => { setPrompt((p) => ({ text, n: (p?.n ?? 0) + 1 })); go({ name: "genie" }); setDrawer(false); }, [go]);

  /** Pin chosen on the map (while browsing or checking out): saved to the profile, ETAs and cart checks follow the new point. */
  async function saveLocation(p: { lat: number; lng: number; address: string; city: string }) {
    setShowMap(false);
    const r = await api<{ user: UserProfile; error?: string }>("/api/auth/me", { method: "PATCH", body: JSON.stringify({ city: p.city, address: p.address, lat: p.lat, lng: p.lng }) });
    if (r.ok) { setUser(r.data.user); void refreshCart(); toast(`Delivering to ${p.address.split(",")[0]}`); } else toast((r.data as any)?.error ?? "Could not save the location", "err");
  }

  async function logout() { await api("/api/auth/logout", { method: "POST" }); setUser(null); setCart(null); setOrders([]); }

  if (user === undefined) return <div className="flex min-h-screen items-center justify-center text-stone-500"><div className="typing"><span /><span /><span /></div></div>;
  if (user === null) return <AuthScreen onAuthed={setUser} />;

  const nav: { v: View["name"]; label: string; Icon: typeof Compass }[] = [{ v: "explore", label: "Restaurants", Icon: Compass }, { v: "genie", label: "Genie", Icon: Sparkles }, { v: "orders", label: "Orders", Icon: Receipt }];
  const active = view.name === "restaurant" ? "explore" : view.name;
  const count = cart?.item_count ?? 0;
  const where = user.address && !/^Central /.test(user.address) ? user.address : user.city;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-3 sm:gap-3 md:gap-6 md:px-5">
          <button onClick={() => go({ name: "explore" })} className="press shrink-0 transition hover:opacity-80" aria-label="Twiggy home"><Logo compact /></button>
          <button onClick={() => setShowMap(true)} className="press group hidden min-w-0 max-w-xs items-center gap-1.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-stone-100 sm:flex" aria-label="Change delivery location">
            <MapPin className="h-4 w-4 shrink-0 text-brand" /><span className="min-w-0"><span className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500">Deliver to</span><span className="block truncate text-sm font-semibold">{where}</span></span>
            <ChevronDown className="h-4 w-4 shrink-0 text-stone-400 transition group-hover:translate-y-0.5" />
          </button>
          <nav className="ml-auto flex items-center gap-1" aria-label="Main">
            {nav.map(({ v, label, Icon }) => (
              <button key={v} onClick={() => go({ name: v } as View)} aria-current={active === v ? "page" : undefined}
                className={`press relative inline-flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium transition sm:px-3 ${active === v ? "text-brand" : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"}`}>
                <Icon className="h-[18px] w-[18px]" /><span className="hidden md:inline">{label}</span>
                {active === v && <span className="absolute inset-x-3 -bottom-[13px] h-0.5 rounded-full bg-brand" />}
              </button>
            ))}
          </nav>
          <button onClick={() => setDrawer(true)} className="press relative inline-flex items-center gap-2 rounded-lg bg-stone-900 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand" aria-label={`Open cart, ${count} items`}>
            <ShoppingBag className="h-[18px] w-[18px]" /><span className="hidden sm:inline">Cart</span>
            {count > 0 && <span key={bump} className="anim-pop grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-[11px] font-bold text-stone-900">{count}</span>}
          </button>
          <button onClick={() => setShowProfile(true)} className="press group flex items-center gap-2 rounded-full border border-stone-200 py-1 pl-1 pr-3 text-sm transition hover:border-stone-400" aria-label="Edit preferences">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand">{user.name.trim().slice(0, 1).toUpperCase() || "G"}</span>
            <span className="hidden max-w-24 truncate font-medium lg:inline">{user.name}</span><Settings2 className="hidden h-4 w-4 text-stone-400 transition group-hover:rotate-45 lg:block" />
          </button>
        </div>
        <button onClick={() => setShowMap(true)} className="flex w-full items-center gap-2 border-t border-stone-100 px-4 py-2 text-left text-sm sm:hidden" aria-label="Change delivery location"><MapPin className="h-4 w-4 shrink-0 text-brand" /><span className="truncate font-medium">{where}</span><ChevronDown className="ml-auto h-4 w-4 text-stone-400" /></button>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-6 md:px-5">
        <div key={view.name === "restaurant" ? view.id : view.name} className={view.name === "genie" ? "hidden" : "anim-fade-in"}>
          {view.name === "explore" && <Explore onChangeLocation={() => setShowMap(true)} user={user} onOpen={(id) => go({ name: "restaurant", id })} onAskGenie={askGenie} add={add} />}
          {view.name === "restaurant" && <RestaurantPage id={view.id} cart={cart} add={add} onBack={() => go({ name: "explore" })} onCart={() => setDrawer(true)} />}
          {view.name === "orders" && <OrdersView onChange={refreshOrders} />}
        </div>
        {/* Chat stays mounted so the conversation survives while browsing */}
        <div className={view.name === "genie" ? "anim-fade-in grid h-[calc(100vh-140px)] gap-4 md:grid-cols-[1fr_340px]" : "hidden"}>
          <div className="min-h-0"><Chat user={user} onCart={setCartAnimated} onTurnEnd={refreshAll} onOrderChange={refreshOrders} prompt={prompt} /></div>
          <aside className="scroll-thin hidden min-h-0 space-y-4 overflow-y-auto md:block">
            <CartPanel cart={cart} onChange={setCartAnimated} onChangeLocation={() => setShowMap(true)} />
            <RecentOrders orders={orders} />
          </aside>
        </div>
      </main>

      {view.name !== "genie" && (
        <button onClick={() => go({ name: "genie" })} className="anim-sheet press fixed bottom-5 right-4 z-30 inline-flex items-center gap-2 rounded-full bg-stone-900 px-5 py-3 text-sm font-semibold text-white shadow-xl transition hover:bg-brand hover:shadow-2xl md:right-8" aria-label="Ask Genie">
          <Sparkles className="h-[18px] w-[18px]" /> Ask Genie
        </button>
      )}
      {view.name !== "genie" && <Footer />}

      {drawer && (
        <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true" aria-label="Your cart">
          <div className="anim-fade-in absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
          <div className="anim-drawer absolute right-0 top-0 flex h-full w-full max-w-md flex-col gap-4 overflow-y-auto bg-cream p-5 shadow-2xl">
            <div className="flex items-center justify-between"><h2 className="text-lg font-bold tracking-tight">Your order</h2><button onClick={() => setDrawer(false)} className="press rounded-full p-2 transition hover:bg-stone-200" aria-label="Close cart"><X className="h-5 w-5" /></button></div>
            <CartPanel cart={cart} onChange={setCartAnimated} onChangeLocation={() => setShowMap(true)} />
            {cart && cart.item_count > 0 && (
              <button onClick={() => askGenie("Please preview my cart so I can review it before ordering.")} className="press inline-flex items-center justify-center gap-2 rounded-xl bg-brand py-3 font-semibold text-white transition hover:bg-brand-dark"><Sparkles className="h-4 w-4" />Review and place order with Genie</button>
            )}
            <p className="text-center text-xs text-stone-500">Genie shows you a final summary and places the order only after you confirm.</p>
            <RecentOrders orders={orders} />
          </div>
        </div>
      )}

      {swap && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4" role="alertdialog" aria-modal="true" aria-label="Switch restaurant">
          <div className="anim-sheet w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold tracking-tight">Start a new cart?</h2>
            <p className="mt-1 text-sm text-stone-600">Your cart has items from <b>{swap.from}</b>. A cart can hold one restaurant at a time.</p>
            <div className="mt-5 flex justify-end gap-2"><button onClick={() => setSwap(null)} className="press rounded-lg px-4 py-2 text-sm font-medium text-stone-600 transition hover:bg-stone-100">Keep my cart</button><button onClick={confirmSwap} className="press rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark">Replace</button></div>
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-0 top-16 z-[70] flex flex-col items-center gap-2" aria-live="polite">
        {toasts.map((t) => <div key={t.id} role={t.kind === "err" ? "alert" : "status"} className={`anim-sheet inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white shadow-xl ${t.kind === "err" ? "bg-red-600" : "bg-stone-900"}`}>{t.kind === "err" ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4 text-emerald-400" />}{t.text}</div>)}
      </div>

      {showMap && <LocationPicker initial={{ lat: user.lat, lng: user.lng, city: user.city, address: user.address }} onChoose={saveLocation} onClose={() => setShowMap(false)} />}
      {showProfile && <ProfileDialog user={user} onClose={() => setShowProfile(false)} onSaved={(u) => { setUser(u); void refreshCart(); }} onLogout={logout} />}
    </div>
  );
}

function RecentOrders({ orders }: { orders: OrderView[] }) {
  if (!orders.length) return null;
  return (
    <section aria-label="Recent orders" className="rounded-xl border border-stone-200 bg-white p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-stone-500">Recent orders</h2>
      <ul className="space-y-2 text-sm">
        {orders.map((o) => (
          <li key={o.order_id} className="flex items-center justify-between gap-2">
            <span className="min-w-0"><span className="block truncate font-medium">{o.restaurant.name}</span><span className="text-xs text-stone-500">{inr(o.total)} · {o.items.reduce((s, i) => s + i.quantity, 0)} item(s)</span></span>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${o.status === "CANCELLED" ? "bg-red-100 text-red-700" : o.status === "DELIVERED" ? "bg-emerald-100 text-emerald-700" : "bg-orange-100 text-brand-dark"}`}>{STATUS_LABEL[o.status] ?? o.status}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
