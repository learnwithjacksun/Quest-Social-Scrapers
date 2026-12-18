import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";

export const metadata: Metadata = { title: "Compose" };

export default function ComposePage() {
  return <PageTitle>Compose</PageTitle>;
}
