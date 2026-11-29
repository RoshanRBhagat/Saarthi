const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Car = require("../models/Car");
const Booking = require("../models/Booking");
const User = require("../models/User");
const adminRoutes = require("../routes/adminRoutes");
const { updateCar, updateCustomerStatus, listPayments, dateFilter } = require("../controllers/adminController");

function makeResponse() {
    return {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; }
    };
}

test("admin API router applies authentication and admin-role guards to every route", () => {
    const guardNames = adminRoutes.stack.slice(0, 2).map(layer => layer.handle.name);
    assert.deepEqual(guardNames, ["authenticateUser", "requireAdmin"]);
    assert.equal(adminRoutes.stack.some(layer => layer.route?.path === "/overview"), true);
});

test("the existing admin page contains the dashboard and loads one non-conflicting controller", () => {
    const html = fs.readFileSync(path.resolve(__dirname, "../../frontend/admin-drivers.html"), "utf8");
    assert.match(html, /data-panel="overview"/);
    assert.match(html, /data-panel="vehicles"/);
    assert.match(html, /data-panel="bookings"/);
    assert.match(html, /data-panel="customers"/);
    assert.match(html, /data-panel="payments"/);
    assert.match(html, /data-panel="drivers"/);
    assert.match(html, /data-panel="refunds"/);
    assert.match(html, /js\/pages\/admin-drivers\.js/);
    assert.doesNotMatch(html, /js\/pages\/admin-refunds\.js/);
});

test("admin date filters include the complete selected end date and reject invalid ranges", () => {
    const result = dateFilter({ from: "2026-11-01", to: "2026-11-30" }, "paidAt");
    assert.equal(result.error, undefined);
    assert.equal(result.filter.paidAt.$gte.toISOString(), "2026-11-01T00:00:00.000Z");
    assert.equal(result.filter.paidAt.$lt.toISOString(), "2026-12-01T00:00:00.000Z");
    assert.match(dateFilter({ from: "2026-02-30" }).error, /YYYY-MM-DD/);
    assert.match(dateFilter({ from: "2026-12-01", to: "2026-11-30" }).error, /start date/);
});

test("admin cannot mark a vehicle available while a confirmed rental is active or upcoming", async () => {
    const originalFindOne = Car.findOne;
    const originalExists = Booking.exists;
    const originalUpdate = Car.findOneAndUpdate;
    let updateCalled = false;
    Car.findOne = () => ({ select: () => ({ lean: async () => ({ carId: "CAR-1" }) }) });
    Booking.exists = async () => true;
    Car.findOneAndUpdate = async () => { updateCalled = true; };
    try {
        const res = makeResponse();
        await updateCar({ params: { carId: "CAR-1" }, body: { status: "available" } }, res);
        assert.equal(res.statusCode, 409);
        assert.equal(updateCalled, false);
    } finally {
        Car.findOne = originalFindOne;
        Booking.exists = originalExists;
        Car.findOneAndUpdate = originalUpdate;
    }
});

test("customer status updates exclude administrator accounts from the database query", async () => {
    const original = User.findOneAndUpdate;
    let query;
    User.findOneAndUpdate = (filter, update, options) => {
        query = { filter, update, options };
        return { select: async () => ({ _id: "user-1", role: "customer", status: "blocked" }) };
    };
    try {
        const res = makeResponse();
        await updateCustomerStatus({ params: { userId: "user-1" }, body: { status: "blocked" } }, res);
        assert.deepEqual(query.filter, { _id: "user-1", role: { $ne: "admin" } });
        assert.deepEqual(query.update, { $set: { status: "blocked" } });
        assert.equal(res.body.data.status, "blocked");
    } finally { User.findOneAndUpdate = original; }
});

test("admin payment listing excludes the payment signature from its selected fields", async () => {
    const originalFind = Booking.find;
    const originalCount = Booking.countDocuments;
    let selection = "";
    Booking.find = () => ({
        select(value) { selection = value; return this; },
        sort() { return this; },
        skip() { return this; },
        limit() { return this; },
        lean: async () => []
    });
    Booking.countDocuments = async () => 0;
    try {
        const res = makeResponse();
        await listPayments({ query: {} }, res);
        assert.equal(res.statusCode, 200);
        assert.doesNotMatch(selection, /paymentSignature/);
        assert.equal(res.body.success, true);
    } finally { Booking.find = originalFind; Booking.countDocuments = originalCount; }
});
