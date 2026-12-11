import { api } from "@/lib/api";
import { AdminNote } from "@/models";

export const getAdminNotes = async (): Promise<AdminNote[]> => {
  const { data } = await api.get<AdminNote[]>("/admin-notes");
  return data;
};

export interface AdminNoteInput {
  title: string;
  content: string;
  newImages?: File[];
}

export const createAdminNote = async (input: AdminNoteInput): Promise<AdminNote> => {
  const formData = new FormData();
  formData.append("title", input.title);
  formData.append("content", input.content);
  input.newImages?.forEach((file) => formData.append("images", file));
  const { data } = await api.post<AdminNote>("/admin-notes", formData);
  return data;
};

export const updateAdminNote = async (
  id: string,
  input: AdminNoteInput & { existingImages?: string[]; removeImages?: string[] }
): Promise<AdminNote> => {
  const formData = new FormData();
  formData.append("title", input.title);
  formData.append("content", input.content);
  input.removeImages?.forEach((url) => formData.append("removeImages", url));
  input.newImages?.forEach((file) => formData.append("images", file));
  const { data } = await api.put<AdminNote>(`/admin-notes/${id}`, formData);
  return data;
};

export const deleteAdminNote = async (id: string): Promise<void> => {
  await api.delete(`/admin-notes/${id}`);
};
