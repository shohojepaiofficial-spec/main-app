import type { Metadata } from "next";
import { AdminNotesView } from "@/views/AdminNotesView";

export const metadata: Metadata = {
  title: "Notes",
  robots: { index: false, follow: false },
};

export default function AdminNotesPage() {
  return <AdminNotesView />;
}
