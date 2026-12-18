import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";

export const metadata: Metadata = { title: "Calendar" };

export default function CalendarPage() {
  return <PageTitle>Calendar</PageTitle>;
}
