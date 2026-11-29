const crypto = require("crypto");

function getCloudinaryConfig(environment = process.env) {
    const config = {
        cloudName: String(environment.CLOUDINARY_CLOUD_NAME || "").trim(),
        apiKey: String(environment.CLOUDINARY_API_KEY || "").trim(),
        apiSecret: String(environment.CLOUDINARY_API_SECRET || "").trim()
    };
    const configuredCount = Object.values(config).filter(Boolean).length;

    if (configuredCount > 0 && configuredCount < 3) {
        throw new Error("Cloudinary storage requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.");
    }

    return configuredCount === 3 ? config : null;
}

function createUploadSignature(parameters, apiSecret) {
    const parameterString = Object.keys(parameters)
        .filter(key => parameters[key] !== undefined && parameters[key] !== null && parameters[key] !== "")
        .sort()
        .map(key => `${key}=${parameters[key]}`)
        .join("&");

    return crypto.createHash("sha1").update(`${parameterString}${apiSecret}`).digest("hex");
}

async function uploadCarImage(file, options = {}) {
    const config = options.config || getCloudinaryConfig();
    const fetchImplementation = options.fetchImplementation || fetch;
    if (!config) throw new Error("Cloudinary storage is not configured.");
    if (!file?.buffer || !Buffer.isBuffer(file.buffer)) throw new Error("Car image upload is missing its file data.");

    const parameters = {
        folder: "saarthi/cars",
        public_id: `car-${crypto.randomUUID()}`,
        timestamp: Math.floor(Date.now() / 1000)
    };
    const form = new FormData();
    form.set("file", new Blob([file.buffer], { type: file.mimetype || "application/octet-stream" }), file.originalname || "car-image");
    form.set("api_key", config.apiKey);
    for (const [key, value] of Object.entries(parameters)) form.set(key, String(value));
    form.set("signature", createUploadSignature(parameters, config.apiSecret));

    const response = await fetchImplementation(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`,
        { method: "POST", body: form }
    );
    let result;
    try {
        result = await response.json();
    } catch {
        throw new Error("Cloudinary returned an unreadable upload response.");
    }
    if (!response.ok || !result?.secure_url) {
        const providerMessage = String(result?.error?.message || "").slice(0, 300);
        throw new Error(providerMessage ? `Cloudinary image upload failed: ${providerMessage}` : "Cloudinary image upload failed.");
    }

    return result.secure_url;
}

module.exports = { getCloudinaryConfig, createUploadSignature, uploadCarImage };
