import type { Metadata } from "next";
import { AdminFaqsView } from "@/views/AdminFaqsView";

export const metadata: Metadata = {
  title: "Manage FAQs",
  robots: { index: false, follow: false },
};

export default function AdminFaqsPage() {
  return <AdminFaqsView />;
}
