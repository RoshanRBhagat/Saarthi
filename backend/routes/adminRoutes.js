const router = require("express").Router();
const { authenticateUser, requireAdmin } = require("../middleware/authMiddleware");
const {
    getOverview,
    listCars,
    updateCar,
    listCustomers,
    updateCustomerStatus,
    listBookings,
    listPayments,
    listAvailability,
    listActivity
} = require("../controllers/adminController");
const { updateHostBookingStatus } = require("../controllers/bookingController");
const auditAdminActivity = require("../middleware/adminActivityAudit");

router.use(authenticateUser, requireAdmin);
router.get("/overview", getOverview);
router.get("/cars", listCars);
router.patch("/cars/:carId", auditAdminActivity, updateCar);
router.get("/customers", listCustomers);
router.patch("/customers/:userId/status", auditAdminActivity, updateCustomerStatus);
router.get("/bookings", listBookings);
router.patch("/bookings/:bookingId/status", auditAdminActivity, updateHostBookingStatus);
router.get("/payments", listPayments);
router.get("/availability", listAvailability);
router.get("/activity", listActivity);

module.exports = router;
