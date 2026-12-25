import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  apiCursorList,
  apiError,
  apiOffsetList,
  AppError,
  cursorPaginationSchema,
  getRequestId,
} from "@/lib/api-response";

describe("api-response helpers", () => {
  it("formats AppError into the standard error envelope", async () => {
    const response = apiError(new AppError("NOT_FOUND", "Job not found", 404), "req-123");
    expect(response.status).toBe(404);
    expect(response.headers.get("x-request-id")).toBe("req-123");
    expect(await response.json()).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "Job not found",
        requestId: "req-123",
      },
    });
  });

  it("formats ZodError into a 400 validation error envelope", async () => {
    const parsed = z.object({ email: z.string().email() }).safeParse({ email: "invalid" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const response = apiError(parsed.error, "req-456");
      const body = await response.json();
      expect(response.status).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.requestId).toBe("req-456");
      expect(body.error.details).toHaveProperty("email");
    }
  });

  it("masks unexpected errors as 500 INTERNAL_SERVER_ERROR", async () => {
    const response = apiError(new Error("boom"), "req-789");
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred",
        requestId: "req-789",
      },
    });
  });

  it("formats cursor pagination responses correctly", async () => {
    const items = [{ id: "1" }, { id: "2" }, { id: "3" }];
    const response = apiCursorList(items, 2, (item) => item.id, "req-cur");
    expect(await response.json()).toEqual({
      data: [{ id: "1" }, { id: "2" }],
      pageInfo: {
        nextCursor: "2",
        hasMore: true,
        limit: 2,
      },
    });
  });

  it("formats offset pagination responses correctly", async () => {
    const response = apiOffsetList([{ id: "1" }], 2, 10, 25, "req-off");
    expect(await response.json()).toEqual({
      data: [{ id: "1" }],
      meta: {
        page: 2,
        pageSize: 10,
        total: 25,
        totalPages: 3,
      },
    });
  });

  it("validates cursor pagination query params with defaults", () => {
    expect(cursorPaginationSchema.parse({})).toEqual({ limit: 20 });
    expect(cursorPaginationSchema.parse({ cursor: "abc", limit: "50" })).toEqual({
      cursor: "abc",
      limit: 50,
    });
  });

  it("preserves nonempty x-request-id headers and generates a UUID when absent or blank", () => {
    expect(getRequestId(new Headers({ "x-request-id": "req-custom" }))).toBe("req-custom");
    expect(getRequestId(new Headers({ "x-request-id": "  req-trimmed  " }))).toBe("req-trimmed");
    expect(getRequestId(new Headers({ "x-request-id": "" }))).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(getRequestId(new Headers({ "x-request-id": "   " }))).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(getRequestId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });
});
