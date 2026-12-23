"use client";
import { useState } from "react";
import { UtensilsCrossed } from "lucide-react";

/** Lazy photo with a neutral placeholder while loading and if the file is missing. */
export function FoodImage({ src, alt, className = "", position = "center", scale = 1, zoomOnHover = false }: {
  src: string; alt: string; className?: string; position?: string; scale?: number; zoomOnHover?: boolean;
}) {
  const [state, setState] = useState<"loading" | "ok" | "err">("loading");
  return (
    <div className={`${/\babsolute\b/.test(className) ? "" : "relative"} overflow-hidden bg-stone-100 ${className}`}>
      {state !== "ok" && (
        <div className={`absolute inset-0 grid place-items-center text-stone-300 ${state === "loading" ? "skeleton" : ""}`} aria-hidden>
          {state === "err" && <UtensilsCrossed className="h-1/4 w-1/4" strokeWidth={1.5} />}
        </div>
      )}
      {state !== "err" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading="lazy" decoding="async" onLoad={() => setState("ok")} onError={() => setState("err")}
          className={`h-full w-full object-cover transition-all duration-500 ${state === "ok" ? "opacity-100" : "opacity-0"} ${zoomOnHover ? "cover-zoom" : ""}`}
          style={{ objectPosition: position, transform: scale !== 1 ? `scale(${scale})` : undefined }} />
      )}
    </div>
  );
}
