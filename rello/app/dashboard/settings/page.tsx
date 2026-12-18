import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return <PageTitle>Settings</PageTitle>;
}
