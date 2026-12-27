"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Share2, Users, RefreshCw } from "lucide-react";
import { api, inr, type Cart } from "./types";

interface GroupView {
  restaurant: { name: string }; expired: boolean; imported: boolean; total: number; people: string[];
  items: { id: string; member: string; name: string; quantity: number; line_total: number }[];
}

/** Host side of group ordering: create a shared link for the cart's restaurant, watch friends' picks arrive, then pull them into the cart. */
export function GroupHost({ restaurantId, onImported, disabled }: { restaurantId: string | null; onImported: (c: Cart) => void; disabled?: boolean }) {
  const key = restaurantId ? `tg_group_${restaurantId}` : "";
  const [code, setCode] = useState<string | null>(null);
  const [view, setView] = useState<GroupView | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // remember the open invite for this restaurant so closing the cart does not lose it
  useEffect(() => { if (key) { const c = sessionStorage.getItem(key); setCode(c); if (!c) setView(null); } }, [key]);

  const refresh = useCallback(async () => {
    if (!code) return;
    const r = await api<GroupView>(`/api/group/${code}`);
    if (r.ok) setView(r.data);
    else if (r.status === 404) { sessionStorage.removeItem(key); setCode(null); setView(null); }
  }, [code, key]);
  useEffect(() => {
    if (!code) return;
    void refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [code, refresh]);

  if (!restaurantId) return null;
  const link = code && typeof window !== "undefined" ? `${window.location.origin}/group/${code}` : "";
  const text = `Join my group order on Twiggy${view ? ` from ${view.restaurant.name}` : ""}. Pick what you want (dishes unsafe for your diet and allergies are blocked): ${link}`;

  async function start() {
    setBusy(true); setNote("");
    const r = await api<{ code: string }>("/api/group", { method: "POST", body: JSON.stringify({ restaurant_id: restaurantId }) });
    setBusy(false);
    if (r.ok) { sessionStorage.setItem(key, r.data.code); setCode(r.data.code); } else setNote((r.data as any)?.error ?? "Could not start a group order.");
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); } catch { /* clipboard blocked: the field below is selectable */ }
    setCopied(true); setTimeout(() => setCopied(false), 1800);
  }
  async function share() {
    if (navigator.share) { try { await navigator.share({ title: "Twiggy group order", text, url: link }); return; } catch { /* cancelled */ } }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }
  async function pull() {
    setBusy(true); setNote("");
    const r = await api<{ added: unknown[]; skipped: { reason: string }[] }>(`/api/group/${code}/import`, { method: "POST" });
    if (!r.ok) { setBusy(false); setNote((r.data as any)?.error ?? "Could not import."); return; }
    const c = await api<Cart>("/api/cart");
    setBusy(false);
    if (c.ok) onImported(c.data);
    void refresh();
    setNote(`Added ${r.data.added.length} pick(s) to your cart.${r.data.skipped.length ? ` Skipped ${r.data.skipped.length} that break your own diet/allergies or the one-restaurant rule.` : ""}`);
  }

  const n = view?.items.length ?? 0;
  return (
    <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs">
      {!code ? (
        <button disabled={busy || disabled} onClick={start} className="press hover-glow inline-flex w-full items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold text-stone-800 hover:border-brand hover:text-brand disabled:opacity-50"><Users className="h-4 w-4" />Order together: invite friends to pick</button>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between"><p className="inline-flex items-center gap-1.5 text-sm font-semibold"><Users className="h-4 w-4 text-brand" />Invite friends</p><span className="text-stone-500">link valid 24 h</span></div>
          <div className="flex gap-2">
            <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-2.5 py-2" aria-label="Group link" />
            <button onClick={copy} className="press inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 font-medium transition hover:border-stone-900" aria-live="polite">{copied ? <><Check className="h-3.5 w-3.5 text-emerald-600" />Copied</> : <><Copy className="h-3.5 w-3.5" />Copy</>}</button>
            <button onClick={share} className="press inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white transition hover:bg-emerald-700"><Share2 className="h-3.5 w-3.5" />Share</button>
          </div>

          <div className="rounded-lg border border-stone-200 bg-white p-2.5">
            <div className="mb-1.5 flex items-center justify-between font-semibold text-stone-700"><span>{view?.people.length ? `${view.people.length} friend${view.people.length > 1 ? "s" : ""} joined · ${n} pick${n === 1 ? "" : "s"} · ${inr(view?.total ?? 0)}` : "Waiting for friends to pick…"}</span><button onClick={refresh} aria-label="Refresh picks" className="text-stone-400 transition hover:text-stone-900"><RefreshCw className="h-3.5 w-3.5" /></button></div>
            {n > 0 && <ul className="max-h-32 space-y-1 overflow-y-auto">{view!.items.map((i) => <li key={i.id} className="anim-fade-up flex justify-between gap-2"><span><b>{i.member}</b>: {i.quantity} × {i.name}</span><span className="text-stone-600">{inr(i.line_total)}</span></li>)}</ul>}
          </div>

          {view?.imported
            ? <p className="rounded-lg bg-emerald-50 p-2 text-emerald-800">These picks are already in your cart. Review the cart, then ask Genie to preview and place the order.</p>
            : <button disabled={busy || disabled || n === 0} onClick={pull} className="press btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-3 py-2.5 text-sm font-semibold text-white hover:bg-brand disabled:opacity-50"><Check className="h-4 w-4" />{n === 0 ? "Add friends' picks to my cart" : `Add ${n} pick${n === 1 ? "" : "s"} to my cart`}</button>}
        </div>
      )}
      {note && <p className="mt-2 text-stone-600" role="status">{note}</p>}
    </div>
  );
}
