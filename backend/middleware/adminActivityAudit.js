const AdminActivity = require("../models/AdminActivity");

// Record the fact and outcome of an admin mutation without persisting request
// bodies, credentials, payment signatures, or other potentially sensitive data.
module.exports = function auditAdminActivity(req, res, next) {
    res.once("finish", () => {
        AdminActivity.create({
            adminId: req.user._id,
            action: `${req.method} ${req.baseUrl}${req.route?.path || req.path}`.slice(0, 120),
            method: req.method,
            path: `${req.baseUrl}${req.route?.path || req.path}`.slice(0, 200),
            statusCode: res.statusCode
        }).catch(error => console.error("Unable to save admin activity:", error.message));
    });
    next();
};
