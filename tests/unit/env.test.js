import { afterEach, describe, expect, it } from "vitest";
import { getEnv, resetEnvCache } from "@/lib/env";

describe("env validation", () => {
  const originalUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalUrl;
    }
    resetEnvCache();
  });

  it("treats empty optional service strings as undefined", () => {
    process.env.DATABASE_URL = "";
    resetEnvCache();
    expect(getEnv().DATABASE_URL).toBeUndefined();
  });

  it("rejects malformed DATABASE_URL values", () => {
    process.env.DATABASE_URL = "not-a-url";
    resetEnvCache();
    expect(() => getEnv()).toThrow(/Invalid server environment configuration/);
  });
});
