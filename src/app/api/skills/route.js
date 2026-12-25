import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    await requirePermission(PERMISSIONS.JOBS_READ, request.headers);
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim();

    const skills = await db.skill.findMany({
      where: q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { slug: { contains: q.toLowerCase() } },
            ],
          }
        : undefined,
      orderBy: { name: "asc" },
      take: 50,
    });

    return apiSuccess({ skills }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
