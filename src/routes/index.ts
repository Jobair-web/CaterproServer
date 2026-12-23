import { Router } from "express";
import * as admin from "../controllers/adminController";
import { aiAssistant } from "../controllers/aiController";
import * as bookings from "../controllers/bookingController";
import * as customer from "../controllers/customerController";
import * as manager from "../controllers/managerController";
import * as me from "../controllers/meController";
import * as payments from "../controllers/paymentController";
import * as pub from "../controllers/publicController";
import { optionalAuth, requireRole, verifyAuth } from "../middleware/auth";
import { aiLimiter, strictLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import * as s from "../validators/schemas";

const router = Router();

// ---------- Public ----------
router.get("/health", pub.health);
router.get("/packages", pub.listPackages);
router.get("/packages/featured", pub.featuredPackages);
router.get("/packages/:id", optionalAuth, pub.getPackage);
router.get("/categories", pub.listCategories);
router.get("/testimonials", pub.testimonials);
router.post("/contact", strictLimiter, validate(s.contactSchema), pub.contact);
router.post("/newsletter", strictLimiter, validate(s.newsletterSchema), pub.newsletter);

// ---------- AI (public, rate-limited) ----------
router.post("/ai/assistant", aiLimiter, validate(s.aiAssistantSchema), aiAssistant);

// ---------- Authenticated user ----------
router.get("/me", verifyAuth, me.getMe);
router.patch("/me", verifyAuth, validate(s.updateMeSchema), me.updateMe);
router.get("/me/wishlist", verifyAuth, me.getWishlist);
router.post("/me/wishlist/:packageId", verifyAuth, me.toggleWishlist);
router.delete("/me/wishlist/:packageId", verifyAuth, me.removeFromWishlist);

router.get("/notifications", verifyAuth, me.listNotifications);
router.patch("/notifications/read-all", verifyAuth, me.markAllNotificationsRead);
router.patch("/notifications/:id/read", verifyAuth, me.markNotificationRead);

// ---------- Bookings ----------
router.post(
  "/bookings",
  verifyAuth,
  requireRole("customer"),
  validate(s.bookingCreateSchema),
  bookings.createBooking
);
router.get("/bookings/my", verifyAuth, requireRole("customer"), bookings.myBookings);
router.get("/bookings/:id", verifyAuth, bookings.getBooking);
router.patch("/bookings/:id/cancel", verifyAuth, requireRole("customer"), bookings.cancelBooking);
router.patch(
  "/bookings/:id/status",
  verifyAuth,
  requireRole("manager"),
  validate(s.bookingStatusSchema),
  bookings.updateBookingStatus
);
router.post(
  "/bookings/:id/review",
  verifyAuth,
  requireRole("customer"),
  validate(s.reviewSchema),
  bookings.reviewBooking
);
router.post("/bookings/:id/report", verifyAuth, validate(s.reportSchema), bookings.reportBooking);

// ---------- Customer ----------
router.get("/customer/stats", verifyAuth, requireRole("customer"), customer.customerStats);
router.get("/customer/payments", verifyAuth, requireRole("customer"), customer.customerPayments);

// ---------- Manager ----------
const managerOnly = [verifyAuth, requireRole("manager")];
router.get("/manager/stats", ...managerOnly, manager.managerStats);
router.get("/manager/packages", ...managerOnly, manager.listOwnPackages);
router.post("/manager/packages", ...managerOnly, validate(s.packageCreateSchema), manager.createPackage);
router.patch("/manager/packages/:id", ...managerOnly, validate(s.packageUpdateSchema), manager.updateOwnPackage);
router.delete("/manager/packages/:id", ...managerOnly, manager.deleteOwnPackage);
router.get("/manager/bookings", ...managerOnly, manager.managerBookings);
router.get("/manager/events", ...managerOnly, manager.managerEvents);
router.get("/manager/payments", ...managerOnly, manager.managerPayments);

// ---------- Admin ----------
const adminOnly = [verifyAuth, requireRole("admin")];
router.get("/admin/stats", ...adminOnly, admin.adminStats);
router.get("/admin/managers", ...adminOnly, admin.listManagers);
router.post("/admin/managers", ...adminOnly, validate(s.adminCreateManagerSchema), admin.createManager);
router.get("/admin/managers/:id", ...adminOnly, admin.getManager);
router.get("/admin/customers", ...adminOnly, admin.listCustomers);
router.patch("/admin/users/:id", ...adminOnly, validate(s.adminUpdateUserSchema), admin.updateUser);
router.get("/admin/packages", ...adminOnly, admin.listAllPackages);
router.patch("/admin/packages/:id", ...adminOnly, validate(s.packageUpdateSchema), admin.updateAnyPackage);
router.delete("/admin/packages/:id", ...adminOnly, admin.deleteAnyPackage);
router.post("/admin/categories", ...adminOnly, validate(s.categoryCreateSchema), admin.createCategory);
router.patch("/admin/categories/:id", ...adminOnly, validate(s.categoryUpdateSchema), admin.updateCategory);
router.delete("/admin/categories/:id", ...adminOnly, admin.deleteCategory);
router.get("/admin/bookings", ...adminOnly, admin.listAllBookings);
router.patch("/admin/bookings/:id", ...adminOnly, validate(s.adminBookingActionSchema), admin.adminBookingAction);
router.get("/admin/transactions", ...adminOnly, admin.listAllTransactions);

// ---------- Payments (SSLCommerz) ----------
// NOTE: no endpoint anywhere sets paymentStatus manually.
router.post(
  "/payments/sslcommerz/init",
  strictLimiter,
  verifyAuth,
  requireRole("customer"),
  validate(s.paymentInitSchema),
  payments.initPayment
);
router.post("/payments/sslcommerz/success", payments.paymentSuccess);
router.post("/payments/sslcommerz/fail", payments.paymentFail);
router.post("/payments/sslcommerz/cancel", payments.paymentCancel);
router.post("/payments/sslcommerz/ipn", payments.paymentIpn);

export default router;
