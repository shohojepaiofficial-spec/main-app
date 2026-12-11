import { Router } from "express";
import { getPublicSiteSettings, getSiteSettings, updateSiteSettings } from "../controllers/siteSettingsController";
import { protect, adminOnly } from "../middleware/auth";
import { adminConfigLimiter } from "../middleware/rateLimit";

const router = Router();

router.get("/", getPublicSiteSettings);
router.get("/admin", protect, adminOnly, getSiteSettings);
router.put("/", protect, adminOnly, adminConfigLimiter, updateSiteSettings);

export default router;
