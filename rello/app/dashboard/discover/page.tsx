import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";

export const metadata: Metadata = { title: "Discover" };

export default function DiscoverPage() {
  return <PageTitle>Discover</PageTitle>;
}
