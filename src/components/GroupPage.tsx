"use client";
import { useCallback, useEffect, useState } from "react";
import { Users } from "lucide-react";
import { Logo } from "./Logo";
import { ProfileFields } from "./ProfileFields";
import { api, inr } from "./types";

interface GroupData {
  code: string; restaurant: { restaurant_id: string; name: string; cuisine: string; city: string; is_open: boolean };
  expired: boolean; imported: boolean; total: number; people: string[];
  items: { id: string; member: string; dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }[];
}
interface MenuDish { dish_id: string; name: string; price: number; veg_type: string; spice_level: number; allergens: string[]; available_to_you: boolean; blocked_reason?: string }

const dot = (t: string) => (t === "veg" ? "bg-emerald-600" : t === "egg" ? "bg-amber-500" : "bg-red-600");

/** Friend view of a group order: no account, your own diet/allergens, server re-checks every pick. */
export function GroupPage({ code }: { code: string }) {
  const [group, setGroup] = useState<GroupData | null>(null);
  const [missing, setMissing] = useState(false);
  const [menu, setMenu] = useState<MenuDish[]>([]);
  const [name, setName] = useState("");
  const [me, setMe] = useState({ diet: "veg", allergens: [] as string[], city: "", budget: 0 });
  const [msg, setMsg] = useState<string | null>(null);

  const loadGroup = useCallback(async () => {
    const r = await api<GroupData>(`/api/group/${code}`);
    if (r.ok) setGroup(r.data); else setMissing(true);
  }, [code]);
  useEffect(() => { void loadGroup(); const t = setInterval(loadGroup, 5000); return () => clearInterval(t); }, [loadGroup]);
  useEffect(() => { setName(localStorage.getItem("tg_group_name") ?? ""); }, []);

  useEffect(() => {
    void api<{ dishes: MenuDish[] }>(`/api/group/${code}/menu?diet=${me.diet}&allergens=${me.allergens.join(",")}`).then((r) => { if (r.ok) setMenu(r.data.dishes); });
  }, [code, me.diet, me.allergens]);

  async function pick(d: MenuDish) {
    setMsg(null);
    if (!name.trim()) { setMsg("Enter your name first."); return; }
    localStorage.setItem("tg_group_name", name.trim());
    const r = await api<GroupData>(`/api/group/${code}/items`, { method: "POST", body: JSON.stringify({ member_name: name.trim(), diet: me.diet, allergens: me.allergens, dish_id: d.dish_id, quantity: 1 }) });
    if (r.ok) setGroup(r.data); else setMsg((r.data as any)?.error ?? "Could not add that.");
  }
  async function drop(id: string) {
    const r = await api<GroupData>(`/api/group/${code}/items`, { method: "DELETE", body: JSON.stringify({ member_name: name.trim(), item_id: id }) });
    if (r.ok) setGroup(r.data);
  }

  if (missing) return <main className="mx-auto max-w-xl p-8 text-center"><div className="flex justify-center"><Logo /></div><h1 className="mt-6 text-xl font-bold">This group link is not valid</h1><a className="mt-4 inline-block text-brand underline" href="/">Open Twiggy Genie</a></main>;
  if (!group) return <main className="p-8 text-center text-stone-500">Loading…</main>;
  const locked = group.expired || group.imported;

  return (
    <main className="anim-fade-in mx-auto max-w-3xl space-y-4 p-4">
      <header className="rounded-xl border border-stone-200 bg-white p-4">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-stone-500"><Users className="h-3.5 w-3.5" />Group order</p>
        <h1 className="text-xl font-extrabold">{group.restaurant.name}</h1>
        <p className="text-sm text-stone-600">{group.restaurant.cuisine} · {group.restaurant.city}{group.restaurant.is_open ? "" : " · closed right now"}</p>
        {locked && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">{group.imported ? "The host has already taken these picks to their cart." : "This group order has expired."}</p>}
      </header>

      <section className="rounded-xl border border-stone-200 bg-white p-4">
        <label className="mb-3 block text-sm font-semibold">Your name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="e.g. Priya" />
        </label>
        <ProfileFields value={me} onChange={(v) => setMe({ diet: v.diet, allergens: v.allergens, city: v.city, budget: v.budget })} hideLocation />
        <p className="mt-2 text-xs text-stone-500">Only used to filter this menu for you. Dishes that break your diet or allergies are blocked.</p>
      </section>

      {msg && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{msg}</p>}

      <section className="rounded-xl border border-stone-200 bg-white p-4">
        <h2 className="mb-2 font-bold">Pick your dishes</h2>
        <ul className="divide-y divide-stone-100">
          {menu.map((d) => (
            <li key={d.dish_id} className={`flex items-center justify-between gap-3 rounded-lg px-1 py-2 text-sm transition ${d.available_to_you ? "hover:bg-orange-50" : "opacity-50"}`}>
              <span className="min-w-0"><span className={`mr-2 inline-block h-2.5 w-2.5 rounded-sm ${dot(d.veg_type)}`} />{d.name} <span className="text-stone-500">· {inr(d.price)}</span>
                {!d.available_to_you && <span className="block text-xs text-red-600">Not safe for you</span>}</span>
              <button disabled={!d.available_to_you || locked} onClick={() => pick(d)} className="press shrink-0 rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white transition hover:scale-105 hover:bg-brand-dark disabled:bg-stone-300">Add</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-4">
        <h2 className="mb-2 font-bold">Everyone's picks · {inr(group.total)}</h2>
        {group.items.length === 0 ? <p className="text-sm text-stone-500">Nothing yet.</p> : (
          <ul className="space-y-1 text-sm">
            {group.items.map((i) => (
              <li key={i.id} className="anim-fade-up flex justify-between gap-2"><span><b>{i.member}</b>: {i.quantity} × {i.name}</span>
                <span className="flex gap-2">{inr(i.line_total)}{!locked && i.member === name.trim() && <button onClick={() => drop(i.id)} className="text-red-600" aria-label="Remove">✕</button>}</span></li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-stone-500">The host adds these to their cart and confirms the order. Nothing is ordered from this page.</p>
      </section>
    </main>
  );
}
