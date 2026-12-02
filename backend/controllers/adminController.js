const User = require("../models/User");
const Car = require("../models/Car");
const Booking = require("../models/Booking");
const Driver = require("../models/Driver");
const AdminActivity = require("../models/AdminActivity");
const mongoose = require("mongoose");

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const BOOKING_FIELDS = "bookingId carId userId customerName customerEmail customerPhone pickupDate returnDate totalDays dailyPrice subtotalAmount discountAmount couponCode totalAmount status paymentStatus paymentId paymentOrderId paidAt refundStatus refundReason refundRequestedAt refundedAmountPaise pickupStatus returnStatus driverRequired driverId createdAt updatedAt";

function getPage(query) {
    const requestedPage = Number(query.page);
    const requestedLimit = Number(query.limit);
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 1_000_000) : 1;
    const limit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? Math.min(MAX_PAGE_SIZE, requestedLimit) : DEFAULT_PAGE_SIZE;
    return { page, limit, skip: (page - 1) * limit };
}

function dateFilter(query, field = "createdAt") {
    const filter = {};
    const { from, to } = query;
    const validDateOnly = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
    if ((from && !validDateOnly(from)) || (to && !validDateOnly(to))) return { filter, error: "Dates must use YYYY-MM-DD format." };
    if (from || to) {
        const range = {};
        if (from) range.$gte = new Date(`${from}T00:00:00.000Z`);
        if (to) {
            const endExclusive = new Date(`${to}T00:00:00.000Z`);
            endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
            range.$lt = endExclusive;
        }
        if (from && to && range.$gte >= range.$lt) return { filter, error: "The start date must be on or before the end date." };
        filter[field] = range;
    }
    return { filter };
}

function respondDateError(res, dateResult) {
    return dateResult.error ? res.status(400).json({ success: false, message: dateResult.error }) : null;
}

function respondError(res, error, message) {
    console.error(`Admin request failed: ${error.message}`);
    return res.status(500).json({ success: false, message });
}

