import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { db } from "@/lib/db";

/**
 * Public career board API for a single organization.
 * Exposes ONLY PUBLISHED vacancies whose deadline has not passed.
 */
export async function GET(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { orgSlug } = await context.params;
    const organization = await db.organization.findUnique({
      where: { slug: orgSlug },
      select: {
        id: true,
        name: true,
        slug: true,
        domain: true,
      },
    });

    if (!organization) {
      throw new AppError("NOT_FOUND", "Organization not found.", 404);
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
        description: true,
        responsibilities: true,
        education: true,
        openings: true,
        deadline: true,
        publishedAt: true,
        department: {
          select: { name: true, slug: true },
        },
        locations: {
          select: { label: true, city: true, country: true, workMode: true },
        },
        requirements: {
          select: {
            type: true,
            skill: { select: { name: true, slug: true } },
          },
        },
      },
    });

    return apiSuccess(
      {
        organization: {
          name: organization.name,
          slug: organization.slug,
          domain: organization.domain,
        },
        jobs,
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
