import type { Metadata } from "next";
import { AdminLegalPagesView } from "@/views/AdminLegalPagesView";

export const metadata: Metadata = {
  title: "Legal pages",
  robots: { index: false, follow: false },
};

export default function AdminLegalPagesPage() {
  return <AdminLegalPagesView />;
}
