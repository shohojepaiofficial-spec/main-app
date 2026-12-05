import { Router } from "express";
import {
  getLegalPage, getAllLegalPages, getLegalPageForEdit,
  updateLegalPage, resetLegalPage, uploadLegalPageImage,
} from "../controllers/legalPageController";
import { protect, authorize } from "../middleware/auth";
import { upload } from "../utils/upload";
import { adminUploadLimiter } from "../middleware/rateLimit";

const router = Router();
const canManagePages = authorize("pages:manage");

router.get("/", protect, canManagePages, getAllLegalPages);
router.get("/:slug", getLegalPage);
router.get("/:slug/edit", protect, canManagePages, getLegalPageForEdit);
router.put("/:slug", protect, canManagePages, updateLegalPage);
router.delete("/:slug", protect, canManagePages, resetLegalPage);
router.post("/:slug/image", protect, canManagePages, adminUploadLimiter, upload.single("image"), uploadLegalPageImage);

export default router;
