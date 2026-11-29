const test = require("node:test");
const assert = require("node:assert/strict");
const { getCloudinaryConfig, createUploadSignature, uploadCarImage } = require("../services/cloudinaryStorage");

test("Cloudinary configuration is optional locally but rejects partial credentials", () => {
    assert.equal(getCloudinaryConfig({}), null);
    assert.deepEqual(getCloudinaryConfig({
        CLOUDINARY_CLOUD_NAME: "demo-cloud",
        CLOUDINARY_API_KEY: "12345",
        CLOUDINARY_API_SECRET: "secret"
    }), { cloudName: "demo-cloud", apiKey: "12345", apiSecret: "secret" });
    assert.throws(
        () => getCloudinaryConfig({ CLOUDINARY_CLOUD_NAME: "demo-cloud" }),
        /requires CLOUDINARY_CLOUD_NAME/
    );
});

test("Cloudinary upload signs its parameters and returns the secure image URL", async () => {
    const config = { cloudName: "demo-cloud", apiKey: "12345", apiSecret: "test-secret" };
    let capturedRequest;
    const url = await uploadCarImage({
        buffer: Buffer.from("image-bytes"),
        mimetype: "image/jpeg",
        originalname: "car.jpg"
    }, {
        config,
        fetchImplementation: async (requestUrl, requestOptions) => {
            capturedRequest = { requestUrl, requestOptions };
            return {
                ok: true,
                json: async () => ({ secure_url: "https://res.cloudinary.com/demo/image/upload/car.jpg" })
            };
        }
    });

    assert.equal(url, "https://res.cloudinary.com/demo/image/upload/car.jpg");
    assert.equal(capturedRequest.requestUrl, "https://api.cloudinary.com/v1_1/demo-cloud/image/upload");
    assert.equal(capturedRequest.requestOptions.method, "POST");
    const fields = capturedRequest.requestOptions.body;
    const timestamp = fields.get("timestamp");
    const folder = fields.get("folder");
    const publicId = fields.get("public_id");
    assert.equal(folder, "saarthi/cars");
    assert.match(publicId, /^car-/);
    assert.equal(fields.get("api_key"), "12345");
    assert.equal(fields.get("signature"), createUploadSignature({ folder, public_id: publicId, timestamp }, "test-secret"));
    assert.equal(fields.get("file").type, "image/jpeg");
});

test("Cloudinary upload reports provider errors without accepting a missing URL", async () => {
    await assert.rejects(
        uploadCarImage({ buffer: Buffer.from("x"), originalname: "car.png" }, {
            config: { cloudName: "demo", apiKey: "key", apiSecret: "secret" },
            fetchImplementation: async () => ({ ok: false, json: async () => ({ error: { message: "quota reached" } }) })
        }),
        /quota reached/
    );
});
