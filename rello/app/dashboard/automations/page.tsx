import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";

export const metadata: Metadata = { title: "Automations" };

export default function AutomationsPage() {
  return <PageTitle>Automations</PageTitle>;
}
