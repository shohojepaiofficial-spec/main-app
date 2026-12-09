"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import * as productService from "@/services/productService";
import { ProductNoteComment } from "@/models";

// Manage Products → staff notes for one product. Mounted fresh per product
// (keyed by its id), same convention as useStockHistory.
export function useProductNotes(productId: string) {
  const [comments, setComments] = useState<ProductNoteComment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    productService
      .getProductNotes(productId)
      .then((items) => { if (!ignore) setComments(items); })
      .catch(() => { if (!ignore) setLoadFailed(true); })
      .finally(() => { if (!ignore) setIsLoading(false); });
    return () => { ignore = true; };
  }, [productId]);

  const addNote = async (text: string) => {
    setIsSaving(true);
    try {
      setComments(await productService.addProductNote(productId, text));
    } catch {
      toast.error("Failed to add note");
    } finally {
      setIsSaving(false);
    }
  };

  const deleteNote = async (noteId: string) => {
    setDeletingId(noteId);
    try {
      setComments(await productService.deleteProductNote(productId, noteId));
    } catch {
      toast.error("Failed to delete note");
    } finally {
      setDeletingId(null);
    }
  };

  return { comments, isLoading, loadFailed, isSaving, addNote, deletingId, deleteNote };
}
