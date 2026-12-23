"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ShieldCheck, Truck, Users, Sparkles } from "lucide-react";
import { FoodImage } from "./FoodImage";

interface Slide { id: string; photo: string; position: string; icon: typeof Truck; kicker: string; title: string; text: string; cta: string; action: () => void }

/** Time left until midnight IST at the start of 1 Jan, as parts. */
export function newYearCountdown(now = new Date()) {
  const istNow = new Date(now.getTime() + 5.5 * 3600_000);
  const year = istNow.getUTCFullYear();
  const target = Date.UTC(istNow.getUTCMonth() === 0 && istNow.getUTCDate() === 1 ? year : year + 1, 0, 1) - 5.5 * 3600_000;
  const ms = Math.max(0, target - now.getTime());
  return { days: Math.floor(ms / 86400_000), hours: Math.floor(ms / 3600_000) % 24, mins: Math.floor(ms / 60_000) % 60, secs: Math.floor(ms / 1000) % 60, year: new Date(target).getUTCFullYear() + (new Date(target).getUTCMonth() === 11 ? 1 : 0) };
}

/**
 * Promotions, honestly. Every card states something that is TRUE in this product (free delivery really is free, group orders really
 * exist). There are no price discounts: order totals are always exactly the sum of the dishes, which is part of the Twiggy API contract.
 */
export function Offers({ onAskGenie, onBrowse }: { onAskGenie: (text: string) => void; onBrowse: () => void }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cd, setCd] = useState(() => newYearCountdown());
  useEffect(() => { const t = setInterval(() => setCd(newYearCountdown()), 1000); return () => clearInterval(t); }, []);

  const slides: Slide[] = [
    { id: "nye", photo: "/img/cuisines/c-desserts.jpg", position: "50% 55%", icon: Sparkles, kicker: `New Year's Eve ${cd.year - 1}`, title: `Plan your ${cd.year} welcome party`,
      text: "Tell Genie your group size and budget. It builds an order that is safe for everyone's diet and allergies.", cta: "Plan with Genie",
      action: () => onAskGenie("Suggest something good for a New Year's Eve party at home, under ₹1500") },
    { id: "free", photo: "/img/cuisines/c-street-food.jpg", position: "50% 50%", icon: Truck, kicker: "New Year week", title: "Free delivery on every order",
      text: "No delivery fee and no hidden charges. Your total is exactly the sum of your dishes.", cta: "Browse restaurants", action: onBrowse },
    { id: "group", photo: "/img/cuisines/c-north-indian.jpg", position: "50% 50%", icon: Users, kicker: "Order together", title: "Group orders, one link",
      text: "Open any restaurant and start a group order. Friends choose their own dishes, filtered for their diet and allergies.", cta: "Pick a restaurant", action: onBrowse },
    { id: "safe", photo: "/img/cuisines/c-healthy.jpg", position: "50% 50%", icon: ShieldCheck, kicker: "Safe by design", title: "Every dish checked for you",
      text: "Diet and allergies are enforced by the server on every cart and order, and dishes we hide are always explained.", cta: "Ask Genie", action: () => onAskGenie("What can you order for me tonight?") },
  ];
  const n = slides.length;
  useEffect(() => { if (paused) return; const t = setInterval(() => setI((x) => (x + 1) % n), 6000); return () => clearInterval(t); }, [paused, n]);
  const pad = (v: number) => String(v).padStart(2, "0");

  return (
    <section aria-label="Offers" aria-roledescription="carousel" className="group relative overflow-hidden rounded-2xl bg-stone-900 text-white shadow-sm ring-1 ring-black/5"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className="flex transition-transform duration-700 ease-[cubic-bezier(.2,.8,.2,1)]" style={{ transform: `translateX(-${i * 100}%)` }}>
        {slides.map((s, idx) => {
          const Icon = s.icon;
          return (
            <article key={s.id} className="relative flex min-h-[220px] w-full shrink-0 items-center md:min-h-[260px]" aria-hidden={idx !== i} aria-label={`${idx + 1} of ${n}`}>
              <FoodImage src={s.photo} alt="" position={s.position} className="absolute inset-0 !bg-stone-800" />
              <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/55 to-black/10" />
              <div className="relative z-10 max-w-xl px-6 py-7 md:px-12">
                <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider backdrop-blur"><Icon className="h-3.5 w-3.5" />{s.kicker}</p>
                <h2 className="mt-3 text-2xl font-bold leading-tight tracking-tight md:text-4xl">{s.title}</h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-white/85 md:text-base">{s.text}</p>
                {s.id === "nye" && (
                  <div className="mt-4 flex gap-2" aria-label="Countdown to New Year">
                    {([["Days", cd.days], ["Hours", cd.hours], ["Mins", cd.mins], ["Secs", cd.secs]] as const).map(([l, v]) => (
                      <div key={l} className="min-w-14 rounded-lg bg-white/15 px-2.5 py-1.5 text-center backdrop-blur"><div className="text-lg font-bold tabular-nums">{pad(v)}</div><div className="text-[10px] uppercase tracking-wider text-white/70">{l}</div></div>
                    ))}
                  </div>
                )}
                <button onClick={s.action} tabIndex={idx === i ? 0 : -1} className="press mt-5 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-stone-900 transition hover:bg-brand hover:text-white">{s.cta}</button>
              </div>
            </article>
          );
        })}
      </div>
      <button onClick={() => setI((i + n - 1) % n)} aria-label="Previous offer" className="press absolute left-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/90 p-2 text-stone-900 opacity-0 shadow transition hover:bg-white group-hover:opacity-100 md:block"><ChevronLeft className="h-5 w-5" /></button>
      <button onClick={() => setI((i + 1) % n)} aria-label="Next offer" className="press absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/90 p-2 text-stone-900 opacity-0 shadow transition hover:bg-white group-hover:opacity-100 md:block"><ChevronRight className="h-5 w-5" /></button>
      <div className="absolute bottom-3 left-6 z-20 flex gap-1.5 md:left-12">
        {slides.map((s, k) => <button key={s.id} onClick={() => setI(k)} aria-label={`Show offer ${k + 1}`} className={`h-1.5 rounded-full transition-all ${k === i ? "w-6 bg-white" : "w-1.5 bg-white/50 hover:bg-white/80"}`} />)}
      </div>
    </section>
  );
}