async function getOverview(req, res) {
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
        const [users, cars, bookings, payments, drivers, recentBookings, recentUsers] = await Promise.all([
            User.countDocuments({ role: { $ne: "admin" } }),
            Car.countDocuments(),
            Booking.countDocuments(),
            Booking.aggregate([
                {
                    $group: {
                        _id: "$paymentStatus",
                        count: { $sum: 1 },
                        revenue: {
                            $sum: {
                                $cond: [
                                    { $in: ["$paymentStatus", ["paid", "partially_refunded", "refunded"]] },
                                    { $subtract: ["$totalAmount", { $divide: [{ $ifNull: ["$refundedAmountPaise", 0] }, 100] }] },
                                    0
                                ]
                            }
                        }
                    }
                }
            ]),
            Driver.countDocuments(),
            Booking.find().select("bookingId customerName carId status paymentStatus totalAmount createdAt").sort({ createdAt: -1 }).limit(8).lean(),
            User.find({ role: { $ne: "admin" } }).select("name email role createdAt").sort({ createdAt: -1 }).limit(5).lean()
        ]);
        const [carStatuses, bookingStatuses, monthRevenue] = await Promise.all([
            Car.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
            Booking.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
            Booking.aggregate([
                { $match: { paymentStatus: { $in: ["paid", "partially_refunded", "refunded"] }, paidAt: { $gte: monthStart } } },
                {
                    $group: {
                        _id: null,
                        amount: {
                            $sum: { $subtract: ["$totalAmount", { $divide: [{ $ifNull: ["$refundedAmountPaise", 0] }, 100] }] }
                        }
                    }
                }
            ])
        ]);
        const trendStart = new Date();
        // The dashboard renders seven daily buckets, including today.
        trendStart.setUTCDate(trendStart.getUTCDate() - 6);
        trendStart.setUTCHours(0, 0, 0, 0);
        const [bookingTrend, revenueTrend] = await Promise.all([
            Booking.aggregate([
                { $match: { createdAt: { $gte: trendStart } } },
                { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
                { $sort: { _id: 1 } }
            ]),
            Booking.aggregate([
                { $match: { paidAt: { $gte: trendStart }, paymentStatus: { $in: ["paid", "partially_refunded", "refunded"] } } },
                { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$paidAt" } }, amount: { $sum: { $subtract: ["$totalAmount", { $divide: [{ $ifNull: ["$refundedAmountPaise", 0] }, 100] }] } } } },
                { $sort: { _id: 1 } }
            ])
        ]);
        const statusMap = rows => Object.fromEntries(rows.map(row => [row._id || "unknown", row.count]));
        return res.json({ success: true, data: {
            totals: { users, cars, bookings, drivers, revenue: payments.reduce((sum, row) => sum + row.revenue, 0), monthRevenue: monthRevenue[0]?.amount || 0 },
            paymentStatuses: statusMap(payments), carStatuses: statusMap(carStatuses), bookingStatuses: statusMap(bookingStatuses),
            recentBookings, recentUsers,
            trends: { bookings: bookingTrend, revenue: revenueTrend }
        } });
    } catch (error) { return respondError(res, error, "Unable to load admin overview."); }
}

async function listCars(req, res) {
    try {
        const { page, limit, skip } = getPage(req.query);
        const dateResult = dateFilter(req.query);
        if (respondDateError(res, dateResult)) return;
        const filter = { ...dateResult.filter };
        if (["available", "unavailable", "archived"].includes(req.query.status)) filter.status = req.query.status;
        if (["hatchback", "sedan", "suv", "muv", "luxury", "ev"].includes(req.query.category)) filter.category = req.query.category;
        if (req.query.q) {
            const q = String(req.query.q).trim().slice(0, 80);
            filter.$or = ["carId", "make", "model", "city", "state"].map(field => ({ [field]: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }));
        }
        const [data, total] = await Promise.all([
            Car.find(filter).select("-handoverInstructions").populate("ownerId", "name email phone").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
            Car.countDocuments(filter)
        ]);
        return res.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
    } catch (error) { return respondError(res, error, "Unable to load vehicles."); }
}

async function updateCar(req, res) {
    try {
        const updates = {};
        if (req.body.status !== undefined) {
            if (!["available", "unavailable", "archived"].includes(req.body.status)) return res.status(400).json({ success: false, message: "Choose an available, unavailable, or archived status." });
            if (req.body.status === "available") {
                const car = await Car.findOne({ carId: req.params.carId }).select("carId").lean();
                if (!car) return res.status(404).json({ success: false, message: "Vehicle not found." });
                const conflict = await Booking.exists({
                    carId: car.carId,
                    status: "confirmed",
                    $or: [
                        { returnDate: { $gte: new Date() } },
                        { pickupStatus: "confirmed", returnStatus: { $ne: "confirmed" } }
                    ]
                });
                if (conflict) return res.status(409).json({ success: false, message: "This vehicle has a confirmed current or future booking, so it cannot be marked available." });
            }
            updates.status = req.body.status;
        }
        if (req.body.dailyPrice !== undefined) {
            const price = Number(req.body.dailyPrice);
            if (!Number.isFinite(price) || price <= 0 || price > 1_000_000) return res.status(400).json({ success: false, message: "Enter a valid daily price." });
            updates.dailyPrice = price;
        }
        if (!Object.keys(updates).length) return res.status(400).json({ success: false, message: "No supported vehicle changes were provided." });
        const car = await Car.findOneAndUpdate({ carId: req.params.carId }, { $set: updates }, { new: true, runValidators: true }).select("-handoverInstructions").populate("ownerId", "name email phone");
        if (!car) return res.status(404).json({ success: false, message: "Vehicle not found." });
        return res.json({ success: true, data: car });
    } catch (error) { return respondError(res, error, "Unable to update vehicle."); }
}

async function listCustomers(req, res) {
    try {
        const { page, limit, skip } = getPage(req.query);
        const dateResult = dateFilter(req.query);
        if (respondDateError(res, dateResult)) return;
        const filter = { role: { $ne: "admin" }, ...dateResult.filter };
        if (["active", "blocked"].includes(req.query.status)) filter.status = req.query.status;
        if (req.query.q) {
            const q = String(req.query.q).trim().slice(0, 80);
            const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            filter.$or = ["name", "email", "phone"].map(field => ({ [field]: { $regex: escaped, $options: "i" } }));
        }
        const [data, total] = await Promise.all([
            User.find(filter).select("name email phone role status createdAt").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
            User.countDocuments(filter)
        ]);
        return res.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
    } catch (error) { return respondError(res, error, "Unable to load customers."); }
}

async function updateCustomerStatus(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.userId)) return res.status(400).json({ success: false, message: "A valid account ID is required." });
        const { status } = req.body || {};
        if (!(["active", "blocked"].includes(status))) return res.status(400).json({ success: false, message: "Status must be active or blocked." });
        const user = await User.findOneAndUpdate({ _id: req.params.userId, role: { $ne: "admin" } }, { $set: { status } }, { new: true, runValidators: true }).select("name email phone role status createdAt");
        if (!user) return res.status(404).json({ success: false, message: "Account not found." });
        return res.json({ success: true, data: user });
    } catch (error) { return respondError(res, error, "Unable to update customer status."); }
}

