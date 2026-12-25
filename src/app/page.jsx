import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const stackItems = [
  { name: "Framework", value: "Next.js 16 · JavaScript · Tailwind · shadcn/ui" },
  { name: "Database", value: "PostgreSQL + pgvector · Prisma 6" },
  { name: "Auth", value: "Better Auth (Email, Google OAuth, MFA)" },
  { name: "Forms & Validation", value: "React Hook Form · Zod" },
  { name: "Queue & Cache", value: "Redis · BullMQ" },
  { name: "Storage", value: "S3-compatible (AWS S3 / Cloudflare R2)" },
  { name: "AI & Email", value: "OpenAI · Resend" },
  { name: "Payments", value: "Stripe (test mode default)" },
  { name: "Observability", value: "Sentry · OpenTelemetry · Pino" },
  { name: "Quality & CI", value: "Vitest · Playwright · ESLint · GitHub Actions" },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-8 px-6 py-16">
      <header className="space-y-4">
        <Badge variant="secondary">Module A · Auth & Onboarding</Badge>
        <h1 className="text-4xl font-semibold tracking-tight">HireMind AI</h1>
        <p className="text-muted-foreground max-w-2xl text-base">
          Multi-tenant recruiting platform with verified organization isolation, role-based access
          control, single-use team invitations, session management, and MFA.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Button asChild>
            <Link href="/sign-up">Create account</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/settings/team">Workspace settings</Link>
          </Button>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Configured Stack</CardTitle>
          <CardDescription>
            Check <code className="font-mono text-xs">GET /api/health</code> for runtime status.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="divide-y">
            {stackItems.map((item) => (
              <div
                key={item.name}
                className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center"
              >
                <dt className="text-sm font-medium">{item.name}</dt>
                <dd className="text-muted-foreground text-sm">{item.value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </main>
  );
}
