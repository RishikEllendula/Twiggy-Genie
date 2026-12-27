"use client";
import { useEffect } from "react";

/** Shown if a page crashes while rendering: a calm message and a retry, never a blank screen. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="grid min-h-screen place-items-center px-6 text-center">
      <div className="max-w-sm">
        <h1 className="text-xl font-bold tracking-tight">Something went wrong</h1>
        <p className="mt-2 text-sm text-stone-600">That did not load properly. Your cart and orders are safe. Please try again.</p>
        <div className="mt-5 flex justify-center gap-3">
          <button onClick={reset} className="press btn-primary rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">Try again</button>
          <a href="/" className="press rounded-lg border border-stone-300 px-5 py-2.5 text-sm font-medium transition hover:border-stone-900">Go to home</a>
        </div>
      </div>
    </main>
  );
}
