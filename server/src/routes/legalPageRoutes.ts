import { Router } from "express";
import { getLegalPage, getAllLegalPages, updateLegalPage, resetLegalPage } from "../controllers/legalPageController";
import { protect, authorize } from "../middleware/auth";

const router = Router();
const canManagePages = authorize("pages:manage");

router.get("/", protect, canManagePages, getAllLegalPages);
router.get("/:slug", getLegalPage);
router.put("/:slug", protect, canManagePages, updateLegalPage);
router.delete("/:slug", protect, canManagePages, resetLegalPage);

export default router;
