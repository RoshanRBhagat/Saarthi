"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getMongoDatabaseName, getMongoConnectionOptions } = require("../services/mongoDatabase");

test("a pathless Atlas URI uses the Saarthi database instead of MongoDB's test default", () => {
    const uri = "mongodb+srv://user:password@cluster.example.mongodb.net/?retryWrites=true";
    assert.equal(getMongoDatabaseName(uri, ""), "saarthi");
    assert.deepEqual(getMongoConnectionOptions(uri, ""), { dbName: "saarthi" });
});

test("an explicit database path in the Mongo URI is preserved", () => {
    const uri = "mongodb+srv://user:password@cluster.example.mongodb.net/saarthi_driver_test?retryWrites=true";
    assert.equal(getMongoDatabaseName(uri, ""), "saarthi_driver_test");
});

test("MONGODB_DB_NAME can explicitly select the database", () => {
    const uri = "mongodb+srv://user:password@cluster.example.mongodb.net/another-db";
    assert.equal(getMongoDatabaseName(uri, "saarthi"), "saarthi");
});
