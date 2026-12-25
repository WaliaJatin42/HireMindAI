import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const modules = [
  { name: "Module A · Auth & Onboarding", status: "Ready", href: "/sign-up" },
  { name: "Module B · Hiring Dashboard", status: "Ready", href: "/dashboard" },
  { name: "Module C · Job Management & AI Drafts", status: "Ready", href: "/jobs" },
  { name: "Module D · Candidates & Pipeline", status: "Ready", href: "/candidates" },
  { name: "Module E · AI Resume Screening", status: "Ready", href: "/screening" },
  { name: "Module F & H · Interviews & AI Guide", status: "Ready", href: "/interviews" },
  { name: "Module G · AI Recruitment Assistant", status: "Ready", href: "/assistant" },
  { name: "Module I · Reports & Analytics", status: "Ready", href: "/reports" },
  { name: "Module J · Subscriptions & Billing", status: "Ready", href: "/settings/billing" },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center gap-10 px-6 py-16">
      <header className="space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-xl text-sm font-semibold shadow-sm">
            H
          </span>
          <Badge className="bg-accent text-accent-foreground border-transparent">
            HireMind AI · Workspace
          </Badge>
        </div>
        <h1 className="max-w-2xl text-5xl font-semibold tracking-tight leading-tight">
          Make room for better hiring.
        </h1>
        <p className="text-muted-foreground max-w-2xl text-base leading-relaxed">
          Calm, glass-forward recruiting platform with tenant-isolated workspaces, evidence-backed
          AI screening, role-based access control, and human review at every step.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Button size="lg" asChild>
            <Link href="/sign-up">Create account</Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button size="lg" variant="ghost" asChild>
            <Link href="/dashboard">Open dashboard</Link>
          </Button>
        </div>
      </header>

      <Card className="hm-glass">
        <CardHeader>
          <CardTitle>Active modules</CardTitle>
          <CardDescription>
            Built on the HireMind Figma light system · PostgreSQL · Prisma · Better Auth · Sentry
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-y">
            {modules.map((mod) => (
              <div
                key={mod.name}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <Link href={mod.href} className="font-medium hover:underline">
                  {mod.name}
                </Link>
                <Badge className="bg-success text-success-foreground border-transparent">
                  {mod.status}
                </Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
