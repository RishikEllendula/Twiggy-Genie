"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Clock, MapPin, Search, Truck, ShoppingBag, Plus, Minus, EyeOff, Eye, Flame, ShieldAlert } from "lucide-react";
import { dishPhoto, restaurantCover, splitSize } from "./art";
import { Rating } from "./Explore";
import { FoodImage } from "./FoodImage";
import { api, inr, type AddToCart, type BrowseDish, type Cart, type MenuData } from "./types";

/** Indian veg / non-veg / egg marker */
export function DietMark({ type }: { type: string }) {
  const c = type === "veg" ? "border-green-600 text-green-600" : type === "egg" ? "border-amber-500 text-amber-500" : "border-red-600 text-red-600";
  return <span title={type === "nonveg" ? "Non-veg" : type === "egg" ? "Contains egg" : "Veg"} className={`grid h-4 w-4 shrink-0 place-items-center rounded-[3px] border-2 bg-white ${c}`}><span className="h-2 w-2 rounded-full bg-current" /></span>;
}

interface Group { base: string; type: string; spice: number; allergens: string[]; rating: number; variants: BrowseDish[]; blocked: boolean; reason?: string; photo: string }

function groupDishes(ds: BrowseDish[]): Group[] {
  const m = new Map<string, Group>();
  for (const d of ds) {
    const { base } = splitSize(d.name);
    const g = m.get(base) ?? { base, type: d.veg_type, spice: d.spice_level, allergens: d.allergens, rating: d.rating, variants: [], blocked: !d.available_to_you, reason: d.blocked_reason, photo: dishPhoto(d.name) };
    g.variants.push(d); m.set(base, g);
  }
  return [...m.values()].map((g) => ({ ...g, variants: g.variants.sort((a, b) => a.price - b.price) })).sort((a, b) => Number(a.blocked) - Number(b.blocked) || b.rating - a.rating);
}

