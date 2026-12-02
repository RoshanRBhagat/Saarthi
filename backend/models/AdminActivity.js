const mongoose = require("mongoose");

const adminActivitySchema = new mongoose.Schema({
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    action: { type: String, required: true, maxlength: 120 },
    method: { type: String, required: true, maxlength: 10 },
    path: { type: String, required: true, maxlength: 200 },
    statusCode: { type: Number, required: true },
    createdAt: { type: Date, default: Date.now, index: true }
});

module.exports = mongoose.model("AdminActivity", adminActivitySchema);
