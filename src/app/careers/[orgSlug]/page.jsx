import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

function formatSalary(job) {
  if (job.salaryMin == null && job.salaryMax == null) return null;
  const fmt = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: job.salaryCurrency || "USD",
    maximumFractionDigits: 0,
  });
  if (job.salaryMin != null && job.salaryMax != null) {
    return `${fmt.format(job.salaryMin)} – ${fmt.format(job.salaryMax)}`;
  }
  return job.salaryMin != null ? `From ${fmt.format(job.salaryMin)}` : `Up to ${fmt.format(job.salaryMax)}`;
}

export default async function PublicCareersPage({ params }) {
  const { orgSlug } = await params;

  const organization = await db.organization.findUnique({
    where: { slug: orgSlug },
    select: { id: true, name: true, slug: true, domain: true },
  });

  if (!organization) {
    notFound();
  }

  const now = new Date();
  const jobs = await db.job.findMany({
    where: {
      organizationId: organization.id,
      status: "PUBLISHED",
      OR: [{ deadline: null }, { deadline: { gte: now } }],
    },
    orderBy: { publishedAt: "desc" },
    select: {
      id: true,
      title: true,
      slug: true,
      employmentType: true,
      experienceMinYears: true,
      experienceMaxYears: true,
      salaryMin: true,
      salaryMax: true,
      salaryCurrency: true,
      openings: true,
      deadline: true,
      department: { select: { name: true } },
      locations: { select: { label: true, workMode: true } },
      requirements: {
        where: { type: "REQUIRED" },
        select: { skill: { select: { name: true } } },
      },
    },
  });

  return (
    <main className="mx-auto min-h-screen max-w-4xl space-y-8 px-6 py-16">
      <header className="space-y-2 border-b pb-6">
        <Badge variant="secondary">Careers</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">{organization.name}</h1>
        <p className="text-muted-foreground text-sm">
          {jobs.length} open role{jobs.length === 1 ? "" : "s"}
        </p>
      </header>

      {jobs.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-muted-foreground text-sm">
              There are no open positions right now. Check back soon.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => {
            const salary = formatSalary(job);
            const locationText = job.locations.length
              ? job.locations.map((l) => `${l.label} (${l.workMode})`).join(" · ")
              : "Location flexible";
            return (
              <Card key={job.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <CardTitle className="text-xl">{job.title}</CardTitle>
                      <CardDescription>
                        {job.department?.name || "General"} · {job.employmentType} · {locationText}
                      </CardDescription>
                    </div>
                    <Button asChild size="sm">
                      <Link href={`/careers/${organization.slug}/${job.slug}`}>View role</Link>
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-2">
                  {salary ? <Badge variant="outline">{salary}</Badge> : null}
                  {job.experienceMinYears != null || job.experienceMaxYears != null ? (
                    <Badge variant="outline">
                      {job.experienceMinYears ?? 0}–{job.experienceMaxYears ?? "+"} yrs
                    </Badge>
                  ) : null}
                  <Badge variant="outline">{job.openings} opening(s)</Badge>
                  {job.requirements.slice(0, 4).map((req) => (
                    <Badge key={req.skill.name} variant="secondary">
                      {req.skill.name}
                    </Badge>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}
