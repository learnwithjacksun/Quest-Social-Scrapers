import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";

export const metadata: Metadata = { title: "Analytics" };

export default function AnalyticsPage() {
  return <PageTitle>Analytics</PageTitle>;
}
