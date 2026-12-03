# Saarthi Smart Car Rental — Project Guide

## Welcome

Saarthi is a web application for finding and renting cars, hosting a car for rent, and arranging a driver when one is needed. It also includes trip-planning and vehicle-damage tools, plus an administrator area for managing the platform.

This guide is for teammates who are new to the project. It explains what people can do in Saarthi, how the application works, where its data lives, and how to get oriented in the code.

## The project in one minute

- **Frontend:** regular HTML, CSS, and browser JavaScript pages.
- **Backend:** a Node.js and Express server. It serves the website and provides the API used by its pages.
- **Database:** MongoDB Atlas, accessed through Mongoose.
- **Payments:** Razorpay. The current demo is configured for Razorpay Test Mode; it is not a live-payment service.
- **AI features:** Gemini is used for trip-planning and vehicle-damage analysis, subject to API configuration and provider limits.
- **Demo hosting:** Render serves the frontend and backend from the same site. Netlify is optional for the current setup.

The browser sends requests to the backend; the backend checks the request and reads or updates MongoDB. Secrets such as database credentials and API keys belong in environment settings, never in frontend code or Git.

## Who uses Saarthi?

### Customers

Customers can browse cars, view a car’s details, make a booking, complete the payment flow, and see their bookings. They can use the trip planner to get help finding cars for an itinerary. Booking inspection pages support the vehicle handover process.

Main pages include:

- `frontend/index.html` — home page and car-search entry point
- `frontend/cars.html` — car listings and filters
- `frontend/car-details.html` — one car’s information and booking options
- `frontend/auth.html` — registration and sign-in
- `frontend/bookings.html` — the customer’s bookings
- `frontend/booking-success.html` — booking and payment next steps
- `frontend/booking-inspection.html` — pickup/return inspection workflow
- `frontend/ai-trip-planner.html` — AI-assisted trip planning

### Hosts

Hosts list cars, maintain their vehicles, and manage booking-related work for their own cars. They use the host pages and dashboard to submit a listing, update supported vehicle details, review bookings, and coordinate drivers where applicable.

Main pages include `frontend/host-login.html` (dedicated host sign-in), `frontend/host.html` (vehicle listing), `frontend/host-dashboard.html`, and `frontend/edit-vehicle.html`. New host accounts use the existing registration page with the Host role selected.

### Drivers

Drivers apply through the app, have their profile and license reviewed, and use the driver portal to view assignments and complete the inspection steps required for an assigned trip. A driver must be active and have a valid license to perform restricted driver actions.

Main page: `frontend/driver.html`.

### Administrators

The admin area is for platform operations. It uses the existing account’s administrator role; there is no public admin registration page. The admin login page is `frontend/admin-login.html`; after successful sign-in, it opens `frontend/admin.html`.

The dashboard uses real application data and includes:

- platform totals and booking/revenue trends
- fleet search, listing details/photos, and supported price or availability updates
- bookings, booking status actions, and a confirmed-rental calendar
- account search and active/blocked status controls
- driver application review through the driver workflow
- payment records and the existing Razorpay refund-review workflow
- filtered CSV reports and an admin activity log

Admin APIs are protected by backend authentication and role checks. Hiding the dashboard in the browser is not the security boundary; the server enforces access.

## How a typical booking works

1. A customer searches for cars and opens a listing.
2. The customer chooses travel dates and submits a booking request.
3. The backend validates the dates, price, vehicle availability, and any coupon, then creates the booking and reserves the vehicle dates.
4. The customer completes payment through Razorpay. The backend verifies payment results and records payment status.
5. The customer and host can view the booking and complete the relevant pickup/return inspection workflow.
6. If a paid booking is cancelled, it follows the refund-review process. The app does not silently treat a paid cancellation as an already completed refund.
7. Where a driver is requested, an eligible driver can be assigned, and the driver’s dates are reserved to avoid overlapping assignments.

The backend is responsible for important decisions such as price calculations, booking validation, payment verification, role checks, and availability conflicts. The frontend gathers input and displays the results; it should not be treated as authoritative for those rules.

## Where information is stored

The main MongoDB database is named `saarthi`. Its collections include:

- `users` — account profile, role, and status. Passwords are stored as bcrypt hashes, not readable passwords.
- `cars` — host vehicle listings and their display information.
- `bookings` — rental, payment, cancellation, refund, and inspection state.
- `drivers` — driver application/profile and review status.
- `carreservations` and `driverreservations` — date reservations that protect against conflicting rentals and assignments.
- `razorpaywebhookevents` — processed webhook event records.
- `adminactivities` — records important administrator mutations.

