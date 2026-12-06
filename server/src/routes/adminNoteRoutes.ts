import { Router } from "express";
import { getAdminNotes, createAdminNote, updateAdminNote, deleteAdminNote } from "../controllers/adminNoteController";
import { protect, adminOnly } from "../middleware/auth";

const router = Router();

// Full-admin only, like Site Settings/Change History — not a delegable
// coadmin permission, since this is the admin's own scratchpad.
router.get("/", protect, adminOnly, getAdminNotes);
router.post("/", protect, adminOnly, createAdminNote);
router.put("/:id", protect, adminOnly, updateAdminNote);
router.delete("/:id", protect, adminOnly, deleteAdminNote);

export default router;
