import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { getSession } from "@/lib/auth/session";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Sign up" };

/**
 * Someone who is already signed in has no use for this page. The check is the real one (the database),
 * not just "has a cookie": a stale cookie must still be able to reach the form, or it would loop.
 * It streams in behind Suspense, so the page itself stays static.
 */
async function RedirectIfSignedIn() {
  let signedIn = false;
  try {
    signedIn = !!(await getSession());
  } catch {
    // database unreachable or not set up: show the form, which reports it when used
  }
  if (signedIn) redirect("/dashboard");
  return null;
}

export default function SignupPage() {
  return (
    <>
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-24 sm:px-6">
        <SignupForm />
      </main>

      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
    </>
  );
}
