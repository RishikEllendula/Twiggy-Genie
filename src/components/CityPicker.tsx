"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Check, MapPin, Search } from "lucide-react";
import { searchPlaces, type Place } from "../data/places";

/** Searchable city/area box. Areas map to the delivery city that serves them; cities we do not serve yet are listed but cannot be picked. */
export function CityPicker({ city, onPick }: { city: string; onPick: (servingCity: string, place: string) => void }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const results = searchPlaces(q);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  useEffect(() => setActive(0), [q]);

  function choose(p: Place) {
    if (!p.serves) return;
    setPicked(p.name); setQ(""); setOpen(false);
    onPick(p.serves, p.name);
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && open) { e.preventDefault(); const p = results[active]; if (p) choose(p); }
    else if (e.key === "Escape") setOpen(false);
  }

  return (
    <div ref={box} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
        <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
          role="combobox" aria-expanded={open} aria-controls={id} aria-autocomplete="list" aria-label="Search your city or area" autoComplete="off"
          placeholder={picked ? `${picked} (change)` : "Search your city or area, e.g. Whitefield, Gurugram, Thane"}
          className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-9 pr-3 text-sm transition-colors placeholder:text-stone-400 focus:border-brand" />
      </div>
      {open && (
        <ul id={id} role="listbox" className="scroll-thin anim-fade-in absolute z-30 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-stone-200 bg-white p-1 shadow-xl">
          {results.length === 0 && <li className="px-3 py-3 text-sm text-stone-500">No match. We deliver in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune.</li>}
          {results.map((p, i) => {
            const on = p.serves === city && (picked ? p.name === picked : p.name === city);
            return (
              <li key={p.name} role="option" aria-selected={on} aria-disabled={!p.serves}>
                <button type="button" disabled={!p.serves} onMouseEnter={() => setActive(i)} onClick={() => choose(p)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${!p.serves ? "cursor-not-allowed text-stone-400" : i === active ? "bg-orange-50 text-stone-900" : "text-stone-800 hover:bg-stone-50"}`}>
                  <MapPin className={`h-4 w-4 shrink-0 ${p.serves ? "text-brand" : "text-stone-300"}`} />
                  <span className="min-w-0 flex-1 truncate font-medium">{p.name}{p.state && <span className="ml-1.5 font-normal text-stone-400">{p.state}</span>}</span>
                  {p.serves
                    ? (p.name === p.serves ? null : <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">via {p.serves}</span>)
                    : <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-500">Coming soon</span>}
                  {on && <Check className="h-4 w-4 shrink-0 text-emerald-600" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
