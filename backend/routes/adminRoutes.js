const router = require("express").Router();
const { authenticateUser, requireAdmin } = require("../middleware/authMiddleware");
const {
    getOverview,
    listCars,
    updateCar,
    listCustomers,
    updateCustomerStatus,
    listBookings,
    listPayments
} = require("../controllers/adminController");
const { updateHostBookingStatus } = require("../controllers/bookingController");

router.use(authenticateUser, requireAdmin);
router.get("/overview", getOverview);
router.get("/cars", listCars);
router.patch("/cars/:carId", updateCar);
router.get("/customers", listCustomers);
router.patch("/customers/:userId/status", updateCustomerStatus);
router.get("/bookings", listBookings);
router.patch("/bookings/:bookingId/status", updateHostBookingStatus);
router.get("/payments", listPayments);

module.exports = router;
