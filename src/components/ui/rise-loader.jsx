"use client";

import { RiseLoader } from "react-spinners";

/**
 * Shared interactive loading indicator powered by `react-spinners` (`RiseLoader`).
 */
export function PageLoader({
  label = "Loading…",
  size = 12,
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
      className={`flex w-full flex-1 flex-col items-center justify-center gap-4 ${heightClass}`}
    >
      <RiseLoader color="#36d7b7" size={size} />
      {label ? <p className="text-[13px] font-medium text-[#526079]">{label}</p> : null}
    </div>
  );
}
