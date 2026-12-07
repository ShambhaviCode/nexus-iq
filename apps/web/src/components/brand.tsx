import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Nexus IQ mark: a faceted crystal (the "nexus") held in a hexagonal scouting frame, with three
 * data nodes on the frame. Original artwork; reads at 16px and scales to hero size.
 */
export function LogoMark({ className, animated = false }: { className?: string; animated?: boolean }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7 shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={`${id}-frame`} x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#e8ff8a" />
          <stop offset="0.55" stopColor="#b6f03c" />
          <stop offset="1" stopColor="#3fd9a0" />
        </linearGradient>
        <linearGradient id={`${id}-lit`} x1="10" y1="8" x2="16" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#f4ffc2" />
          <stop offset="1" stopColor="#b6f03c" />
        </linearGradient>
        <linearGradient id={`${id}-shade`} x1="16" y1="8" x2="22" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7fd61e" />
          <stop offset="1" stopColor="#1f8f6a" />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="16" cy="16" r="12" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#c8f24a" stopOpacity="0.35" />
          <stop offset="1" stopColor="#c8f24a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="12" fill={`url(#${id}-glow)`} className={animated ? "nx-pulse" : undefined} />
      <path
        d="M16 2.8 27.4 9.4v13.2L16 29.2 4.6 22.6V9.4Z"
        fill="none"
        stroke={`url(#${id}-frame)`}
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path d="M16 8.2 21.6 16 16 23.8Z" fill={`url(#${id}-shade)`} />
      <path d="M16 8.2 10.4 16 16 23.8Z" fill={`url(#${id}-lit)`} />
      <path d="M10.4 16h11.2" stroke="#0f1a08" strokeOpacity="0.35" strokeWidth="0.8" />
      <circle cx="16" cy="2.8" r="1.7" fill="#e8ff8a" />
      <circle cx="27.4" cy="22.6" r="1.7" fill="#7be36b" />
      <circle cx="4.6" cy="22.6" r="1.7" fill="#b6f03c" />
    </svg>
  );
}

export function Logo({ className, animated }: { className?: string; animated?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark animated={animated} />
      <span className="flex items-center gap-1.5 text-[15px] leading-none">
        <span className="font-semibold uppercase tracking-[0.18em] text-foreground">Nexus</span>
        <span className="rounded-md bg-gradient-to-br from-[#e8ff8a] to-[#3fd9a0] px-1.5 py-1 text-[11px] font-bold tracking-wider text-[#0d1405] shadow-[0_0_18px_-4px_rgba(200,242,74,0.7)]">
          IQ
        </span>
      </span>
    </span>
  );
}
