const router = require("express").Router();
const { authenticateUser, requireDriver, requireHost, requireAdmin } = require("../middleware/authMiddleware");
const { apply, getAssignments, getMyProfile, listPending, listForAdmin, listActive, listAvailableForRental, review, assign, unassign } = require("../controllers/driverController");
const { saveBookingInspection } = require("../controllers/bookingInspectionController");
const { getPayoutProfile, updatePayoutProfile } = require("../controllers/hostProfileController");
const auditAdminActivity = require("../middleware/adminActivityAudit");

router.post("/apply", authenticateUser, requireDriver, apply);
router.get("/me", authenticateUser, requireDriver, getMyProfile);
router.get("/assignments", authenticateUser, requireDriver, getAssignments);
router.get("/profile", authenticateUser, requireDriver, getPayoutProfile);
router.patch("/profile", authenticateUser, requireDriver, updatePayoutProfile);
router.post("/booking/:bookingId/inspection/:phase", authenticateUser, saveBookingInspection);
router.get("/pending", authenticateUser, requireAdmin, listPending);
router.get("/admin", authenticateUser, requireAdmin, listForAdmin);
router.get("/active", authenticateUser, requireHost, listActive);
router.get("/available", listAvailableForRental);
router.patch("/:driverId/review", authenticateUser, requireAdmin, auditAdminActivity, review);
router.patch("/booking/:bookingId/assign", authenticateUser, requireHost, assign);
router.delete("/booking/:bookingId/assign", authenticateUser, requireHost, unassign);

module.exports = router;
