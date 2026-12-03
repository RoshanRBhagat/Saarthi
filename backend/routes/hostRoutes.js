const router = require("express").Router();
const { authenticateUser, requireHost } = require("../middleware/authMiddleware");
const { getPayoutProfile, updatePayoutProfile } = require("../controllers/hostProfileController");

router.use(authenticateUser, requireHost);
router.get("/profile", getPayoutProfile);
router.patch("/profile", updatePayoutProfile);

module.exports = router;
