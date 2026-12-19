import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { Card } from "@/components/ui/card";
import { getSession } from "@/lib/auth/session";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Sign up or sign in" };

/**
 * Someone who is already signed in has no use for this page, so they never see the form: it only appears once the
 * session has been checked, and a signed-in visitor goes straight to the dashboard. The check is the real one (the
 * database), not just "has a cookie": a stale cookie must still be able to reach the form, or it would loop (this is
 * why it is not in proxy.ts, which can only see that a cookie exists). It streams in behind Suspense, so the page
 * itself stays static.
 */
async function AuthGate() {
  let signedIn = false;
  try {
    signedIn = !!(await getSession());
  } catch {
    // database unreachable or not set up: show the form, which reports it when used
  }
  if (signedIn) redirect("/dashboard");
  return <SignupForm />;
}

/** The same size as the form's first step, so nothing jumps when the form arrives. */
function FormPlaceholder() {
  return (
    <Card aria-hidden className="space-y-4 p-6 sm:p-8">
      <div className="h-8 w-3/4 animate-pulse rounded-md bg-subtle" />
      <div className="h-12 animate-pulse rounded-md bg-subtle" />
      <div className="h-11 animate-pulse rounded-md bg-subtle" />
      <div className="h-12 animate-pulse rounded-md bg-subtle" />
    </Card>
  );
}

export default function SignupPage() {
  return (
    <>
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-24 sm:px-6">
        <Suspense fallback={<FormPlaceholder />}>
          <AuthGate />
        </Suspense>
      </main>
    </>
  );
}
