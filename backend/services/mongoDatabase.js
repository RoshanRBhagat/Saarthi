"use strict";

const DEFAULT_DATABASE_NAME = "saarthi";

function getMongoDatabaseName(uri = process.env.MONGODB_URI, configuredName = process.env.MONGODB_DB_NAME) {
    const explicitName = typeof configuredName === "string" ? configuredName.trim() : "";
    if (explicitName) return explicitName;

    if (typeof uri === "string" && uri.trim()) {
        try {
            const path = new URL(uri).pathname.replace(/^\/+/, "").split("/")[0];
            if (path) return decodeURIComponent(path);
        } catch {
            // Keep the project's known database as the fallback for an invalid or pathless URI.
        }
    }

    return DEFAULT_DATABASE_NAME;
}

function getMongoConnectionOptions(uri, configuredName) {
    return { dbName: getMongoDatabaseName(uri, configuredName) };
}

module.exports = { DEFAULT_DATABASE_NAME, getMongoDatabaseName, getMongoConnectionOptions };
