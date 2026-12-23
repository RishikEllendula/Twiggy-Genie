"use client";
import { useState } from "react";
import { ProfileFields, type ProfileDraft } from "./ProfileFields";
import { api, type UserProfile } from "./types";

export function ProfileDialog({ user, onClose, onSaved, onLogout }: { user: UserProfile; onClose: () => void; onSaved: (u: UserProfile) => void; onLogout?: () => void }) {
  const [draft, setDraft] = useState<ProfileDraft>({ diet: user.diet, allergens: user.allergens, city: user.city, budget: user.budget, address: user.address, lat: user.lat, lng: user.lng });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save() {
    setBusy(true); setErr("");
    const r = await api("/api/auth/me", { method: "PATCH", body: JSON.stringify(draft) });
    setBusy(false);
    if (r.ok) { onSaved(r.data.user); onClose(); } else setErr(r.data?.error ?? "Could not save");
  }

  return (
    <div className="anim-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="Your preferences" onClick={onClose}>
      <div className="anim-sheet scroll-thin max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-1 text-lg font-bold tracking-tight">Your preferences</h2>
        <p className="mb-4 text-sm text-stone-500">Enforced on every cart and order, by the server.</p>
        <ProfileFields value={draft} onChange={setDraft} withAddress />
        {err && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <div className="mt-5 flex items-center justify-end gap-2">
          {onLogout && <button onClick={onLogout} className="press mr-auto text-sm font-medium text-stone-500 transition hover:text-red-600">Log out</button>}
          <button onClick={onClose} className="press rounded-lg px-4 py-2 text-sm font-medium text-stone-600 transition hover:bg-stone-100">Cancel</button>
          <button onClick={save} disabled={busy} className="press rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </div>
  );
}
