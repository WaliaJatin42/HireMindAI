import Link from "next/link";

/**
 * Auth split-panel layout matching Figma frames 01–04, 06–13 (`1200×752`).
 */
export default function AuthLayout({ children }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(420px,45%)_1fr]">
      <aside className="hm-editorial-bg border-border hidden flex-col justify-between border-r p-10 lg:flex">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-lg text-sm font-semibold shadow-sm">
            H
          </span>
          <span className="text-foreground text-lg font-semibold tracking-tight">HireMind AI</span>
        </Link>

        <div className="max-w-md space-y-6">
          <div className="space-y-3">
            <h1 className="text-foreground text-4xl font-semibold tracking-tight leading-tight">
              Make room for better hiring.
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Bring jobs, candidates, evidence-backed AI screening, and interviews together in one
              calm, tenant-isolated workspace built for human decisions.
            </p>
          </div>

          <div className="hm-glass border-border space-y-3 rounded-xl border p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-foreground text-sm font-semibold">Product Designer</p>
                <p className="text-muted-foreground text-xs">12 shortlisted · 4 interviews</p>
              </div>
              <span className="bg-accent text-accent-foreground rounded-full px-2.5 py-0.5 text-xs font-medium">
                AI-assisted
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="bg-success text-success-foreground rounded-full px-2.5 py-0.5 text-xs font-medium">
                Evidence verified
              </span>
              <span className="bg-secondary text-muted-foreground rounded-full px-2.5 py-0.5 text-xs font-medium">
                Human review required
              </span>
            </div>
          </div>
        </div>

        <p className="text-muted-foreground text-xs">
          Tenant-isolated · Consent tracked · Role-based security
        </p>
      </aside>

      <main className="flex flex-col items-center justify-center px-4 py-12 sm:px-8">
        <div className="mb-8 text-center lg:hidden">
          <Link href="/" className="inline-flex items-center gap-2">
            <span className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-lg text-sm font-semibold">
              H
            </span>
            <span className="text-xl font-semibold tracking-tight">HireMind AI</span>
          </Link>
        </div>
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
