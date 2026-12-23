import type { Metadata } from "next";
import { InfoPage } from "@/components/InfoPage";
import credits from "@/data/credits.json";

export const metadata: Metadata = { title: "Photo credits · Twiggy" };

export default function Credits() {
  const rows = Object.entries(credits as Record<string, { title: string; author: string; license: string; page: string }>)
    .sort(([a], [b]) => a.localeCompare(b));
  return (
    <InfoPage title="Photo credits" intro="Food photographs on Twiggy come from Wikimedia Commons and are used under their Creative Commons or public-domain licences. Thank you to the photographers.">
      <p>Photos are resized for display. Where a licence requires it, the author and licence are listed below with a link to the original file.</p>
      <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
        {rows.map(([file, c]) => (
          <li key={file} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
            <span className="min-w-0"><a className="font-medium text-stone-900 underline-offset-2 hover:text-brand hover:underline" href={c.page} target="_blank" rel="noreferrer">{c.title}</a><span className="text-stone-500"> by {c.author.slice(0, 80)}</span></span>
            <span className="shrink-0 rounded bg-stone-100 px-2 py-0.5 text-xs font-semibold text-stone-600">{c.license}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-stone-500">Maps: © OpenStreetMap contributors; satellite imagery © Esri, Maxar, Earthstar Geographics. Place search: OpenStreetMap Nominatim. Weather: Open-Meteo.</p>
    </InfoPage>
  );
}
