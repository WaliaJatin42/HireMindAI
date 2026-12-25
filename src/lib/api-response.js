import { NextResponse } from "next/server";
import { z } from "zod";

export const cursorPaginationSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const offsetPaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export class AppError extends Error {
  constructor(code, message, status = 400, details) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function getRequestId(headers) {
  const headerValue = headers?.get("x-request-id")?.trim();
  return headerValue || crypto.randomUUID();
}

export function apiSuccess(data, status = 200, requestId) {
  const response = NextResponse.json({ data }, { status });
  if (requestId) {
    response.headers.set("x-request-id", requestId);
  }
  return response;
}

export function apiCursorList(items, limit, getCursor, requestId) {
  const hasMore = items.length > limit;
  const data = hasMore ? items.slice(0, limit) : items;
  const lastItem = data.at(-1);
  const nextCursor = hasMore && lastItem ? getCursor(lastItem) : null;

  const response = NextResponse.json({
    data,
    pageInfo: {
      nextCursor,
      hasMore,
      limit,
    },
  });
  if (requestId) {
    response.headers.set("x-request-id", requestId);
  }
  return response;
}

export function apiOffsetList(data, page, pageSize, total, requestId) {
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
  const response = NextResponse.json({
    data,
    meta: {
      page,
      pageSize,
      total,
      totalPages,
    },
  });
  if (requestId) {
    response.headers.set("x-request-id", requestId);
  }
  return response;
}

export function apiError(error, requestId = crypto.randomUUID()) {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
          requestId,
        },
      },
      { status: error.status, headers: { "x-request-id": requestId } },
    );
  }

  if (error instanceof z.ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details: error.flatten().fieldErrors,
          requestId,
        },
      },
      { status: 400, headers: { "x-request-id": requestId } },
    );
  }

  if (error?.code !== "ECONNRESET" && error?.message !== "aborted") {
    console.error("[API_ERROR]", {
      requestId,
      name: error?.name,
      code: error?.code,
      message: error?.message,
    });
  }

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred",
        requestId,
      },
    },
    { status: 500, headers: { "x-request-id": requestId } },
  );
}
