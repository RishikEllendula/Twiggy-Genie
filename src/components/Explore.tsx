"use client";
import { useEffect, useMemo, useState } from "react";
import { Clock, Search, SlidersHorizontal, Star, Truck, Leaf, Zap, DoorOpen, ChevronDown, ArrowRight, SearchX } from "lucide-react";
import { cuisinePhoto, dishPhoto, restaurantCover, splitSize } from "./art";
import { FoodImage } from "./FoodImage";
import { Offers } from "./Offers";
import { api, inr, type AddToCart, type Browse, type BrowseRestaurant, type UserProfile } from "./types";

type Sort = "rating" | "eta" | "price";
const greet = () => { const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date())) % 24; return h < 5 ? "Hungry at this hour" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : h < 22 ? "Good evening" : "Hungry at this hour"; };
const chipCls = (on: boolean) => `press inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${on ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-700 hover:border-stone-900"}`;

export function Rating({ r, className = "" }: { r: number; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-bold text-white ${r >= 4.3 ? "bg-emerald-600" : r >= 3.8 ? "bg-lime-600" : "bg-amber-500"} ${className}`}><Star className="h-3 w-3 fill-current" />{r.toFixed(1)}</span>;
}

export function Explore({ user, onOpen, onAskGenie, add, onChangeLocation }: { user: UserProfile; onOpen: (id: string) => void; onAskGenie: (t: string) => void; add: AddToCart; onChangeLocation: () => void }) {
  const [data, setData] = useState<Browse | null>(null);
  const [error, setError] = useState(false);
  const [cuisine, setCuisine] = useState("");
  const [q, setQ] = useState("");
  const [dishHits, setDishHits] = useState<Set<string> | null>(null);
  const [vegOnly, setVegOnly] = useState(false);
  const [top, setTop] = useState(false);
  const [fast, setFast] = useState(false);
  const [openNow, setOpenNow] = useState(false);
  const [sort, setSort] = useState<Sort>("rating");

  useEffect(() => { void api<Browse>("/api/browse").then((r) => { if (r.ok) setData(r.data); else setError(true); }); }, [user.city, user.diet, user.allergens.join(","), user.lat, user.lng]);

  // dish search (e.g. "biryani") asks the server so results respect diet + allergens
  useEffect(() => {
    const t = q.trim();
    if (t.length < 3) { setDishHits(null); return; }
    const h = setTimeout(async () => {
      const r = await api<{ restaurants: { restaurant_id: string }[] }>(`/api/restaurants?q=${encodeURIComponent(t)}&include_closed=true&limit=30`);
      setDishHits(r.ok ? new Set(r.data.restaurants.map((x) => x.restaurant_id)) : null);
    }, 300);
    return () => clearTimeout(h);
  }, [q]);

  const list = useMemo(() => {
    if (!data) return [];
    const t = q.trim().toLowerCase();
    let rs = data.restaurants.filter((r) => {
      if (cuisine && r.cuisine !== cuisine) return false;
      if (vegOnly && !r.has_veg) return false;
      if (top && r.rating < 4) return false;
      if (fast && (r.eta_minutes ?? 999) > 30) return false;
      if (openNow && !r.is_open) return false;
      if (t) return r.name.toLowerCase().includes(t) || r.cuisine.toLowerCase().includes(t) || (dishHits?.has(r.restaurant_id) ?? false);
      return true;
    });
    rs = [...rs].sort((a, b) => Number(b.is_open) - Number(a.is_open) || (sort === "rating" ? b.rating - a.rating : sort === "eta" ? (a.eta_minutes ?? 999) - (b.eta_minutes ?? 999) : (a.starting_price ?? 9e9) - (b.starting_price ?? 9e9)));
    return rs;
  }, [data, cuisine, q, dishHits, vegOnly, top, fast, openNow, sort]);

  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-700">We could not load restaurants. Please refresh the page.</p>;
  if (!data) return <ExploreSkeleton />;
  const anyFilter = !!(cuisine || vegOnly || top || fast || openNow || q);

  return (
    <div className="space-y-8">
      <div className="anim-fade-up flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{greet()}, {user.name.split(" ")[0]}</h1>
          <p className="mt-1 text-sm text-stone-600">Everything below is safe for your {user.diet === "nonveg" ? "non-veg" : user.diet} diet{user.allergens.length ? ` and ${user.allergens.length} allerg${user.allergens.length > 1 ? "ies" : "y"}` : ""}.</p>
        </div>
        <label className="relative w-full md:w-96">
          <span className="sr-only">Search restaurants, cuisines or dishes</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search restaurants, cuisines or dishes" className="w-full rounded-xl border border-stone-300 bg-white py-3 pl-10 pr-4 text-sm outline-none transition focus:border-stone-900" />
        </label>
      </div>

      <div className="anim-fade-up" style={{ animationDelay: ".05s" }}>
        <Offers onAskGenie={onAskGenie} onBrowse={() => document.getElementById("restaurants")?.scrollIntoView({ behavior: "smooth" })} />
      </div>

      {data.specials.length > 0 && (
        <section aria-label="Top rated near you" className="anim-fade-up" style={{ animationDelay: ".1s" }}>
          <div className="mb-3 flex items-baseline justify-between"><h2 className="text-xl font-bold tracking-tight">Top rated near you</h2><span className="text-sm text-stone-500">Dishes you can order</span></div>
          <div className="no-scrollbar -mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-3">
            {data.specials.map((d, i) => (
              <article key={d.dish_id} className="lift group w-60 shrink-0 snap-start overflow-hidden rounded-2xl border border-stone-200 bg-white" style={{ animationDelay: `${0.04 * i}s` }}>
                <button onClick={() => onOpen(d.restaurant_id)} className="block w-full text-left" aria-label={`${splitSize(d.name).base} at ${d.restaurant_name}`}>
                  <FoodImage src={dishPhoto(d.name)} alt={splitSize(d.name).base} className="h-36" zoomOnHover />
                  <div className="p-3.5 pb-2">
                    <p className="truncate font-semibold">{splitSize(d.name).base}</p>
                    <p className="mt-0.5 truncate text-xs text-stone-500">{d.restaurant_name} · {d.eta_minutes} min</p>
                  </div>
                </button>
                <div className="flex items-center justify-between px-3.5 pb-3.5">
                  <span className="flex items-center gap-2"><span className="font-semibold">{inr(d.price)}</span><Rating r={d.rating} /></span>
                  <button onClick={() => void add(d.dish_id, 1)} className="press rounded-lg border border-emerald-600 px-4 py-1 text-sm font-bold text-emerald-700 transition hover:bg-emerald-600 hover:text-white">ADD</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section aria-label="Cuisines" className="anim-fade-up" style={{ animationDelay: ".15s" }}>
        <h2 className="mb-3 text-xl font-bold tracking-tight">What are you craving?</h2>
        <div className="no-scrollbar -mx-1 flex gap-4 overflow-x-auto px-1 pb-2">
          {data.cuisines.map((c) => (
            <button key={c} onClick={() => setCuisine(cuisine === c ? "" : c)} aria-pressed={cuisine === c} className="press group flex w-24 shrink-0 flex-col items-center gap-2 text-sm font-medium">
              <span className={`block overflow-hidden rounded-full ring-2 ring-offset-2 transition duration-300 group-hover:scale-105 ${cuisine === c ? "ring-brand" : "ring-transparent group-hover:ring-stone-300"}`}>
                <FoodImage src={cuisinePhoto(c)} alt="" className="h-20 w-20 rounded-full" />
              </span>
              <span className={cuisine === c ? "text-brand" : "text-stone-700"}>{c}</span>
            </button>
          ))}
        </div>
      </section>

      <section id="restaurants" aria-label="Restaurants" className="scroll-mt-24">
        <h2 className="mb-3 text-xl font-bold tracking-tight">{list.length} restaurant{list.length === 1 ? "" : "s"} in {data.city}</h2>
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <span className="mr-1 inline-flex items-center gap-1.5 text-sm font-medium text-stone-500"><SlidersHorizontal className="h-4 w-4" />Filters</span>
          <button className={chipCls(vegOnly)} onClick={() => setVegOnly(!vegOnly)} aria-pressed={vegOnly}><Leaf className="h-3.5 w-3.5" />Has veg</button>
          <button className={chipCls(top)} onClick={() => setTop(!top)} aria-pressed={top}><Star className="h-3.5 w-3.5" />Rating 4.0+</button>
          <button className={chipCls(fast)} onClick={() => setFast(!fast)} aria-pressed={fast}><Zap className="h-3.5 w-3.5" />Under 30 min</button>
          <button className={chipCls(openNow)} onClick={() => setOpenNow(!openNow)} aria-pressed={openNow}><DoorOpen className="h-3.5 w-3.5" />Open now</button>
          {anyFilter && <button onClick={() => { setCuisine(""); setVegOnly(false); setTop(false); setFast(false); setOpenNow(false); setQ(""); }} className="press text-sm font-semibold text-brand hover:underline">Clear all</button>}
          <span className="relative ml-auto">
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="appearance-none rounded-full border border-stone-300 bg-white py-1.5 pl-3.5 pr-9 text-sm font-medium transition hover:border-stone-900" aria-label="Sort by">
              <option value="rating">Top rated</option><option value="eta">Fastest delivery</option><option value="price">Price: low to high</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
          </span>
        </div>

        {list.length === 0 ? (
          <div className="anim-fade-in rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
            <SearchX className="mx-auto h-10 w-10 text-stone-300" strokeWidth={1.5} />
            <p className="mt-3 font-semibold">No restaurants match</p><p className="mt-1 text-sm text-stone-500">Try removing a filter, or let Genie find something for you.</p>
            <button onClick={() => onAskGenie(q ? `Find me ${q}` : "What's good right now?")} className="press mt-4 inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark">Ask Genie <ArrowRight className="h-4 w-4" /></button>
          </div>
        ) : (
          <div className="grid gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((r, i) => <RestaurantCard key={r.restaurant_id} r={r} i={i} onOpen={() => onOpen(r.restaurant_id)} />)}
          </div>
        )}
      </section>
    </div>
  );
}

function RestaurantCard({ r, i, onOpen }: { r: BrowseRestaurant; i: number; onOpen: () => void }) {
  const cover = restaurantCover(r.restaurant_id, r.cuisine);
  return (
    <button onClick={onOpen} className="anim-fade-up group text-left" style={{ animationDelay: `${Math.min(i, 12) * 0.035}s` }} aria-label={`Open ${r.name}`}>
      <div className="relative overflow-hidden rounded-2xl">
        <FoodImage src={cover.src} alt="" position={cover.position} scale={cover.scale} className={`h-48 ${r.is_open ? "" : "grayscale"}`} zoomOnHover />
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 to-transparent" />
        <span className="absolute bottom-2.5 left-3 text-sm font-semibold text-white">{r.safe_dish_count} dishes for you{r.starting_price !== null ? ` · from ${inr(r.starting_price)}` : ""}</span>
        {!r.is_open && <span className="absolute left-3 top-3 rounded-md bg-stone-900/85 px-2.5 py-1 text-xs font-bold text-white">Closed now</span>}
      </div>
      <div className="mt-3 px-0.5">
        <div className="flex items-start justify-between gap-2"><h3 className="truncate text-lg font-semibold tracking-tight transition-colors group-hover:text-brand">{r.name}</h3><Rating r={r.rating} className="mt-0.5 shrink-0" /></div>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-stone-600"><Clock className="h-3.5 w-3.5" />{r.eta_minutes ?? "–"} min <span aria-hidden>·</span> {r.cuisine}{r.distance_km !== null ? <> <span aria-hidden>·</span> {r.distance_km} km</> : null}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-emerald-700"><Truck className="h-3.5 w-3.5" />Free delivery</p>
      </div>
    </button>
  );
}

function ExploreSkeleton() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading restaurants">
      <div className="skeleton h-12 w-2/3 rounded-xl" /><div className="skeleton h-60 rounded-2xl" />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i}><div className="skeleton h-48 rounded-2xl" /><div className="skeleton mt-3 h-5 w-2/3 rounded" /></div>)}</div>
    </div>
  );
}
