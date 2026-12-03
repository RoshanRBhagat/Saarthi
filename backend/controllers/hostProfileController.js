const crypto = require("crypto");
const User = require("../models/User");

function getBankEncryptionKey() {
    // Use a dedicated subkey derived from the stable JWT secret so no extra
    // deployment variable is needed. Keep JWT_SECRET stable while payout data exists.
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error("Bank details encryption is not configured.");
    return Buffer.from(crypto.hkdfSync("sha256", secret, "saarthi-host-bank-v1", "bank-account-number", 32));
}

function encryptAccountNumber(accountNumber) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", getBankEncryptionKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(accountNumber, "utf8"), cipher.final()]);
    return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

function decryptAccountNumber(value) {
    const [version, encodedIv, encodedTag, encodedCiphertext] = String(value || "").split(".");
    if (version !== "v1" || !encodedIv || !encodedTag || !encodedCiphertext) throw new Error("Stored bank details cannot be read.");
    const decipher = crypto.createDecipheriv("aes-256-gcm", getBankEncryptionKey(), Buffer.from(encodedIv, "base64url"));
    decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(encodedCiphertext, "base64url")), decipher.final()]).toString("utf8");
}

function serializeProfile(user) {
    const bank = user.payoutBankDetails;
    let accountLast4 = "";
    if (bank?.accountNumberEncrypted) {
        try {
            accountLast4 = decryptAccountNumber(bank.accountNumberEncrypted).slice(-4);
        } catch (error) {
            console.error("Unable to read encrypted host payout details:", error.message);
        }
    }

    return {
        name: user.name || "",
        email: user.email || "",
        phone: user.phone || "",
        bankDetails: {
            holderName: bank?.holderName || "",
            bankName: bank?.bankName || "",
            ifsc: bank?.ifsc || "",
            accountLast4,
            configured: Boolean(bank?.accountNumberEncrypted && accountLast4)
        }
    };
}

async function getPayoutProfile(req, res) {
    try {
        const user = await User.findById(req.user._id).select("+payoutBankDetails.accountNumberEncrypted");
        if (!user) return res.status(404).json({ success: false, message: "Account not found." });
        return res.json({ success: true, data: serializeProfile(user) });
    } catch (error) {
        console.error("Unable to load payout profile:", error.message);
        return res.status(500).json({ success: false, message: "Unable to load account profile." });
    }
}

async function updatePayoutProfile(req, res) {
    try {
        const name = String(req.body.name || "").trim();
        const phone = String(req.body.phone || "").trim();
        if (name.length < 2 || name.length > 80 || !/^[0-9]{10}$/.test(phone)) {
            return res.status(400).json({ success: false, message: "Enter a name between 2 and 80 characters and a valid 10-digit phone number." });
        }

        const phoneOwner = await User.findOne({ phone, _id: { $ne: req.user._id } }).select("_id").lean();
        if (phoneOwner) return res.status(409).json({ success: false, message: "That phone number is already associated with another account." });

        const user = await User.findById(req.user._id).select("+payoutBankDetails.accountNumberEncrypted");
        if (!user) return res.status(404).json({ success: false, message: "Account not found." });

        user.name = name;
        user.phone = phone;

        const bankInput = req.body.bankDetails && typeof req.body.bankDetails === "object" ? req.body.bankDetails : {};
        const holderName = String(bankInput.holderName || "").trim();
        const bankName = String(bankInput.bankName || "").trim();
        const accountNumber = String(bankInput.accountNumber || "").replace(/\s+/g, "");
        const ifsc = String(bankInput.ifsc || "").trim().toUpperCase();
        const hasBankInput = Boolean(holderName || bankName || accountNumber || ifsc);

        if (hasBankInput) {
            if (holderName.length < 2 || holderName.length > 100 || bankName.length < 2 || bankName.length > 100 || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
                return res.status(400).json({ success: false, message: "Enter the account holder, bank name, and a valid 11-character IFSC code." });
            }
            if (accountNumber && !/^\d{9,18}$/.test(accountNumber)) {
                return res.status(400).json({ success: false, message: "Account number must contain 9 to 18 digits." });
            }
            if (!accountNumber && !user.payoutBankDetails?.accountNumberEncrypted) {
                return res.status(400).json({ success: false, message: "Enter the bank account number to save payout details." });
            }

            user.payoutBankDetails = {
                holderName,
                bankName,
                ifsc,
                accountNumberEncrypted: accountNumber
                    ? encryptAccountNumber(accountNumber)
                    : user.payoutBankDetails.accountNumberEncrypted
            };
        }

        await user.save();
        return res.json({ success: true, message: "Profile saved.", data: serializeProfile(user) });
    } catch (error) {
        if (error.code === 11000 && error.keyPattern?.phone) {
            return res.status(409).json({ success: false, message: "That phone number is already associated with another account." });
        }
        console.error("Unable to update payout profile:", error.message);
        return res.status(500).json({ success: false, message: "Unable to save account profile." });
    }
}

module.exports = { getPayoutProfile, updatePayoutProfile };
