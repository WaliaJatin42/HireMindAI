import { apiSuccess, getRequestId } from "@/lib/api-response";

export async function GET(request) {
  const requestId = getRequestId(request.headers);

  return apiSuccess(
    {
      status: "ok",
      service: process.env.OTEL_SERVICE_NAME ?? "hiremind-ai",
      environment: process.env.APP_ENV ?? process.env.NODE_ENV,
      timestamp: new Date().toISOString(),
    },
    200,
    requestId,
  );
}
