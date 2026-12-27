"use client";
import { useState } from "react";
import { CityPicker } from "./CityPicker";
import { LocationField } from "./LocationField";
import { ALLERGENS, CITIES, DIETS, allergenLabel } from "./types";

export interface ProfileDraft { diet: string; allergens: string[]; city: string; budget: number; address?: string; name?: string; lat?: number; lng?: number }

const label = "block text-xs font-semibold uppercase tracking-wide text-stone-500 mb-1.5";
const chip = (on: boolean) =>
  `press chip rounded-lg border px-3 py-1.5 text-sm font-medium ${on ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-700"}`;
const BUDGETS = [200, 500, 1000, 2000];

export function ProfileFields({ value, onChange, withAddress = false, hideLocation = false }: { value: ProfileDraft; onChange: (v: ProfileDraft) => void; withAddress?: boolean; hideLocation?: boolean }) {
  const set = (patch: Partial<ProfileDraft>) => onChange({ ...value, ...patch });
  const [custom, setCustom] = useState("");
  const extra = value.allergens.filter((a) => !ALLERGENS.includes(a));
  const addCustom = () => {
    const parts = custom.split(/[,;\n]/).map((x) => x.trim().toLowerCase().replace(/\s+/g, "_")).filter(Boolean);
    if (parts.length) set({ allergens: [...new Set([...value.allergens, ...parts])].slice(0, 20) });
    setCustom("");
  };
  const toggle = (a: string) => set({ allergens: value.allergens.includes(a) ? value.allergens.filter((x) => x !== a) : [...value.allergens, a] });
  return (
    <div className="space-y-4">
      <div>
        <span className={label}>Diet</span>
        <div className="flex flex-wrap gap-2">
          {DIETS.map((d) => (
            <button type="button" key={d.value} className={chip(value.diet === d.value)} onClick={() => set({ diet: d.value })} aria-pressed={value.diet === d.value}>{d.label}</button>
          ))}
        </div>
      </div>
      <div>
        <span className={label}>Allergies (never ordered for you)</span>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((a) => (
            <button type="button" key={a} className={chip(value.allergens.includes(a))} onClick={() => toggle(a)} aria-pressed={value.allergens.includes(a)}>{allergenLabel(a)}</button>
          ))}
          {extra.map((a) => (
            <button type="button" key={a} className={chip(true) + " group"} onClick={() => toggle(a)} aria-label={`Remove ${allergenLabel(a)}`}>{allergenLabel(a)} <span className="ml-1 opacity-70 group-hover:opacity-100">✕</span></button>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input value={custom} maxLength={40} onChange={(e) => setCustom(e.target.value)} placeholder="Other allergy, e.g. sesame, mustard, mushroom"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }}
            className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand" aria-label="Add another allergy" />
          <button type="button" onClick={addCustom} disabled={!custom.trim()} className="press rounded-xl border border-stone-300 px-3 text-sm font-medium hover:border-brand disabled:opacity-40">Add</button>
        </div>
        <p className="mt-1 text-[11px] text-stone-500">Type any allergy and press Enter. Dishes tagged with it are blocked; we only know the allergens the restaurant listed, so for rare ones please also check with the restaurant.</p>
      </div>
      {!hideLocation && (
        <div>
          <span className={label}>City</span>
          <CityPicker city={value.city} onPick={(c) => value.city !== c && set({ city: c, lat: undefined, lng: undefined, address: "" })} />
          <p className="mb-2 mt-1.5 text-[11px] text-stone-500">Areas around our six cities are served from that city&apos;s kitchens. Other cities are coming soon.</p>
          <div className="flex flex-wrap gap-2">
            {CITIES.map((c) => (
              <button type="button" key={c} className={chip(value.city === c)} aria-pressed={value.city === c}
                onClick={() => value.city !== c && set({ city: c, lat: undefined, lng: undefined, address: "" })}>{c}</button>
            ))}
          </div>
        </div>
      )}
      {!hideLocation && (
        <div>
          <span className={label}>Default budget: <b className="text-brand">₹{value.budget}</b></span>
          <input type="range" min={100} max={5000} step={50} value={Math.min(5000, Math.max(100, value.budget))} onChange={(e) => set({ budget: Number(e.target.value) })}
            className="w-full accent-[var(--color-brand)]" aria-label="Budget slider" />
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {BUDGETS.map((b) => <button type="button" key={b} className={chip(value.budget === b)} onClick={() => set({ budget: b })}>₹{b}</button>)}
            <input type="number" min={50} step={50} aria-label="Budget in rupees" className="w-24 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-sm" value={value.budget}
              onChange={(e) => set({ budget: Math.max(1, Number(e.target.value) || 500) })} />
          </div>
        </div>
      )}
      {withAddress && (
        <LocationField city={value.city} address={value.address ?? ""} lat={value.lat} lng={value.lng}
          onChange={(p) => set({ address: p.address, lat: p.lat, lng: p.lng, ...(p.city ? { city: p.city } : {}) })} />
      )}
    </div>
  );
}
