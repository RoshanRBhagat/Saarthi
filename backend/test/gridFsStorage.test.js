const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable, Writable } = require("node:stream");
const { ObjectId } = require("mongodb");
const {
    BUCKET_NAME,
    parseImageId,
    storeImageBuffer,
    findStoredImage,
    readStoredImageBuffer
} = require("../services/gridFsStorage");

function makeFakeBucket(fileId, bytes, metadata = {}) {
    let saved = Buffer.alloc(0);
    const file = {
        _id: fileId,
        length: bytes.length,
        metadata: { ...metadata, contentType: "image/jpeg" }
    };
    return {
        get savedBytes() { return saved; },
        openUploadStream(filename, options) {
            assert.equal(filename, "car.jpg");
            assert.equal(options.metadata.contentType, "image/jpeg");
            return Object.assign(new Writable({
                write(chunk, encoding, callback) {
                    saved = Buffer.concat([saved, chunk]);
                    callback();
                }
            }), { id: fileId });
        },
        find(filter) {
            assert.equal(String(filter._id), String(fileId));
            return { next: async () => file };
        },
        openDownloadStream(id) {
            assert.equal(String(id), String(fileId));
            return Readable.from([bytes]);
        }
    };
}

test("GridFS image IDs are validated as MongoDB ObjectIds", () => {
    const valid = new ObjectId();
    assert.equal(String(parseImageId(String(valid))), String(valid));
    assert.equal(parseImageId("not-an-object-id"), null);
});

test("GridFS stores, validates, and reads image data with its metadata", async () => {
    const fileId = new ObjectId();
    const bytes = Buffer.from("example-image-bytes");
    const metadata = { kind: "inspection", bookingId: "BOOK-1", phase: "pickup", angle: "front" };
    const bucket = makeFakeBucket(fileId, bytes, metadata);

    assert.equal(BUCKET_NAME, "saarthiImages");
    const storedId = await storeImageBuffer(bytes, {
        filename: "car.jpg",
        contentType: "image/jpeg",
        metadata
    }, { bucket });
    assert.equal(storedId, String(fileId));
    assert.deepEqual(bucket.savedBytes, bytes);

    const file = await findStoredImage(storedId, metadata, { bucket });
    assert.equal(file.contentType, "image/jpeg");
    assert.equal(await findStoredImage(storedId, { ...metadata, phase: "return" }, { bucket }), null);

    const read = await readStoredImageBuffer(storedId, metadata, { bucket });
    assert.equal(read.file.contentType, "image/jpeg");
    assert.deepEqual(read.buffer, bytes);
});

test("GridFS rejects empty data and non-image content types", async () => {
    await assert.rejects(storeImageBuffer(Buffer.alloc(0), {
        filename: "car.jpg",
        contentType: "image/jpeg"
    }, { bucket: {} }), /empty/);
    await assert.rejects(storeImageBuffer(Buffer.from("x"), {
        filename: "payload.bin",
        contentType: "application/octet-stream"
    }, { bucket: {} }), /Unsupported image content type/);
});
