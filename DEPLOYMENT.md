# Saarthi deployment handoff

## Current demo deployment

- **Render:** the free Docker web service serves both the frontend and Express API at `https://saarthi-ehtn.onrender.com`. The service is set to manual deploys and can sleep when idle.
- **MongoDB Atlas:** the Atlas free cluster holds Saarthi's records and, after the GridFS change is deployed, all newly uploaded host-car and booking-inspection photos.
- **Netlify:** optional. Saarthi does not need Netlify for the current demo because Render serves the frontend and API from one origin.
- **Payments:** Razorpay Test Mode only.

The live Render health endpoint was verified as healthy with MongoDB connected and upload storage writable. The current GitHub change adds GridFS storage for new uploaded car and inspection images. The existing Render service has auto-deploy disabled, so this change must be manually deployed after it is pushed. Production defaults to MongoDB image storage; local development defaults to filesystem storage.

## Storage details and limits

- GridFS stores binary data in the `saarthiImages.files` and `saarthiImages.chunks` collections in the Saarthi database. Saarthi documents store GridFS references.
- Existing photos already saved as filesystem paths continue to use the legacy filesystem reader. Files that disappeared from Render cannot be recovered from their MongoDB paths; re-upload original photo files when needed.
- Atlas free clusters have a hard 512 MB storage cap including all databases and indexes. The latest Atlas screenshot showed the `saarthi` database using about 193 KB after the sample dataset was removed. Monitor Atlas storage as photos accumulate; uploads will fail if the cluster reaches its limit.
- Static images shipped in the frontend remain in the frontend repository. This GridFS path covers host car photos and booking inspection photos uploaded through the app.
- Render's free filesystem is temporary. With MongoDB image storage enabled, uploaded images do not rely on that filesystem. Older filesystem images and any other app-generated local files are not made persistent by GridFS.

## Render configuration

The current service needs the following environment variables:

- `NODE_ENV=production`
- `MONGODB_URI`: Atlas connection string for the `saarthi` database, using the dedicated Saarthi database user
- `JWT_SECRET`: long, unique secret
- `IMAGE_STORAGE_PROVIDER=mongodb` (the app defaults to MongoDB storage in production)
- `TRUST_PROXY_HOPS=2`
- `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`: Razorpay Test Mode only
- `RAZORPAY_WEBHOOK_SECRET`: a separate webhook secret if webhooks are configured
- `GEMINI_API_KEY`: needed for Gemini features; check provider quotas and billing settings

Keep all credentials in Render's environment settings. Never commit `.env` files or share credential values in screenshots or chat. Atlas Network Access must include the outbound CIDR ranges listed in the Render service's **Connect → Outbound** panel.

## Verification still needed

The public frontend and `/api/health` endpoint were confirmed. The app's full customer, host, driver, booking, photo, AI, and Razorpay Test Mode workflows still need end-to-end verification on the deployed site. Use demo accounts and test data. Free Render instances can have a cold-start delay; do not use the setup for production customers or live payments.

After a GitHub push, manually deploy the latest commit in Render because auto-deploy is off. Visit `https://saarthi-ehtn.onrender.com/api/health` to confirm the API is healthy. The health JSON should report database `connected` and upload storage `mongodb` once the GridFS version is deployed.

Netlify is optional and not required for the current demo. If it is used later, `netlify.toml` proxies `/api/*` to the Render service. Keep the Netlify site private unless you separately decide to publish it.
