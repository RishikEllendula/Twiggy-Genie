"use client";
import { useState } from "react";
import { Check, Copy, Users } from "lucide-react";
import { api, type Cart } from "./types";

/** Host side of group ordering: create a shared link for the cart's restaurant, then pull friends' picks into the cart. */
export function GroupHost({ restaurantId, onImported, disabled }: { restaurantId: string | null; onImported: (c: Cart) => void; disabled?: boolean }) {
  const [code, setCode] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (!restaurantId) return null;
  const link = code && typeof window !== "undefined" ? `${window.location.origin}/group/${code}` : "";

  async function start() {
    setBusy(true); setNote("");
    const r = await api<{ code: string }>("/api/group", { method: "POST", body: JSON.stringify({ restaurant_id: restaurantId }) });
    setBusy(false);
    if (r.ok) setCode(r.data.code); else setNote((r.data as any)?.error ?? "Could not start a group order.");
  }
  async function pull() {
    setBusy(true); setNote("");
    const r = await api<{ added: unknown[]; skipped: { reason: string }[] }>(`/api/group/${code}/import`, { method: "POST" });
    if (!r.ok) { setBusy(false); setNote((r.data as any)?.error ?? "Could not import."); return; }
    const c = await api<Cart>("/api/cart");
    setBusy(false);
    if (c.ok) onImported(c.data);
    setNote(`Added ${r.data.added.length} pick(s).${r.data.skipped.length ? ` Skipped ${r.data.skipped.length} that break your own diet/allergies or the one-restaurant rule.` : ""}`);
  }

  return (
    <div className="mt-3 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs">
      {!code ? (
        <button disabled={busy || disabled} onClick={start} className="press inline-flex w-full items-center justify-center gap-2 text-sm font-semibold text-stone-800 transition hover:text-brand disabled:opacity-50"><Users className="h-4 w-4" />Order together: invite friends to pick</button>
      ) : (
        <div className="space-y-2">
          <p className="font-semibold">Share this link (valid 24h):</p>
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-lg border border-stone-200 px-2 py-1" aria-label="Group link" />
          <div className="flex gap-2">
            <button onClick={() => navigator.clipboard?.writeText(link)} className="press inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium transition hover:border-stone-900"><Copy className="h-3.5 w-3.5" />Copy link</button>
            <button disabled={busy || disabled} onClick={pull} className="press inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 font-semibold text-white transition hover:bg-brand disabled:opacity-50"><Check className="h-3.5 w-3.5" />Add friends' picks to my cart</button>
          </div>
        </div>
      )}
      {note && <p className="mt-2 text-stone-600">{note}</p>}
    </div>
  );
}
