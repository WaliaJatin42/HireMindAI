import Image from "next/image";
import Link from "next/link";
import { Briefcase } from "lucide-react";

/**
 * Auth split-panel layout matching Figma 06 · Log in (37:28) and the uploaded screenshot 1:1.
 */
export default function AuthLayout({ children }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(440px,45%)_1fr]">
      {/* Left luminous editorial panel */}
      <aside
        className="relative hidden flex-col justify-between overflow-hidden border-r border-white/80 p-10 lg:flex"
        style={{
          backgroundImage:
            "radial-gradient(circle at 18% 14%, rgba(255,255,255,0.65) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(182,178,255,0.48) 0%, transparent 52%), radial-gradient(circle at 76% 90%, rgba(163,235,206,0.62) 0%, transparent 52%), linear-gradient(158deg, #e5e8ff 0%, #f1f5fe 46%, #daf4eb 100%)",
        }}
      >
        {/* Subtle concentric orbit motif in lower right */}
        <svg
          aria-hidden="true"
          viewBox="0 0 480 480"
          fill="none"
          className="pointer-events-none absolute -right-24 -bottom-24 size-[520px] select-none"
        >
          <circle cx="240" cy="240" r="64" stroke="#7069E5" strokeOpacity="0.14" />
          <circle cx="240" cy="240" r="102" stroke="#7069E5" strokeOpacity="0.12" />
          <circle cx="240" cy="240" r="142" stroke="#7069E5" strokeOpacity="0.10" />
          <circle cx="240" cy="240" r="184" stroke="#7069E5" strokeOpacity="0.08" />
          <circle cx="240" cy="240" r="228" stroke="#7069E5" strokeOpacity="0.06" />
          <circle cx="315" cy="96" r="4.5" fill="#7069E5" fillOpacity="0.72" />
          <circle cx="205" cy="364" r="4" fill="#5DB8A0" fillOpacity="0.75" />
          <circle cx="144" cy="206" r="3.5" fill="#A49FFA" fillOpacity="0.65" />
        </svg>

        <Link href="/" className="relative z-10 flex items-center gap-[10px]">
          <span className="flex size-[36px] shrink-0 items-center justify-center rounded-[10px] bg-[#4d48d2] shadow-sm">
            <Image
              src="/figma/hiremind-logo-mark.svg"
              alt=""
              width={16}
              height={16}
              unoptimized
              priority
            />
          </span>
          <span className="text-[20px] font-bold tracking-tight text-[#18223a]">
            HireMind AI
          </span>
        </Link>

        <div className="relative z-10 max-w-[410px] space-y-6">
          <div className="space-y-4">
            <span className="inline-flex rounded-full border border-white bg-white/80 px-3 py-1 text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase shadow-xs">
              THE HUMAN SIDE OF HIRING
            </span>
            <h1 className="text-[44px] leading-[1.06] font-bold tracking-[-0.03em] text-[#18223a]">
              Make room for
              <br />
              better hiring.
            </h1>
            <p className="text-[14px] leading-relaxed text-[#526079]">
              Bring jobs, candidates and interviews together in one workspace. AI helps with the
              work. Your team makes the decisions.
            </p>
          </div>

          {/* Floating frosted role preview card */}
          <div className="max-w-[330px] space-y-3 rounded-[14px] border border-white bg-white/72 p-4 shadow-[0_10px_28px_rgba(71,86,142,0.08)] backdrop-blur-md">
            <div className="flex items-center gap-3">
              <span className="flex size-[32px] shrink-0 items-center justify-center rounded-[9px] bg-[#eeedff] text-[#4d48d2]">
                <Briefcase className="size-[15px]" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold text-[#18223a]">Product Designer</p>
                <p className="truncate text-[11px] text-[#526079]">
                  Northstar Studio · Open role
                </p>
              </div>
            </div>

            <div className="flex h-[5px] gap-1.5 overflow-hidden rounded-full">
              <div className="h-full w-[38%] rounded-full bg-[#4d48d2]" />
              <div className="h-full w-[30%] rounded-full bg-[#a9a3ff]" />
              <div className="h-full w-[24%] rounded-full bg-[#9adcc7]" />
            </div>

            <p className="text-[11px] font-medium text-[#526079]">
              128 applicants · 12 shortlisted · 4 interviews
            </p>
          </div>
        </div>

        <p className="relative z-10 text-[10px] font-bold tracking-[0.06em] text-[#526079] uppercase">
          HIREMIND AI / RECRUITMENT WORKSPACE
        </p>
      </aside>

      {/* Right auth panel */}
      <main
        className="flex flex-col items-center justify-center px-4 py-12 sm:px-8"
        style={{
          backgroundImage:
            "linear-gradient(135deg, #f5f6ff 0%, #f8fbff 52%, #edf9f5 100%)",
        }}
      >
        <div className="mb-8 text-center lg:hidden">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-[9px] bg-[#4d48d2]">
              <Image
                src="/figma/hiremind-logo-mark.svg"
                alt=""
                width={15}
                height={15}
                unoptimized
              />
            </span>
            <span className="text-xl font-bold tracking-tight text-[#18223a]">HireMind AI</span>
          </Link>
        </div>
        <div className="w-full max-w-[440px]">{children}</div>
      </main>
    </div>
  );
}
