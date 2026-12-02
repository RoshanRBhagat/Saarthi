const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { requireAdmin } = require("../middleware/authMiddleware");

function checkRole(role) {
    let nextCalled = false;
    let statusCode = 200;
    let body;
    const result = requireAdmin({ user: role ? { role } : null }, {
        status(code) { statusCode = code; return this; },
        json(value) { body = value; return this; }
    }, () => { nextCalled = true; });
    return { nextCalled, statusCode, body, result };
}

test("the admin backend guard rejects missing and non-admin users", () => {
    assert.equal(checkRole(null).statusCode, 403);
    assert.equal(checkRole("customer").statusCode, 403);
    assert.equal(checkRole("host").statusCode, 403);
    assert.equal(checkRole("driver").statusCode, 403);
    assert.equal(checkRole("admin").nextCalled, true);
});

test("admin dashboard API groups are mounted behind server-side role checks", () => {
    const read = relative => fs.readFileSync(path.resolve(__dirname, "..", relative), "utf8");
    const adminRoutes = read("routes/adminRoutes.js");
    const driverRoutes = read("routes/driverRoutes.js");
    const paymentRoutes = read("routes/paymentRoutes.js");
    assert.match(adminRoutes, /router\.use\(authenticateUser, requireAdmin\)/);
    assert.doesNotMatch(adminRoutes, /router\.use\(auditAdminActivity\)/);
    assert.match(adminRoutes, /router\.patch\("\/cars\/:carId", auditAdminActivity, updateCar\)/);
    assert.match(adminRoutes, /router\.patch\("\/customers\/:userId\/status", auditAdminActivity, updateCustomerStatus\)/);
    assert.match(adminRoutes, /router\.patch\("\/bookings\/:bookingId\/status", auditAdminActivity, updateHostBookingStatus\)/);
    assert.match(driverRoutes, /router\.patch\("\/:driverId\/review", authenticateUser, requireAdmin/);
    assert.match(paymentRoutes, /router\.(?:patch|post)\("\/refunds\/:bookingId\/(?:review|refresh)", authenticateUser, requireAdmin/);
});

test("admin sign-in redirects to the new dashboard without embedded credentials", () => {
    const frontend = path.resolve(__dirname, "..", "..", "frontend");
    const login = fs.readFileSync(path.join(frontend, "js/pages/admin-login.js"), "utf8");
    const dashboard = fs.readFileSync(path.join(frontend, "js/pages/admin.js"), "utf8");
    assert.match(login, /result\.user\?\.role !== "admin"/);
    assert.match(login, /window\.location\.replace\("admin\.html"\)/);
    assert.match(dashboard, /\/api\/admin\/overview/);
    assert.doesNotMatch(login + dashboard, /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    assert.doesNotMatch(login + dashboard, /\bpassword\s*[:=]\s*["'][^"']+["']/i);
    assert.match(dashboard, /row\.status === "archived" \? "Restore"/);
});
