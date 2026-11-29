import { Router } from "express";
import { getFaqs, getAllFaqs, createFaq, updateFaq, moveFaq, deleteFaq } from "../controllers/faqController";
import { protect, authorize } from "../middleware/auth";

const router = Router();
const canManageFaqs = authorize("faq:manage");

router.get("/", getFaqs);
router.get("/all", protect, canManageFaqs, getAllFaqs);
router.post("/", protect, canManageFaqs, createFaq);
router.put("/:id", protect, canManageFaqs, updateFaq);
router.patch("/:id/move", protect, canManageFaqs, moveFaq);
router.delete("/:id", protect, canManageFaqs, deleteFaq);

export default router;
