import { Router } from "express";
import {
  getProducts,
  getProductCategories,
  getProductStats,
  getStockHistory,
  getProductNotes,
  addProductNote,
  deleteProductNote,
  getOptionSuggestions,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
} from "../controllers/productController";
import { getProductReviews, submitReview, deleteReview } from "../controllers/reviewController";
import { protect, authorize, optionalAuth } from "../middleware/auth";
import { auditTrail } from "../middleware/auditTrail";
import { upload, MAX_UPLOAD_FILES } from "../utils/upload";
import { adminUploadLimiter, reviewLimiter } from "../middleware/rateLimit";

const router = Router();
const canManageProducts = authorize("products:manage");
const canManageReviews = authorize("reviews:manage");

router.get("/", optionalAuth, getProducts);
router.get("/categories", getProductCategories);
router.get("/stats", protect, canManageProducts, getProductStats);
router.get("/option-suggestions", protect, canManageProducts, getOptionSuggestions);
router.get("/:id", optionalAuth, getProductById);
router.get("/:id/reviews", getProductReviews);
router.get("/:id/stock-history", protect, canManageProducts, getStockHistory);
router.get("/:id/notes", protect, canManageProducts, getProductNotes);
router.post("/:id/notes", protect, canManageProducts, addProductNote);
router.delete("/:id/notes/:noteId", protect, canManageProducts, deleteProductNote);
router.post("/:id/reviews", protect, reviewLimiter, submitReview);
router.delete("/:id/reviews/:reviewId", protect, canManageReviews, auditTrail({ entityType: "review", action: "deleted", target: { from: "param", param: "reviewId" } }), deleteReview);
router.post("/", protect, canManageProducts, adminUploadLimiter, upload.array("images", MAX_UPLOAD_FILES), createProduct);
router.put("/:id", protect, canManageProducts, adminUploadLimiter, upload.array("images", MAX_UPLOAD_FILES), updateProduct);
router.delete("/:id", protect, canManageProducts, deleteProduct);

export default router;
