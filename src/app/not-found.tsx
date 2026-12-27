export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-6 text-center">
      <div className="max-w-sm">
        <p className="text-5xl font-extrabold text-brand">404</p>
        <h1 className="mt-2 text-xl font-bold tracking-tight">We could not find that page</h1>
        <p className="mt-2 text-sm text-stone-600">The link may be old or mistyped.</p>
        <a href="/" className="press btn-primary mt-5 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">Back to Twiggy</a>
      </div>
    </main>
  );
}
