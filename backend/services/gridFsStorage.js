const mongoose = require("mongoose");
const { GridFSBucket, ObjectId } = require("mongodb");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");

const BUCKET_NAME = "saarthiImages";
const IMAGE_CONTENT_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function getImageStorageProvider(environment = process.env) {
    const defaultProvider = environment.NODE_ENV === "production" ? "mongodb" : "filesystem";
    return String(environment.IMAGE_STORAGE_PROVIDER || defaultProvider).trim().toLowerCase();
}

function isGridFsStorageEnabled(environment = process.env) {
    return getImageStorageProvider(environment) === "mongodb";
}

function getBucket() {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
        throw new Error("MongoDB must be connected before storing image files.");
    }
    return new GridFSBucket(mongoose.connection.db, { bucketName: BUCKET_NAME });
}

function parseImageId(imageId) {
    const value = String(imageId || "");
    return /^[a-f\d]{24}$/i.test(value) ? new ObjectId(value) : null;
}

async function storeImageBuffer(buffer, { filename, contentType, metadata = {} }, options = {}) {
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error("Image data is empty.");
    if (!IMAGE_CONTENT_TYPES.has(String(contentType || "").toLowerCase())) {
        throw new Error("Unsupported image content type.");
    }

    const bucket = options.bucket || getBucket();
    const uploadStream = bucket.openUploadStream(String(filename || "image"), {
        metadata: { ...metadata, contentType }
    });
    await pipeline(Readable.from(buffer), uploadStream);
    return String(uploadStream.id);
}

async function findStoredImage(imageId, expectedMetadata = {}, options = {}) {
    const objectId = parseImageId(imageId);
    if (!objectId) return null;
    const bucket = options.bucket || getBucket();
    const file = await bucket.find({ _id: objectId }).next();
    const contentType = String(file?.metadata?.contentType || file?.contentType || "").toLowerCase();
    if (!file || !IMAGE_CONTENT_TYPES.has(contentType)) return null;
    for (const [key, value] of Object.entries(expectedMetadata)) {
        if (file.metadata?.[key] !== value) return null;
    }
    return { ...file, contentType };
}

async function openStoredImageStream(imageId, expectedMetadata = {}, options = {}) {
    const bucket = options.bucket || getBucket();
    const file = await findStoredImage(imageId, expectedMetadata, { bucket });
    if (!file) return null;
    return { file, stream: bucket.openDownloadStream(file._id) };
}

async function readStoredImageBuffer(imageId, expectedMetadata = {}, options = {}) {
    const stored = await openStoredImageStream(imageId, expectedMetadata, options);
    if (!stored) return null;
    const chunks = [];
    for await (const chunk of stored.stream) chunks.push(chunk);
    return { file: stored.file, buffer: Buffer.concat(chunks) };
}

async function deleteStoredImage(imageId, options = {}) {
    const objectId = parseImageId(imageId);
    if (!objectId) return false;
    const bucket = options.bucket || getBucket();
    try {
        await bucket.delete(objectId);
        return true;
    } catch (error) {
        if (error.code === "ENOENT") return false;
        throw error;
    }
}

module.exports = {
    BUCKET_NAME,
    IMAGE_CONTENT_TYPES,
    getImageStorageProvider,
    isGridFsStorageEnabled,
    getBucket,
    parseImageId,
    storeImageBuffer,
    findStoredImage,
    openStoredImageStream,
    readStoredImageBuffer,
    deleteStoredImage
};
