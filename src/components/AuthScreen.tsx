"use client";
import { useState } from "react";
import { Eye, EyeOff, ShieldCheck, Sparkles, CheckCircle2, Wrench } from "lucide-react";
import { FoodImage } from "./FoodImage";
import { Logo } from "./Logo";
import { ProfileFields, type ProfileDraft } from "./ProfileFields";
import { api, type UserProfile } from "./types";

type Tab = "guest" | "login" | "signup";
const input = "w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-stone-900";
const POINTS = [
  { Icon: ShieldCheck, title: "Safe by design", text: "Diet and allergies are enforced by the server on every order, not just by the AI." },
  { Icon: CheckCircle2, title: "Nothing without your yes", text: "Genie shows a full summary and orders only after you confirm." },
  { Icon: Wrench, title: "Fully transparent", text: "Every step Genie takes is visible, so nothing happens in the dark." },
];

export function AuthScreen({ onAuthed }: { onAuthed: (u: UserProfile) => void }) {
  const [tab, setTab] = useState<Tab>("guest");
  const [profile, setProfile] = useState<ProfileDraft>({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500, address: "" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const body = tab === "login" ? { email, password } : tab === "signup" ? { ...profile, email, password, name: name || undefined } : { ...profile, name: name || undefined };
    const r = await api(`/api/auth/${tab === "guest" ? "guest" : tab}`, { method: "POST", body: JSON.stringify(body) });
    setBusy(false);
    if (r.ok) onAuthed(r.data.user); else setErr(r.data?.error ?? "Something went wrong. Please try again.");
  }

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden text-white lg:block">
        <FoodImage src="/img/cuisines/c-north-indian.jpg" alt="" className="absolute inset-0 !bg-stone-800" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/30" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <Logo size="lg" light />
          <div className="anim-fade-up max-w-lg">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider backdrop-blur"><Sparkles className="h-3.5 w-3.5" />Meet Genie, your ordering assistant</p>
            <h1 className="mt-5 text-5xl font-bold leading-[1.1] tracking-tight">Say what you feel like.<br />We&apos;ll handle the rest.</h1>
            <p className="mt-4 text-lg text-white/80">&ldquo;Something spicy under ₹300, no peanuts.&rdquo; Genie finds dishes that are safe for you and orders after you confirm.</p>
            <ul className="mt-8 space-y-4">
              {POINTS.map(({ Icon, title, text }, i) => (
                <li key={title} className="feature-row anim-fade-up flex gap-3" style={{ animationDelay: `${0.15 + i * 0.1}s` }}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/15 backdrop-blur"><Icon className="h-[18px] w-[18px]" /></span>
                  <span><span className="block font-semibold">{title}</span><span className="block text-sm text-white/75">{text}</span></span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center px-5 py-10">
        <form onSubmit={submit} className="anim-fade-up w-full max-w-md">
          <div className="mb-8 lg:hidden"><Logo size="lg" /></div>
          <h2 className="text-2xl font-bold tracking-tight">{tab === "login" ? "Welcome back" : tab === "signup" ? "Create your account" : "Start ordering"}</h2>
          <p className="mt-1 text-sm text-stone-600">{tab === "login" ? "Log in to see your orders and preferences." : "Tell us how you eat so every dish we show is safe for you."}</p>

          <div className="mt-6 grid grid-cols-3 rounded-lg bg-stone-100 p-1 text-sm font-medium" role="tablist">
            {([["guest", "Quick start"], ["login", "Log in"], ["signup", "Sign up"]] as [Tab, string][]).map(([t, l]) => (
              <button type="button" role="tab" aria-selected={tab === t} key={t} onClick={() => { setTab(t); setErr(""); }} className={`press rounded-md py-2 transition ${tab === t ? "bg-white text-stone-900 shadow-sm" : "text-stone-600 hover:bg-white/70 hover:text-stone-900"}`}>{l}</button>
            ))}
          </div>

          <div className="mt-6 space-y-5">
            {tab !== "login" && (
              <label className="block"><span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500">Your name (optional)</span>
                <input className={input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Full name" autoComplete="name" /></label>
            )}
            {tab !== "guest" && (
              <>
                <label className="block"><span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500">Email</span>
                  <input className={input} type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
                <label className="block"><span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500">Password</span>
                  <span className="relative block"><input className={input + " pr-11"} type={showPw ? "text" : "password"} required minLength={tab === "signup" ? 8 : 1} placeholder={tab === "signup" ? "At least 8 characters" : "Your password"} value={password}
                    onChange={(e) => setPassword(e.target.value)} autoComplete={tab === "signup" ? "new-password" : "current-password"} />
                    <button type="button" onClick={() => setShowPw(!showPw)} className="press absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 transition hover:text-stone-900" aria-label={showPw ? "Hide password" : "Show password"}>{showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></span></label>
              </>
            )}
            {tab !== "login" && <ProfileFields value={profile} onChange={setProfile} withAddress />}
            {err && <p role="alert" className="anim-fade-in rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
            <button disabled={busy} className="press btn-primary w-full rounded-lg bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
              {busy ? "One moment…" : tab === "guest" ? "Start ordering" : tab === "login" ? "Log in" : "Create account"}
            </button>
            {tab === "guest" && <p className="text-center text-xs text-stone-500">No email needed. You can create an account any time.</p>}
          </div>
        </form>
      </section>
    </main>
  );
}
