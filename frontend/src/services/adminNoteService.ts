import { api } from "@/lib/api";
import { AdminNote } from "@/models";

export const getAdminNotes = async (): Promise<AdminNote[]> => {
  const { data } = await api.get<AdminNote[]>("/admin-notes");
  return data;
};

export interface AdminNoteInput {
  title: string;
  content: string;
}

export const createAdminNote = async (input: AdminNoteInput): Promise<AdminNote> => {
  const { data } = await api.post<AdminNote>("/admin-notes", input);
  return data;
};

export const updateAdminNote = async (id: string, input: AdminNoteInput): Promise<AdminNote> => {
  const { data } = await api.put<AdminNote>(`/admin-notes/${id}`, input);
  return data;
};

export const deleteAdminNote = async (id: string): Promise<void> => {
  await api.delete(`/admin-notes/${id}`);
};
