import { Download02Icon, Search01Icon } from "@hugeicons/core-free-icons";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Overview } from "@/components/overview/overview";
import { OverviewSkeleton } from "@/components/overview/skeleton";
import { PageTitle } from "@/components/page-title";
import { buttonClass } from "@/components/ui/button-styles";
import { Icon } from "@/components/ui/icon";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Overview" };

export default function OverviewPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageTitle>Overview</PageTitle>
          <p className="mt-1 text-sm text-muted">How your social accounts are doing, and what to do next.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/dashboard/downloads" className={buttonClass("primary", "md")}>
            <Icon icon={Download02Icon} />
            Download Clip
          </Link>
          <Link href="/dashboard/search" className={buttonClass("secondary", "md")}>
            <Icon icon={Search01Icon} />
            Search
          </Link>
        </div>
      </div>

      <Suspense fallback={<OverviewSkeleton />}>
        <OverviewLoader />
      </Suspense>
    </div>
  );
}

// Layouts don't re-run on client navigation, so the page checks the session itself (inside Suspense: it reads cookies).
async function OverviewLoader() {
  const session = await getSession();
  if (!session) redirect("/signup");
  return <Overview email={session.email} />;
}