export function RestaurantPage({ id, cart, add, onBack, onCart }: { id: string; cart: Cart | null; add: AddToCart; onBack: () => void; onCart: () => void }) {
  const [menu, setMenu] = useState<MenuData | null>(null);
  const [missing, setMissing] = useState(false);
  const [q, setQ] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [busyId, setBusyId] = useState("");

  useEffect(() => { setMenu(null); setMissing(false); void api<MenuData>(`/api/restaurants/${id}/menu`).then((r) => { if (r.ok) setMenu(r.data); else setMissing(true); }); }, [id]);

  const qtyOf = (dishId: string) => cart?.items.find((i) => i.dish_id === dishId)?.quantity ?? 0;
  const groups = useMemo(() => {
    if (!menu) return [];
    const t = q.trim().toLowerCase();
    return groupDishes(menu.dishes.filter((d) => (showHidden || d.available_to_you) && (!vegOnly || d.veg_type === "veg") && (!t || d.name.toLowerCase().includes(t))));
  }, [menu, q, vegOnly, showHidden]);

  async function change(dishId: string, delta: number) { setBusyId(dishId); await add(dishId, qtyOf(dishId) + delta, "set"); setBusyId(""); }

  if (missing) return <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center"><p className="font-semibold">Restaurant not found</p><button onClick={onBack} className="mt-3 text-sm font-semibold text-brand hover:underline">Back to restaurants</button></div>;
  if (!menu) return <div className="space-y-4" aria-busy="true"><div className="skeleton h-64 rounded-2xl" />{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-28 rounded-2xl" />)}</div>;

  const r = menu.restaurant;
  const cover = restaurantCover(r.restaurant_id, r.cuisine);
  const hiddenCount = menu.dishes.length - menu.available_count;
  const here = cart?.restaurant?.restaurant_id === id ? cart : null;

  return (
    <div className="space-y-6 pb-24">
      <button onClick={onBack} className="press -mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 transition hover:text-brand"><ArrowLeft className="h-4 w-4" />All restaurants</button>

      <header className="anim-fade-up relative overflow-hidden rounded-2xl text-white shadow-sm">
        <FoodImage src={cover.src} alt="" position={cover.position} scale={cover.scale} className="absolute inset-0 !bg-stone-800" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/20" />
        <div className="relative px-6 pb-6 pt-32 md:px-10 md:pt-40">
          <p className="text-xs font-semibold uppercase tracking-widest text-white/80">{r.cuisine}</p>
          <div className="mt-1 flex flex-wrap items-center gap-3"><h1 className="text-3xl font-bold tracking-tight md:text-4xl">{r.name}</h1><Rating r={r.rating} /></div>
          <p className="mt-2 max-w-2xl text-sm text-white/80">{r.description}</p>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-white/90">
            <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" />{r.travel_minutes ?? "–"} min travel</span>
            {r.distance_km !== null && <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" />{r.distance_km} km away</span>}
            <span className="inline-flex items-center gap-1.5"><Truck className="h-4 w-4" />Free delivery</span>
            <span>Hours {r.open_hours}</span>
            <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${menu.can_order_now ? "bg-emerald-500" : "bg-red-600"}`}>{menu.can_order_now ? "Open now" : "Closed"}</span>
          </div>
        </div>
      </header>

      <div className="sticky top-[64px] z-20 -mx-1 flex flex-wrap items-center gap-2 bg-cream/95 px-1 py-2.5 backdrop-blur">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Search this menu</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search in ${r.name}`} className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-10 pr-4 text-sm outline-none transition focus:border-stone-900" />
        </label>
        <button onClick={() => setVegOnly(!vegOnly)} aria-pressed={vegOnly} className={`press inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition ${vegOnly ? "border-green-600 bg-green-50 text-green-800" : "border-stone-300 bg-white hover:border-stone-900"}`}><DietMark type="veg" />Veg only</button>
        {hiddenCount > 0 && (
          <button onClick={() => setShowHidden(!showHidden)} aria-pressed={showHidden} className={`press inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition ${showHidden ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white hover:border-stone-900"}`}>
            {showHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}{showHidden ? "Hide" : "Show"} {hiddenCount} unavailable for you
          </button>
        )}
      </div>

      {!menu.can_order_now && <p role="status" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">This restaurant cannot take orders right now. You can still browse the menu.</p>}
      <p className="flex items-center gap-2 text-sm text-stone-500"><ShieldAlert className="h-4 w-4 text-emerald-600" />{menu.available_count} of {menu.dishes.length} dishes match your diet and allergies.</p>

      {groups.length === 0 ? <p className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-stone-500">No dishes match your search.</p> : (
        <ul className="grid gap-x-8 md:grid-cols-2">
          {groups.map((g, i) => (
            <li key={g.base} className={`anim-fade-up border-b border-stone-200 py-5 ${g.blocked ? "opacity-60" : ""}`} style={{ animationDelay: `${Math.min(i, 14) * 0.025}s` }}>
              <div className="flex gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><DietMark type={g.type} /><Rating r={g.rating} className="!px-1 !py-0 !text-[11px]" /></div>
                  <h3 className="mt-1.5 text-base font-semibold tracking-tight">{g.base}</h3>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
                    {g.spice > 0 && <span className="inline-flex items-center gap-0.5 text-red-600"><Flame className="h-3 w-3" />{["", "Mild", "Medium", "Spicy", "Very spicy", "Extra hot"][Math.min(g.spice, 5)]}</span>}
                    {g.allergens.length > 0 && <span>Contains {g.allergens.join(", ").replaceAll("_", " ")}</span>}
                  </p>
                  {g.blocked && <p className="mt-2 rounded-md bg-red-50 px-2 py-1 text-xs font-medium text-red-700">Not available for you: {g.reason}</p>}
                  {!g.blocked && (
                    <div className="mt-3 space-y-1.5">
                      {g.variants.map((v) => {
                        const n = qtyOf(v.dish_id);
                        return (
                          <div key={v.dish_id} className="flex items-center justify-between gap-2 text-sm">
                            <span className="min-w-0 truncate"><span className="font-medium">{splitSize(v.name).size || "Regular"}</span><span className="text-stone-400"> · {v.eta_minutes} min</span></span>
                            <span className="flex shrink-0 items-center gap-3"><span className="font-semibold tabular-nums">{inr(v.price)}</span>
                              {n === 0 ? (
                                <button disabled={!menu.can_order_now || busyId === v.dish_id} onClick={() => void change(v.dish_id, 1)} className="press w-20 rounded-lg border border-emerald-600 py-1 text-sm font-bold text-emerald-700 transition hover:bg-emerald-600 hover:text-white disabled:opacity-40">ADD</button>
                              ) : (
                                <span className="flex w-20 items-center justify-between overflow-hidden rounded-lg bg-emerald-600 text-white">
                                  <button disabled={busyId === v.dish_id} onClick={() => void change(v.dish_id, -1)} className="press px-2 py-1.5 transition hover:bg-emerald-700" aria-label={`Remove one ${g.base}`}><Minus className="h-3.5 w-3.5" /></button>
                                  <span key={n} className="anim-pop text-sm font-bold">{n}</span>
                                  <button disabled={busyId === v.dish_id} onClick={() => void change(v.dish_id, 1)} className="press px-2 py-1.5 transition hover:bg-emerald-700" aria-label={`Add one more ${g.base}`}><Plus className="h-3.5 w-3.5" /></button>
                                </span>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <FoodImage src={g.photo} alt={g.base} className={`h-28 w-28 shrink-0 rounded-xl md:h-32 md:w-32 ${g.blocked ? "grayscale" : ""}`} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {here && here.item_count > 0 && (
        <button onClick={onCart} className="anim-sheet press fixed bottom-4 left-1/2 z-30 flex w-[min(92vw,520px)] -translate-x-1/2 items-center justify-between rounded-xl bg-emerald-600 px-5 py-3.5 font-semibold text-white shadow-2xl transition hover:bg-emerald-700">
          <span className="inline-flex items-center gap-2"><ShoppingBag className="h-5 w-5" />{here.item_count} item{here.item_count > 1 ? "s" : ""} · {inr(here.total)}</span><span>View cart</span>
        </button>
      )}
    </div>
  );
}
