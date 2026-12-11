import { Router } from "express";
import { getUsers, updateUserAccess } from "../controllers/userController";
import { protect, adminOnly } from "../middleware/auth";
import { auditTrail } from "../middleware/auditTrail";
import { adminConfigLimiter } from "../middleware/rateLimit";

const router = Router();

router.get("/", protect, adminOnly, getUsers);
router.patch("/:id/access", protect, adminOnly, adminConfigLimiter, auditTrail({ entityType: "user", action: "updated", target: { from: "param" } }), updateUserAccess);

export default router;
