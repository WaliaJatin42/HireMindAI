import Link from "next/link";

export default function AuthLayout({ children }) {
  return (
    <div className="bg-muted/30 flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-8 text-center">
        <Link href="/" className="text-2xl font-semibold tracking-tight">
          HireMind AI
        </Link>
        <p className="text-muted-foreground mt-1 text-sm">Recruiting workspace</p>
      </div>
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
