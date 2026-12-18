import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";

export const metadata: Metadata = { title: "Accounts" };

export default function AccountsPage() {
  return <PageTitle>Accounts</PageTitle>;
}
