import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Footer } from "./Footer";
import { Logo } from "./Logo";

export function InfoPage({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-stone-200 bg-white"><div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-5"><Link href="/" aria-label="Twiggy home"><Logo /></Link>
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 transition hover:text-brand"><ArrowLeft className="h-4 w-4" />Back to the app</Link></div></header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {intro && <p className="mt-2 text-stone-600">{intro}</p>}
        <div className="prose-twiggy mt-8 space-y-6 text-[15px] leading-relaxed text-stone-700">{children}</div>
      </main>
      <Footer />
    </div>
  );
}
