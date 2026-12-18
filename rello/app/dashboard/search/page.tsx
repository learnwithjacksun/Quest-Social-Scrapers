import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";

export const metadata: Metadata = { title: "Search" };

export default function SearchPage() {
  return <PageTitle>Search</PageTitle>;
}
