import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";

export const metadata: Metadata = { title: "Downloads" };

export default function DownloadsPage() {
  return <PageTitle>Downloads</PageTitle>;
}
