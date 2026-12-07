import { Database, ShieldCheck, Sparkles, Swords } from "lucide-react";
import type { ReactNode } from "react";
import { Logo, LogoMark } from "@/components/brand";

const FEATURES = [
  { icon: Database, title: "Official GRID data", body: "Real LCK, LEC, LTA and LCS games: drafts, objectives, gold curves." },
  { icon: Swords, title: "Fearless Draft studio", body: "Series-aware locks, saved scenarios and evidence-backed ban suggestions." },
  { icon: Sparkles, title: "AI coach that can't bluff", body: "Claude answers only from deterministic analytics and cites every number." },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="surface-grid relative hidden overflow-hidden border-r border-white/[0.06] p-12 lg:flex lg:flex-col">
        <Logo animated />
        <div className="relative my-auto max-w-lg">
          <LogoMark animated className="pointer-events-none absolute -right-24 -top-28 size-[340px] opacity-[0.13] blur-[1px]" />
          <p className="rise-in mb-4 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/[0.07] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
            <span className="size-1.5 rounded-full bg-primary shadow-[0_0_10px_var(--primary)]" /> League of Legends scouting
          </p>
          <h1 className="rise-in text-5xl font-semibold leading-[1.05] tracking-tight" style={{ animationDelay: "60ms" }}>
            Scout the opponent.
            <br />
            <span className="text-shimmer">Draft the series.</span>
          </h1>
          <p className="rise-in mt-5 max-w-md text-[15px] leading-relaxed text-muted-foreground" style={{ animationDelay: "120ms" }}>
            Nexus IQ turns pro match data into scouting reports, Fearless draft plans and macro insight, with the sample size behind every number.
          </p>
          <ul className="mt-9 flex flex-col gap-3">
            {FEATURES.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="glass glow-hover rise-in flex items-start gap-3 rounded-2xl p-4" style={{ animationDelay: `${200 + i * 90}ms` }}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary/25 to-emerald-400/10 text-primary ring-1 ring-primary/25">
                  <Icon className="size-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{title}</span>
                  <span className="block text-xs leading-relaxed text-muted-foreground">{body}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5 text-primary" /> Built for the Cloud9 x JetBrains Sky&apos;s The Limit hackathon. Not endorsed by Riot Games.
        </p>
      </section>
      <section className="flex flex-col items-center justify-center px-4 py-12">
        <div className="mb-8 lg:hidden">
          <Logo animated className="scale-110" />
        </div>
        <div className="rise-in w-full max-w-sm">{children}</div>
        <p className="mt-10 max-w-sm text-center text-xs text-muted-foreground">
          Every number in Nexus IQ is computed by deterministic analytics and shown with its sample size. The AI coach only cites that evidence.
        </p>
      </section>
    </main>
  );
}
