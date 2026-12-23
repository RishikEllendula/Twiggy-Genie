"use client";
import { useState } from "react";
import { BookOpen, CheckCircle2, ChevronDown, ClipboardCheck, History, MapPin, Minus, Plus, Search, ShoppingBag, Trash2, User, Wrench, XCircle, type LucideIcon } from "lucide-react";
import { inr } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ICON: Record<string, LucideIcon> = {
  search_restaurants: Search, get_menu: BookOpen, add_to_cart: Plus, remove_from_cart: Minus, clear_cart: Trash2, view_cart: ShoppingBag,
  preview_order: ClipboardCheck, place_order: CheckCircle2, track_order: MapPin, cancel_order: XCircle, get_profile: User, list_orders: History,
};

function summarize(name: string, input: any, out: any): string {
  if (!out) return "";
  if (out.ok === false) return out.error?.message ?? "refused";
  switch (name) {
    case "search_restaurants": {
      const n = (out.restaurants ?? []).reduce((s: number, r: any) => s + (r.dishes?.length ?? r.matching_dishes?.length ?? 0), 0);
      const ex = out.excluded_for_your_profile?.total ?? 0;
      return `${out.count} restaurant${out.count === 1 ? "" : "s"}, ${n} dishes${ex ? ` · ${ex} hidden by your diet/allergies` : ""}`;
    }
    case "get_menu": return `${out.restaurant?.name} · ${out.dishes_you_can_order?.length ?? out.dishes?.length ?? 0} dishes you can order${out.can_order_now === false ? " · CLOSED" : ""}`;
    case "add_to_cart": case "remove_from_cart": case "view_cart": case "clear_cart": return `Cart: ${out.item_count} item${out.item_count === 1 ? "" : "s"} · ${inr(out.total ?? 0)}`;
    case "preview_order": return `Preview ready · ${inr(out.total)} · ${out.eta_minutes} min · waiting for your yes`;
    case "place_order": return `Order placed · ${inr(out.total)} · ETA ${out.eta_minutes} min`;
    case "track_order": case "cancel_order": return `${out.status}${out.eta_remaining_minutes ? ` · ${out.eta_remaining_minutes} min left` : ""}`;
    case "get_profile": return `${out.diet} · ${out.allergens?.length ? out.allergens.join(", ") : "no allergies"} · ${out.city}`;
    case "list_orders": return `${out.orders?.length ?? 0} recent order(s)`;
    default: return "done";
  }
}

export function ToolTrace({ part }: { part: any }) {
  const [open, setOpen] = useState(false);
  const name = String(part.type).replace(/^tool-/, "").replace(/^dynamic-tool$/, part.toolName ?? "tool");
  const out = part.output;
  const running = part.state === "input-available" || part.state === "input-streaming";
  const errored = part.state === "output-error";
  const refused = out?.ok === false;
  const consent = refused && out.error?.code === "CONSENT_REQUIRED";
  const tone = running ? "border-amber-200 bg-amber-50" : consent ? "border-sky-200 bg-sky-50" : refused || errored ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50";
  const status = running ? "running…" : consent ? "waiting for your OK" : refused ? `blocked · ${out.error?.code}` : errored ? "error" : "ok";

  return (
    <div className={`anim-fade-up my-1 rounded-xl border text-sm transition hover:shadow-md ${tone}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2 text-left">
        {(() => { const I = ICON[name] ?? Wrench; return <I className="h-4 w-4 shrink-0 text-stone-600" aria-hidden />; })()}
        <span className="font-mono text-xs font-semibold">{name}</span>
        <span className="truncate text-xs text-stone-600">{running ? "" : summarize(name, part.input, out)}</span>
        <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${running ? "bg-amber-200 text-amber-900" : consent ? "bg-sky-200 text-sky-900" : refused || errored ? "bg-red-200 text-red-900" : "bg-emerald-200 text-emerald-900"}`}>
          {running && <span className="mr-1 inline-block h-2 w-2 animate-pulse rounded-full bg-amber-600" />}{status}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-stone-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="anim-fade-in space-y-2 border-t border-black/5 px-3 py-2">
          <div>
            <div className="text-[11px] font-semibold uppercase text-stone-500">Input</div>
            <pre className="max-h-40 overflow-auto rounded-lg bg-white/70 p-2 text-[11px]">{JSON.stringify(part.input ?? {}, null, 2)}</pre>
          </div>
          {(out !== undefined || part.errorText) && (
            <div>
              <div className="text-[11px] font-semibold uppercase text-stone-500">Result</div>
              <pre className="max-h-64 overflow-auto rounded-lg bg-white/70 p-2 text-[11px]">{part.errorText ?? JSON.stringify(out, null, 2)}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
