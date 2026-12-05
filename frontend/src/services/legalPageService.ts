import { api } from "@/lib/api";
import { LegalBlock, LegalPage, LegalPageSlug, LegalPageSummary } from "@/models";

// Public — the live page at /shipping, /returns, /privacy, /terms. Fails
// soft (null, same as it being uncustomized) so a backend hiccup never
// breaks one of these pages; the page component shows a plain "not added
// yet" message either way, never placeholder legal text.
export const getLegalPage = async (slug: LegalPageSlug): Promise<LegalPage | null> => {
  try {
    const { data } = await api.get<LegalPage | null>(`/legal-pages/${slug}`);
    return data;
  } catch {
    return null;
  }
};

// Staff-side list for the /admin/legal-pages index — lightweight (no block
// content), so it stays fast regardless of how much each page holds.
export const getAllLegalPages = async (): Promise<LegalPageSummary[]> => {
  const { data } = await api.get<LegalPageSummary[]>("/legal-pages");
  return data;
};

// Staff-side — one page's full content, for its own edit screen at
// /admin/legal-pages/[slug].
export const getLegalPageForEdit = async (slug: LegalPageSlug): Promise<LegalPage> => {
  const { data } = await api.get<LegalPage>(`/legal-pages/${slug}/edit`);
  return data;
};

export interface LegalPageInput {
  title: string;
  blocks: LegalBlock[];
}

export const updateLegalPage = async (slug: LegalPageSlug, input: LegalPageInput): Promise<LegalPage> => {
  const { data } = await api.put<LegalPage>(`/legal-pages/${slug}`, input);
  return data;
};

// Removes a page's content entirely, so the live page shows "not added yet" again.
export const resetLegalPage = async (slug: LegalPageSlug): Promise<void> => {
  await api.delete(`/legal-pages/${slug}`);
};

// Uploads one image for use in an image block; returns its URL for the
// editor to insert into that block.
export const uploadLegalPageImage = async (slug: LegalPageSlug, file: File): Promise<string> => {
  const form = new FormData();
  form.append("image", file);
  const { data } = await api.post<{ url: string }>(`/legal-pages/${slug}/image`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data.url;
};
