import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { CONSENT_NOTICE_TEXT } from "@/lib/candidates";
import { ApplicationForm } from "@/features/candidates/components/application-form";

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

export default async function PublicJobDetailPage({ params }) {
  const { orgSlug, jobSlug } = await params;

  const organization = await db.organization.findUnique({
    where: { slug: orgSlug },
    select: { id: true, name: true, slug: true },
  });

  if (!organization) {
    notFound();
  }

  const now = new Date();
  const job = await db.job.findFirst({
    where: {
      organizationId: organization.id,
      slug: jobSlug,
      status: "PUBLISHED",
      OR: [{ deadline: null }, { deadline: { gte: now } }],
    },
    select: {
      title: true,
      employmentType: true,
      experienceMinYears: true,
      experienceMaxYears: true,
      salaryMin: true,
      salaryMax: true,
      salaryCurrency: true,
      description: true,
      responsibilities: true,
      education: true,
      openings: true,
      deadline: true,
      department: { select: { name: true } },
      locations: { select: { label: true, workMode: true } },
      requirements: {
        select: { type: true, skill: { select: { name: true } } },
      },
    },
  });

  if (!job) {
    notFound();
  }

  const requiredSkills = job.requirements.filter((r) => r.type === "REQUIRED");
  const preferredSkills = job.requirements.filter((r) => r.type === "PREFERRED");
  const salary = formatSalary(job);

  return (
    <main className="mx-auto min-h-screen max-w-3xl space-y-8 px-6 py-16">
      <div className="space-y-4">
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/careers/${organization.slug}`}>← All roles at {organization.name}</Link>
        </Button>
        <h1 className="text-3xl font-semibold tracking-tight">{job.title}</h1>
        <div className="flex flex-wrap gap-2">
          {job.department?.name ? <Badge variant="secondary">{job.department.name}</Badge> : null}
          <Badge variant="outline">{job.employmentType}</Badge>
          {salary ? <Badge variant="outline">{salary}</Badge> : null}
          {job.locations.map((loc, idx) => (
            <Badge key={idx} variant="outline">
              {loc.label} ({loc.workMode})
            </Badge>
          ))}
          <Badge variant="outline">{job.openings} opening(s)</Badge>
          {job.deadline ? (
            <Badge variant="outline">Apply by {new Date(job.deadline).toLocaleDateString()}</Badge>
          ) : null}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>About the role</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6 text-sm leading-relaxed">
          <div className="whitespace-pre-wrap">{job.description}</div>

          {job.responsibilities.length > 0 ? (
            <div className="space-y-2">
              <h2 className="text-base font-semibold">Responsibilities</h2>
              <ul className="list-disc space-y-1 pl-5">
                {job.responsibilities.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {requiredSkills.length > 0 ? (
            <div className="space-y-2">
              <h2 className="text-base font-semibold">Required skills</h2>
              <div className="flex flex-wrap gap-2">
                {requiredSkills.map((req) => (
                  <Badge key={req.skill.name} variant="secondary">
                    {req.skill.name}
                  </Badge>
                ))}
              </div>
            </div>
          ) : null}

          {preferredSkills.length > 0 ? (
            <div className="space-y-2">
              <h2 className="text-base font-semibold">Preferred skills</h2>
              <div className="flex flex-wrap gap-2">
                {preferredSkills.map((req) => (
                  <Badge key={req.skill.name} variant="outline">
                    {req.skill.name}
                  </Badge>
                ))}
              </div>
            </div>
          ) : null}

          {job.education ? (
            <div className="space-y-1">
              <h2 className="text-base font-semibold">Education</h2>
              <p>{job.education}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <ApplicationForm
        orgSlug={organization.slug}
        jobSlug={jobSlug}
        jobTitle={job.title}
        consentText={CONSENT_NOTICE_TEXT}
      />
    </main>
  );
}
