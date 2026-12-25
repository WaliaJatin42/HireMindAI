"use client";

import { RiseLoader } from "react-spinners";

/**
 * Shared interactive loading indicator powered by `react-spinners` (`RiseLoader`).
 *
 * Explicitly overrides `display: "inline-flex"` because RiseLoader defaults to
 * `display: "inherit"`, which inherits `flex-direction: column` from centered
 * column wrappers and stacks the 5 dots vertically instead of side-by-side.
 */
export function PageLoader({
  label = "Loading…",
  size = 15,
  margin = 4,
  fullHeight = false,
  compact = false,
}) {
  const heightClass = fullHeight
    ? "min-h-screen"
    : compact
      ? "min-h-[220px] py-10"
      : "min-h-[calc(100vh-140px)]";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex w-full flex-1 flex-col items-center justify-center gap-6 ${heightClass}`}
    >
      <div className="flex h-[52px] items-center justify-center">
        <RiseLoader
          color="#36d7b7"
          loading={true}
          size={size}
          margin={margin}
          cssOverride={{
            display: "inline-flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
          }}
        />
      </div>
      {label ? <p className="text-[13px] font-medium text-[#526079]">{label}</p> : null}
    </div>
  );
}
