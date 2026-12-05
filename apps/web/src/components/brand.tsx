import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
        <defs>
          <linearGradient id="nx-g" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#d9ff6b" />
            <stop offset="1" stopColor="#8fcf1f" />
          </linearGradient>
        </defs>
        <path d="M4 19V5l8 7 8-7v14" fill="none" stroke="url(#nx-g)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="12" cy="12" r="1.6" fill="#d9ff6b" />
      </svg>
      <span>
        Nexus<span className="text-primary"> IQ</span>
      </span>
    </span>
  );
}
