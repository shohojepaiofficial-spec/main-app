import { Router } from "express";
import { getAds, createAd, updateAd, publishAd, deleteAd } from "../controllers/adController";
import { protect, authorize } from "../middleware/auth";
import { auditTrail } from "../middleware/auditTrail";
import { upload, MAX_UPLOAD_FILES } from "../utils/upload";
import { adminUploadLimiter } from "../middleware/rateLimit";

const router = Router();
const canManageAds = authorize("ads:manage");

router.get("/", protect, canManageAds, getAds);
router.post("/", protect, canManageAds, adminUploadLimiter, upload.array("images", MAX_UPLOAD_FILES), auditTrail({ entityType: "ad", action: "created", target: { from: "created" } }), createAd);
router.patch("/:id", protect, canManageAds, adminUploadLimiter, upload.array("images", MAX_UPLOAD_FILES), auditTrail({ entityType: "ad", action: "updated", target: { from: "param" } }), updateAd);
router.post("/:id/publish", protect, canManageAds, auditTrail({ entityType: "ad", action: "published", target: { from: "param" } }), publishAd);
router.delete("/:id", protect, canManageAds, auditTrail({ entityType: "ad", action: "deleted", target: { from: "param" } }), deleteAd);

export default router;
