import { Router } from "express";
import { getAdminNotes, createAdminNote, updateAdminNote, deleteAdminNote } from "../controllers/adminNoteController";
import { protect, authorize } from "../middleware/auth";
import { upload } from "../utils/upload";
import { adminUploadLimiter } from "../middleware/rateLimit";

const router = Router();
const canManageNotes = authorize("notes:manage");

router.get("/", protect, canManageNotes, getAdminNotes);
router.post("/", protect, canManageNotes, adminUploadLimiter, upload.array("images"), createAdminNote);
router.put("/:id", protect, canManageNotes, adminUploadLimiter, upload.array("images"), updateAdminNote);
router.delete("/:id", protect, canManageNotes, deleteAdminNote);

export default router;
