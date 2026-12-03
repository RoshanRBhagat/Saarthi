const mongoose = require("mongoose");

const payoutBankDetailsSchema = new mongoose.Schema({
    holderName: { type: String, trim: true, maxlength: 100 },
    bankName: { type: String, trim: true, maxlength: 100 },
    accountNumberEncrypted: { type: String, select: false },
    ifsc: { type: String, trim: true, uppercase: true, maxlength: 11 }
}, { _id: false });


/* =========================================================
   USER SCHEMA
========================================================= */

const userSchema =
    new mongoose.Schema(

        {

            /* ---------------------------------------------
               FULL NAME
            --------------------------------------------- */

            name: {

                type: String,

                required: true,

                trim: true

            },


            /* ---------------------------------------------
               EMAIL
            --------------------------------------------- */

            email: {

                type: String,

                required: true,

                unique: true,

                trim: true,

                lowercase: true

            },


            /* ---------------------------------------------
               PHONE
            --------------------------------------------- */

            phone: {

                type: String,

                required: true,

                unique: true,

                trim: true

            },


            /* ---------------------------------------------
               PASSWORD
               
               Stored as a bcrypt hash, never plain text.
            --------------------------------------------- */

            password: {

                type: String,

                required: true,

                minlength: 6,

                select: false

            },


            /* ---------------------------------------------
               USER ROLE
            --------------------------------------------- */

            role: {

                type: String,

                enum: [
                    "customer",
                    "host",
                    "driver",
                    "admin"
                ],

                default: "customer"

            },


            /* ---------------------------------------------
               ACCOUNT STATUS
            --------------------------------------------- */

            status: {

                type: String,

                enum: [
                    "active",
                    "blocked"
                ],

                default: "active"

            },

            payoutBankDetails: {
                type: payoutBankDetailsSchema,
                default: undefined
            }

        },

        {

            timestamps: true

        }

    );


/* =========================================================
   EXPORT
========================================================= */

module.exports =
    mongoose.model(
        "User",
        userSchema
    );
