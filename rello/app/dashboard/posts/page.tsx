import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";

export const metadata: Metadata = { title: "Posts" };

export default function PostsPage() {
  return <PageTitle>Posts</PageTitle>;
}
