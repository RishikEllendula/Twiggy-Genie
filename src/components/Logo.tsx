import { UtensilsCrossed } from "lucide-react";

export function Logo({ size = "md", light = false, compact = false }: { size?: "md" | "lg"; light?: boolean; compact?: boolean }) {
  const box = size === "lg" ? "h-10 w-10" : "h-8 w-8";
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className={`grid ${box} place-items-center rounded-lg bg-brand text-white shadow-sm`}><UtensilsCrossed className={size === "lg" ? "h-5 w-5" : "h-4 w-4"} strokeWidth={2.2} /></span>
      <span className={`${compact ? "max-sm:hidden" : ""} ${size === "lg" ? "text-2xl" : "text-xl"} font-bold tracking-tight ${light ? "text-white" : "text-stone-900"}`}>twiggy<span className="text-brand">.</span></span>
    </span>
  );
}
