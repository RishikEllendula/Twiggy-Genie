"use client";
import "leaflet/dist/leaflet.css";
import { createPortal } from "react-dom";
import { Crosshair, Home, MapPin, Search, X, AlertCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CITY_CENTERS, nearestCity, serviceAreaProblem, SERVICE_RADIUS_KM, type City } from "@/core/profile";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface PickedLocation { lat: number; lng: number; address: string; city: City }
interface Hit { display_name: string; lat: string; lon: string }

const NOMINATIM = "https://nominatim.openstreetmap.org";
const short = (full: string) => full.split(",").slice(0, 4).join(",").trim();

/**
 * Swiggy-style map picker: the pin stays in the middle, you drag the map under it (or search, or use GPS), then press Choose.
 * Opens on the user's real position when the browser allows it, otherwise on their saved location / city centre.
 * Maps: Leaflet + OpenStreetMap tiles; search and address lookup: OpenStreetMap Nominatim. No API keys.
 */
export function LocationPicker({ initial, onChoose, onClose }: {
  initial: { lat?: number; lng?: number; city: string; address?: string };
  onChoose: (p: PickedLocation) => void; onClose: () => void;
}) {
  const startCity = (initial.city in CITY_CENTERS ? initial.city : "Bengaluru") as City;
  const start = { lat: initial.lat ?? CITY_CENTERS[startCity].lat, lng: initial.lng ?? CITY_CENTERS[startCity].lng };
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const layers = useRef<{ street: any; sat: any } | null>(null);
  const [satellite, setSatellite] = useState(false);
  const [pos, setPos] = useState(start);
  const [address, setAddress] = useState(initial.address && !/^Central /.test(initial.address) ? initial.address : "");
  const [landmark, setLandmark] = useState("");
  const [looking, setLooking] = useState(false);
  const [moving, setMoving] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [searching, setSearching] = useState(false);
  const [gps, setGps] = useState<"idle" | "asking" | "denied">("idle");
  const seq = useRef(0);

  const near = nearestCity(pos.lat, pos.lng);
  const problem = serviceAreaProblem(near.city, pos.lat, pos.lng); // outside every city's area
  const ok = !problem;

  // build the map once
  useEffect(() => {
    let dead = false;
    void (async () => {
      const L = (await import("leaflet")).default;
      if (dead || !mapEl.current || map.current) return;
      const m = L.map(mapEl.current, { zoomControl: false, attributionControl: true }).setView([start.lat, start.lng], 16);
      const street = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" });
      const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Imagery © Esri, Maxar, Earthstar Geographics" });
      street.addTo(m);
      layers.current = { street, sat };
      L.control.zoom({ position: "bottomright" }).addTo(m);
      m.on("movestart", () => setMoving(true));
      m.on("moveend", () => { setMoving(false); const c = m.getCenter(); setPos({ lat: c.lat, lng: c.lng }); });
      map.current = m;
      setTimeout(() => m.invalidateSize(), 50);
      locate(true);
    })();
    return () => { dead = true; map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // address for wherever the pin rests (debounced: Nominatim allows ~1 request/second)
  useEffect(() => {
    const id = ++seq.current;
    setLooking(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`${NOMINATIM}/reverse?format=jsonv2&zoom=18&lat=${pos.lat}&lon=${pos.lng}`, { headers: { Accept: "application/json" } });
        const j = await r.json();
        if (id === seq.current) setAddress(j.display_name ? short(j.display_name) : `Pinned location (${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)})`);
      } catch { if (id === seq.current) setAddress(`Pinned location (${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)})`); }
      if (id === seq.current) setLooking(false);
    }, 700);
    return () => clearTimeout(t);
  }, [pos.lat, pos.lng]);

  // search box
  useEffect(() => {
    const t = q.trim();
    if (t.length < 3) { setHits([]); return; }
    const h = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await fetch(`${NOMINATIM}/search?format=jsonv2&limit=5&countrycodes=in&q=${encodeURIComponent(t)}`);
        setHits(await r.json());
      } catch { setHits([]); }
      setSearching(false);
    }, 500);
    return () => clearTimeout(h);
  }, [q]);

  useEffect(() => {
    const m = map.current, l = layers.current;
    if (!m || !l) return;
    if (satellite) { m.removeLayer(l.street); l.sat.addTo(m); } else { m.removeLayer(l.sat); l.street.addTo(m); }
  }, [satellite]);

  const flyTo = useCallback((lat: number, lng: number, zoom = 17) => { map.current?.flyTo([lat, lng], zoom, { duration: 1.1 }); }, []);

  function locate(silent = false) {
    if (!navigator.geolocation) { if (!silent) setGps("denied"); return; }
    setGps("asking");
    navigator.geolocation.getCurrentPosition(
      (p) => { setGps("idle"); flyTo(p.coords.latitude, p.coords.longitude); },
      () => { setGps(silent ? "idle" : "denied"); },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  }

  const choose = () => onChoose({ lat: +pos.lat.toFixed(6), lng: +pos.lng.toFixed(6), city: near.city, address: [landmark.trim(), address].filter(Boolean).join(", ").slice(0, 300) });

  // portal: an ancestor with a CSS transform (the animated form) would otherwise become the containing block of `fixed`
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Choose delivery location" onClick={onClose}>
      <div className="anim-sheet flex max-h-[96vh] w-full max-w-2xl flex-col overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3">
          <h2 className="text-lg font-bold tracking-tight">Choose delivery location</h2>
          <button onClick={onClose} className="press rounded-full p-2 transition hover:bg-stone-100" aria-label="Close map"><X className="h-5 w-5" /></button>
        </div>

        <div className="relative px-4 pt-3">
          <div className="relative">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search area, street or landmark" aria-label="Search for a place"
              className="w-full rounded-lg border border-stone-300 bg-white py-3 pl-10 pr-10 text-sm outline-none transition focus:border-stone-900" />
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            {searching && <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-stone-400">…</span>}
          </div>
          {hits.length > 0 && (
            <ul className="anim-fade-in absolute inset-x-4 top-full z-[500] mt-1 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xl" role="listbox">
              {hits.map((h, i) => (
                <li key={i}><button className="flex w-full items-start gap-2.5 px-4 py-3 text-left text-sm transition hover:bg-stone-50" onClick={() => { flyTo(+h.lat, +h.lon); setQ(""); setHits([]); }}><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />{short(h.display_name)}</button></li>
              ))}
            </ul>
          )}
        </div>

        <div className="relative mx-4 my-3 h-[360px] overflow-hidden rounded-xl ring-1 ring-stone-200 sm:h-[420px]">
          <div ref={mapEl} className="h-full w-full" aria-label="Map: drag to move the pin" />
          {/* fixed centre pin; it lifts while the map is moving */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-[400] -translate-x-1/2 -translate-y-full select-none" aria-hidden>
            <svg width="44" height="56" viewBox="0 0 44 56" className={`block drop-shadow-lg transition-transform duration-200 ${moving ? "-translate-y-3 scale-105" : ""}`}>
              <path d="M22 0C10 0 .5 9.4.5 21c0 15.2 17.2 31.4 20.1 34a2.4 2.4 0 0 0 2.8 0C26.3 52.4 43.5 36.2 43.5 21 43.5 9.4 34 0 22 0Z" fill="#e8501a" />
              <circle cx="22" cy="21" r="8" fill="#fff" />
            </svg>
            <span className={`mx-auto block h-1.5 rounded-full bg-black/30 blur-[2px] transition-all duration-200 ${moving ? "w-2 opacity-40" : "w-5 opacity-70"}`} />
          </div>
          <button onClick={() => locate()} className="press absolute left-3 top-3 z-[400] inline-flex items-center gap-2 rounded-lg bg-white px-3.5 py-2 text-sm font-semibold shadow-md ring-1 ring-black/5 transition hover:bg-stone-50">
            {gps === "asking" ? <span className="typing text-brand"><span /><span /><span /></span> : <Crosshair className="h-4 w-4 text-brand" />} Use my location
          </button>
          <div className="absolute right-3 top-3 z-[400] inline-flex overflow-hidden rounded-lg bg-white text-xs font-semibold shadow-md ring-1 ring-black/5" role="group" aria-label="Map type">
            <button onClick={() => setSatellite(false)} aria-pressed={!satellite} className={`px-3 py-2 transition ${!satellite ? "bg-stone-900 text-white" : "hover:bg-stone-50"}`}>Map</button>
            <button onClick={() => setSatellite(true)} aria-pressed={satellite} className={`px-3 py-2 transition ${satellite ? "bg-stone-900 text-white" : "hover:bg-stone-50"}`}>Satellite</button>
          </div>
          {gps === "denied" && <p role="alert" className="absolute inset-x-3 bottom-3 z-[400] flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow ring-1 ring-amber-200"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />Location access is off. Allow it from the lock icon in the address bar, or drag the map or search above.</p>}
        </div>

        <div className="space-y-3 border-t border-stone-100 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><Home className="h-[18px] w-[18px]" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Selected location {ok && <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold normal-case text-emerald-700">{near.city}</span>}</p>
              <p className={`min-h-[2.5rem] text-sm font-semibold leading-snug transition-opacity ${looking ? "opacity-50" : ""}`}>{address || "Finding address…"}</p>
            </div>
          </div>
          {!ok && (
            <p role="alert" className="anim-fade-in flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {problem}
              <button onClick={() => flyTo(CITY_CENTERS[startCity].lat, CITY_CENTERS[startCity].lng, 13)} className="press rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700">Go to {startCity}</button>
            </p>
          )}
          <input value={landmark} onChange={(e) => setLandmark(e.target.value)} maxLength={80} placeholder="Flat / house no. / landmark (optional)" aria-label="Flat, house number or landmark"
            className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-stone-900" />
          <button onClick={choose} disabled={!ok || looking} className="press w-full rounded-lg bg-brand py-3 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50">
            {looking ? "Finding address…" : ok ? "Confirm location" : "Move the pin inside a delivery city"}
          </button>
          <p className="text-center text-[11px] text-stone-400">We deliver within {SERVICE_RADIUS_KM} km of {Object.keys(CITY_CENTERS).join(", ")}. Map data © OpenStreetMap contributors, imagery © Esri.</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
