import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const stackItems = [
  { name: "Framework", value: "Next.js 16 · JavaScript · Tailwind · shadcn/ui" },
  { name: "Database", value: "PostgreSQL + pgvector · Prisma 6" },
  { name: "Auth", value: "Better Auth (self-hosted default)" },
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
      <header className="space-y-3">
        <Badge variant="secondary">Week 1 · Foundation</Badge>
        <h1 className="text-4xl font-semibold tracking-tight">HireMind AI</h1>
        <p className="text-muted-foreground max-w-2xl text-base">
          Empty foundation scaffold ready for feature modules, local Docker services, staging
          deployment, and Sentry error tracking.
        </p>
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
