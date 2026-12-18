import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import Link from "next/link";
import { Brand } from "@/components/logo";
import { PlatformBadge } from "@/components/platform-badge";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { buttonClass } from "@/components/ui/button-styles";
import { Icon } from "@/components/ui/icon";

// the platforms the scraper API covers: [id for the logo, name shown]
const PLATFORMS = [
  ["tiktok", "TikTok"],
  ["youtube", "YouTube"],
  ["twitter", "X"],
  ["instagram", "Instagram"],
  ["threads", "Threads"],
] as const;

export default function Home() {
  return (
    <>
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-12 text-center sm:px-6 sm:py-20">
        {/* <div className="mb-8 sm:mb-10">
          <Brand size="xl" />
        </div> */}
        <h1 className="text-4xl font-extrabold tracking-tight text-balance sm:text-6xl">
          Run your social media{" "}
          {/* inline-block keeps "on autopilot" together; the padding stops the gradient clipping the p's tail */}
          <span className="text-gradient inline-block pb-[0.12em] -mb-[0.12em]">on autopilot</span>
        </h1>
        <p className="mt-5 max-w-xl text-lg text-balance text-muted">
          Rello takes the repetitive work out of managing your social accounts, so you can spend your time on what you
          actually post.
        </p>
        <div className="mt-8">
          <Link href="/signup" className={buttonClass("primary", "lg")}>
            Sign up with your email
            <Icon icon={ArrowRight01Icon} />
          </Link>
        </div>

        <p className="mt-12 text-sm font-semibold text-muted">Works with</p>
        <ul aria-label="Supported platforms" className="mt-3 flex flex-wrap justify-center gap-3">
          {PLATFORMS.map(([id, name]) => (
            <li key={id} className="flex items-center gap-2 rounded-lg bg-surface py-1.5 pr-4 pl-1.5 text-sm font-semibold">
              <PlatformBadge platform={id} />
              {name}
            </li>
          ))}
        </ul>
      </main>

      <SiteFooter />
    </>
  );
}
