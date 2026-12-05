import type { ReactNode } from "react";
import { Logo } from "@/components/brand";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="surface-grid relative flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <div className="mb-8">
        <Logo className="text-lg" />
      </div>
      <div className="w-full max-w-sm">{children}</div>
      <p className="mt-10 max-w-sm text-center text-xs text-muted-foreground">
        Every number in Nexus IQ is computed by deterministic analytics and shown with its sample size. The AI coach only cites that evidence.
      </p>
    </main>
  );
}
