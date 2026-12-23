"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ChevronRight, MapPin, Map as MapIcon } from "lucide-react";
import type { PickedLocation } from "./LocationPicker";

const LocationPicker = dynamic(() => import("./LocationPicker").then((m) => m.LocationPicker), { ssr: false });

/** Address row used in the sign-up / guest / profile forms: type an address, or open the map and drop a pin. */
export function LocationField({ city, address, lat, lng, onChange }: {
  city: string; address: string; lat?: number; lng?: number;
  onChange: (p: { address: string; lat?: number; lng?: number; city?: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const pinned = lat !== undefined && lng !== undefined;
  return (
    <div>
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500">Delivery location</span>
      <button type="button" onClick={() => setOpen(true)}
        className="press group flex w-full items-center gap-3 rounded-lg border border-stone-300 bg-white px-3.5 py-3 text-left transition hover:border-stone-900">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition ${pinned ? "bg-emerald-50 text-emerald-700" : "bg-brand-soft text-brand"}`}>{pinned ? <MapPin className="h-[18px] w-[18px]" /> : <MapIcon className="h-[18px] w-[18px]" />}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{address && !/^Central /.test(address) ? address : "Set your location on the map"}</span>
          <span className="block text-xs text-stone-500">{pinned ? `Pinned in ${city}` : "Opens at your current position"}</span>
        </span>
        <span className="inline-flex items-center text-sm font-semibold text-brand">{pinned ? "Change" : "Select"}<ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" /></span>
      </button>
      {open && <LocationPicker initial={{ lat, lng, city, address }} onClose={() => setOpen(false)}
        onChoose={(p: PickedLocation) => { onChange({ address: p.address, lat: p.lat, lng: p.lng, city: p.city }); setOpen(false); }} />}
    </div>
  );
}
