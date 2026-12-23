import Link from "next/link";
import { Logo } from "./Logo";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-stone-200 bg-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 text-sm md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs leading-relaxed text-stone-500">Food delivery with an AI assistant that keeps every order safe for your diet and allergies.</p>
        </div>
        <nav aria-label="Product"><p className="mb-3 font-semibold">Product</p><ul className="space-y-2 text-stone-600">
          <li><Link className="transition hover:text-brand" href="/#/">Restaurants</Link></li>
          <li><Link className="transition hover:text-brand" href="/#/genie">Genie assistant</Link></li>
          <li><Link className="transition hover:text-brand" href="/#/orders">Your orders</Link></li>
        </ul></nav>
        <nav aria-label="Developers"><p className="mb-3 font-semibold">Developers</p><ul className="space-y-2 text-stone-600">
          <li><a className="transition hover:text-brand" href="https://github.com/RishikEllendula/Twiggy-Genie" target="_blank" rel="noreferrer">Source on GitHub</a></li>
          <li><Link className="transition hover:text-brand" href="/api/health">API status</Link></li>
          <li><Link className="transition hover:text-brand" href="/credits">Photo credits</Link></li>
        </ul></nav>
        <nav aria-label="Legal"><p className="mb-3 font-semibold">Legal</p><ul className="space-y-2 text-stone-600">
          <li><Link className="transition hover:text-brand" href="/privacy">Privacy</Link></li>
          <li><Link className="transition hover:text-brand" href="/terms">Terms of use</Link></li>
        </ul></nav>
      </div>
      <div className="border-t border-stone-100 px-5 py-4 text-center text-xs text-stone-500">
        Twiggy is a demonstration built for India AI Open. Orders are simulated: no payment is taken and no food is delivered. © {new Date().getFullYear()} Twiggy Genie.
      </div>
    </footer>
  );
}
