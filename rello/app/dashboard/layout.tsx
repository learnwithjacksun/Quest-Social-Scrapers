import { Suspense } from "react";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { SidebarZernio } from "@/components/dashboard/sidebar-zernio";
import { UserMenuLoader } from "@/components/dashboard/user-menu-loader";

/** The frame for every /dashboard page: sidebar, and the floating theme toggle and account menu. */
export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <DashboardShell
      userMenu={
        <Suspense fallback={<div className="h-8 w-8 animate-pulse rounded-md bg-strong" />}>
          <UserMenuLoader />
        </Suspense>
      }
      sidebarFooter={
        <Suspense fallback={<div className="h-8 animate-pulse rounded-md bg-subtle" />}>
          <SidebarZernio />
        </Suspense>
      }
    >
      {children}
    </DashboardShell>
  );
}
