import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import { InlineScript } from "@/components/inline-script";
import { Providers } from "@/components/providers";
import "./globals.css";

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Rello: run your social media on autopilot",
    template: "%s · Rello",
  },
  description:
    "Rello takes the repetitive work out of managing your social accounts, so you can spend your time on what you actually post.",
};

export const viewport: Viewport = {
  themeColor: "#4169e1",
};

/**
 * Runs before the first paint: puts the .dark class on <html> from the saved choice (lib/theme.ts keeps it in
 * localStorage under "theme"), or from the system setting when there is none. Without it a dark-mode visitor
 * would see a flash of white before React loads.
 */
const themeScript = `(function(){try{var s=JSON.parse(localStorage.getItem("theme")||"{}").state;var t=(s&&s.theme)||"system";if(t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the script above changes <html>'s class before React hydrates
    <html lang="en" className={`${figtree.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <InlineScript html={themeScript} />
      </head>
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
