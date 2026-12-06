import { Router } from "express";
import { getAdminNotes, createAdminNote, updateAdminNote, deleteAdminNote } from "../controllers/adminNoteController";
import { protect, authorize } from "../middleware/auth";

const router = Router();
const canManageNotes = authorize("notes:manage");

router.get("/", protect, canManageNotes, getAdminNotes);
router.post("/", protect, canManageNotes, createAdminNote);
router.put("/:id", protect, canManageNotes, updateAdminNote);
router.delete("/:id", protect, canManageNotes, deleteAdminNote);

export default router;
