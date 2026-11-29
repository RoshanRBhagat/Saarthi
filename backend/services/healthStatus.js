function getHealthStatus(databaseReadyState, uploadStorageReady = true, storageDescription = "writable") {
    const ready = databaseReadyState === 1 && uploadStorageReady === true;
    return {
        httpStatus: ready ? 200 : 503,
        body: {
            success: ready,
            status: ready ? "ok" : "degraded",
            dependencies: {
                database: databaseReadyState === 1 ? "connected" : "unavailable",
                uploadStorage: uploadStorageReady ? storageDescription : "unavailable"
            }
        }
    };
}

module.exports = { getHealthStatus };
