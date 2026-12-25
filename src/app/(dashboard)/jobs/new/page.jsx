import Link from "next/link";
import { Button } from "@/components/ui/button";
import { JobForm } from "@/features/jobs/components/job-form";

export default function NewJobPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Create job</h1>
          <p className="text-muted-foreground text-sm">
            Draft from a short AI prompt or fill in the vacancy details manually.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/jobs">Back to jobs</Link>
        </Button>
      </div>
      <JobForm />
    </div>
  );
}
