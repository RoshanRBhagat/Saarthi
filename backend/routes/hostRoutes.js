const router = require("express").Router();
const { authenticateUser, requireHost } = require("../middleware/authMiddleware");
const { getHostProfile, updateHostProfile } = require("../controllers/hostProfileController");

router.use(authenticateUser, requireHost);
router.get("/profile", getHostProfile);
router.patch("/profile", updateHostProfile);

module.exports = router;