async function listBookings(req, res) {
    try {
        const { page, limit, skip } = getPage(req.query);
        const dateResult = dateFilter(req.query, "pickupDate");
        if (respondDateError(res, dateResult)) return;
        const filter = { ...dateResult.filter };
        if (["pending", "confirmed", "cancelled", "completed"].includes(req.query.status)) filter.status = req.query.status;
        if (["pending", "paid", "failed", "refunded", "partially_refunded"].includes(req.query.paymentStatus)) filter.paymentStatus = req.query.paymentStatus;
        if (req.query.q) {
            const q = String(req.query.q).trim().slice(0, 80);
            const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            filter.$or = ["bookingId", "carId", "customerName", "customerEmail", "customerPhone"].map(field => ({ [field]: { $regex: escaped, $options: "i" } }));
        }
        const [data, total] = await Promise.all([
            Booking.find(filter).select(BOOKING_FIELDS).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
            Booking.countDocuments(filter)
        ]);
        return res.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
    } catch (error) { return respondError(res, error, "Unable to load bookings."); }
}

async function listPayments(req, res) {
    try {
        const { page, limit, skip } = getPage(req.query);
        const dateResult = dateFilter(req.query, "paidAt");
        if (respondDateError(res, dateResult)) return;
        const filter = { ...dateResult.filter };
        if (["pending", "paid", "failed", "refunded", "partially_refunded"].includes(req.query.status)) filter.paymentStatus = req.query.status;
        if (req.query.q) {
            const q = String(req.query.q).trim().slice(0, 80);
            const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            filter.$or = ["bookingId", "customerName", "customerEmail", "customerPhone", "paymentId", "paymentOrderId"].map(field => ({ [field]: { $regex: escaped, $options: "i" } }));
        }
        const [data, total] = await Promise.all([
            Booking.find(filter).select(BOOKING_FIELDS).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
            Booking.countDocuments(filter)
        ]);
        return res.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
    } catch (error) { return respondError(res, error, "Unable to load payment records."); }
}

async function listAvailability(req, res) {
    try {
        const { from, to } = req.query;
        const range = dateFilter({ from, to }, "pickupDate");
        if (respondDateError(res, range)) return;
        if (!from || !to) return res.status(400).json({ success: false, message: "Choose a start and end date for availability." });
        const rangeDays = (range.filter.pickupDate.$lt - range.filter.pickupDate.$gte) / 86_400_000 - 1;
        if (rangeDays > 366) return res.status(400).json({ success: false, message: "Availability ranges cannot exceed 366 days." });
        const bookings = await Booking.find({
            status: "confirmed",
            pickupDate: { $lt: range.filter.pickupDate.$lt },
            returnDate: { $gte: range.filter.pickupDate.$gte }
        }).select("bookingId carId customerName pickupDate returnDate status pickupStatus returnStatus").sort({ pickupDate: 1 }).lean();
        const carIds = [...new Set(bookings.map(row => row.carId))];
        const cars = carIds.length ? await Car.find({ carId: { $in: carIds } }).select("carId make model city status").lean() : [];
        const carMap = new Map(cars.map(car => [car.carId, car]));
        return res.json({ success: true, data: bookings.map(row => ({ ...row, car: carMap.get(row.carId) || null })) });
    } catch (error) { return respondError(res, error, "Unable to load vehicle availability."); }
}

async function listActivity(req, res) {
    try {
        const { page, limit, skip } = getPage(req.query);
        const [data, total] = await Promise.all([
            AdminActivity.find().populate("adminId", "name email").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
            AdminActivity.countDocuments()
        ]);
        return res.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
    } catch (error) { return respondError(res, error, "Unable to load the admin activity log."); }
}

module.exports = { getOverview, listCars, updateCar, listCustomers, updateCustomerStatus, listBookings, listPayments, listAvailability, listActivity, dateFilter };
