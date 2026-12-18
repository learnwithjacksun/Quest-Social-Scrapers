import { Tick02Icon } from "@hugeicons/core-free-icons";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { buttonClass } from "@/components/ui/button-styles";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { Icon } from "@/components/ui/icon";
import { ZernioLinkButton } from "@/components/zernio-link-button";
import { getSession } from "@/lib/auth/session";
import { isZernioLinkError, ZERNIO_LINK_ERRORS, ZERNIO_SCOPE_LABELS } from "@/lib/zernio/constants";
import { startZernioLink } from "@/lib/zernio/actions";
import { getLinkStatus } from "@/lib/zernio/link";

export const metadata: Metadata = { title: "Link Zernio" };

/** Where new accounts land. Optional: "Skip for now" goes straight to the dashboard. */
export default function ConnectPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  return (
    <>
      <SiteHeader logoHref="/dashboard" />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-24 sm:px-6">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-surface" />}>
          <ConnectCard searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function ConnectCard({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  // proxy.ts only checks that a cookie exists; this is the check that counts
  const session = await getSession();
  if (!session) redirect("/signup");
  if (await getLinkStatus(session.email)) redirect("/dashboard"); // nothing to do here

  const { error } = await searchParams;
  const failure = isZernioLinkError(error) ? ZERNIO_LINK_ERRORS[error] : undefined;

  return (
    <Card className="space-y-5 p-6 sm:p-8">
      <div>
        <h1 className="text-2xl font-bold">Link your Zernio account</h1>
        <p className="mt-1 text-muted">
          Rello publishes and schedules your posts through Zernio. Link your account to use Rello to its full
          potential. It’s optional: you can skip it and link later from your dashboard.
        </p>
      </div>

      <div>
        <p className="text-sm font-semibold">Rello will ask Zernio to let it:</p>
        <ul className="mt-2 space-y-1.5 text-sm text-muted">
          {ZERNIO_SCOPE_LABELS.map((label) => (
            <li key={label} className="flex items-start gap-2">
              <Icon icon={Tick02Icon} size={16} className="mt-0.5 shrink-0 text-brand-text" />
              {label}
            </li>
          ))}
        </ul>
      </div>

      {failure && <ErrorNote message={failure} />}

      <div className="flex flex-col gap-2 sm:flex-row">
        <form action={startZernioLink} className="contents">
          <ZernioLinkButton>Link Zernio account</ZernioLinkButton>
        </form>
        <Link href="/dashboard" className={buttonClass("ghost", "lg", "w-full sm:w-auto")}>
          Skip for now
        </Link>
      </div>

      <p className="text-xs text-muted">
        You approve on Zernio’s own page. You can disconnect any time here, or in Zernio under Settings → Connected
        apps.
      </p>
    </Card>
  );
}
