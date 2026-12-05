import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminLegalPageEditorView } from "@/views/AdminLegalPageEditorView";
import { LEGAL_PAGE_SLUGS, LegalPageSlug } from "@/models";

export const metadata: Metadata = {
  title: "Edit legal page",
  robots: { index: false, follow: false },
};

const isLegalPageSlug = (value: string): value is LegalPageSlug =>
  (LEGAL_PAGE_SLUGS as readonly string[]).includes(value);

export default async function AdminLegalPageEditPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isLegalPageSlug(slug)) notFound();
  return <AdminLegalPageEditorView key={slug} slug={slug} />;
}