Car and inspection photos uploaded through the app are configured for MongoDB GridFS in the deployed production setup. GridFS stores file chunks and metadata in the `saarthiImages.files` and `saarthiImages.chunks` collections; application records keep references to the images. Static sample images included with the website remain ordinary frontend files. Local development may use filesystem uploads depending on its environment configuration.

MongoDB Atlas’s free cluster has a storage limit. Photos count toward that limit, so the team should monitor Atlas usage and remove unneeded test uploads. A large Google Drive allowance does not automatically increase Atlas capacity or serve as the app’s configured photo store.

## Important project folders

```text
backend/
  server.js                 Express server, middleware, and API mounting
  routes/                   API route definitions and access rules
  controllers/              Request handlers and application behavior
  models/                   Mongoose schemas for MongoDB collections
  services/                 Booking, payment, driver, AI, and storage rules
  middleware/               Authentication, uploads, rate limits, and security
  scripts/                  Admin promotion and operational helper scripts
  test/                     Automated Node.js test suite

frontend/
  *.html                    Main website pages, including admin pages
  css/                      Page styling and responsive rules
  js/pages/                 JavaScript behavior for individual pages
  js/core/                  Shared authentication and navigation behavior
```

The most useful backend entry points are `backend/server.js`, `backend/routes/`, `backend/controllers/`, `backend/models/`, and `backend/services/`. When changing a workflow, trace it through all relevant layers instead of only editing the page that displays it.

## Local development

You need Node.js and the project’s environment configuration. From PowerShell:

```powershell
cd C:\Users\bhaga\Saarthi
npm install
cd backend
npm install
npm run dev
```

The backend loads its local environment from `backend/.env`. That file is private and must not be committed. Configure the appropriate MongoDB Atlas URI/database and any feature keys needed for the work. Never copy secrets into chat, screenshots, source files, or this guide. Check that the local backend is pointed at the intended database before creating or editing records.

The server’s port is controlled by the environment; the current local setup has used port `5000`. Open the page served by that backend, for example `http://localhost:5000/index.html`. The admin sign-in page is `http://localhost:5000/admin-login.html` when the backend is running locally.

Run the project checks from the repository root:

```powershell
npm test
```

The root test script runs the backend’s Node.js test suite. Tests cover areas such as booking rules, authentication, driver reservations and inspections, payment/refund safeguards, uploads, responsive pages, and admin authorization. Run the relevant tests after a change, and check the actual user workflow when the change affects browser behavior.

## Deployment and demo notes

The demo site is hosted on Render at [saarthi-ehtn.onrender.com](https://saarthi-ehtn.onrender.com). Render currently serves both the frontend pages and the Express API, so Netlify is not required for this arrangement. The health endpoint is [saarthi-ehtn.onrender.com/api/health](https://saarthi-ehtn.onrender.com/api/health).

The demo uses a free Render instance, which may sleep when idle and take longer to answer its first request. Razorpay is in Test Mode. Treat it as a project demonstration, not a production service for real customers or live payments. Check the Render and Atlas dashboards before making configuration changes. The current Render configuration uses manual deployment; a GitHub push by itself may not publish the latest commit until the service is manually deployed.

## Good habits for the team

1. **Trace the workflow first.** Find the page, its JavaScript, the matching API route, controller, model, and service rules before changing behavior.
2. **Keep secrets private.** Do not add `.env`, database URIs, API keys, JWT secrets, payment secrets, or real passwords to Git.
3. **Keep authorization on the server.** A frontend role check is helpful for navigation but cannot replace backend authentication and role guards.
4. **Protect financial and availability rules.** Avoid direct shortcuts around payment verification, cancellation/refund handling, or date reservations.
5. **Protect customer/host/driver workflows.** Admin changes should reuse their established APIs and rules where possible.
6. **Test before pushing.** Run `npm test`, inspect `git diff`, and make sure unrelated files are not included.
7. **Use test data for the demo.** Do not use real payment credentials or make live charges.

## Current project status

The project has customer, host, driver, and administrator experiences. The admin module has been pushed to GitHub, and the team has confirmed that the admin module works on the deployed site. The deployment is intended for a final-year project demonstration. The team should still verify any workflow it changes on the deployed demo, especially payments, driver assignments, and uploaded images.
