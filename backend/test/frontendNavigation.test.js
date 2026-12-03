const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const authUiPath = path.resolve(__dirname, "../../frontend/js/core/auth-ui.js");
const authUiSource = fs.readFileSync(authUiPath, "utf8");
const authPagePaths = [
    path.resolve(__dirname, "../../frontend/auth.html"),
    path.resolve(__dirname, "../../frontend/frontend/auth.html")
];
const authPageScript = fs.readFileSync(path.resolve(__dirname, "../../frontend/js/pages/auth.js"), "utf8");
const hostLoginPath = path.resolve(__dirname, "../../frontend/js/pages/host-login.js");
const hostLoginSource = fs.readFileSync(hostLoginPath, "utf8");

function loadHostLogin({ storedToken = null, storedUser = null, response } = {}) {
    let submitHandler;
    const values = new Map([
        ["saarthiToken", storedToken],
        ["saarthiUser", storedUser]
    ]);
    const form = {
        elements: { email: { value: "host@example.com" }, password: { value: "example-password" } },
        addEventListener(type, handler) {
            if (type === "submit") submitHandler = handler;
        }
    };
    const button = { disabled: false };
    const message = { textContent: "", dataset: {} };
    const passwordInput = { type: "password" };
    const passwordToggle = { addEventListener() {}, setAttribute() {} };
    const redirects = [];
    const context = vm.createContext({
        document: {
            getElementById(id) {
                return ({
                    hostLoginForm: form,
                    hostLoginButton: button,
                    hostLoginMessage: message,
                    hostPassword: passwordInput,
                    toggleHostPassword: passwordToggle
                })[id];
            }
        },
        localStorage: {
            getItem(key) { return values.get(key) ?? null; },
            setItem(key, value) { values.set(key, value); },
            removeItem(key) { values.delete(key); }
        },
        fetch: async () => response,
        window: { location: { replace(url) { redirects.push(url); } } }
    });

    vm.runInContext(hostLoginSource, context, { filename: hostLoginPath });
    return { context, values, form, button, message, redirects, submitHandler };
}

function loadAuthUi(user) {
    const context = vm.createContext({
        document: {
            addEventListener() {},
            createElement() {
                return { classList: { add() {} }, dataset: {} };
            }
        },
        localStorage: {
            getItem(key) {
                if (key === "saarthiToken") return "test-token";
                if (key === "saarthiUser") return JSON.stringify(user);
                return null;
            }
        }
    });

    vm.runInContext(authUiSource, context, { filename: authUiPath });
    return context;
}

test("signed-in drivers get a Driver Portal navigation link", () => {
    const context = loadAuthUi({ role: "driver", name: "Test Driver" });
    context.createAccountMenu = () => {};
    const links = [];
    const nav = {
        querySelectorAll() { return []; },
        querySelector() { return null; },
        appendChild(link) { links.push(link); }
    };

    context.addLoggedInUI(nav);

    assert.deepEqual(
        links.map(({ href, textContent }) => ({ href, textContent })),
        [{ href: "driver.html", textContent: "Driver Portal" }]
    );
});

test("signed-in navigation removes the static Log In link", () => {
    const context = loadAuthUi({ role: "customer", name: "Test Customer" });
    context.createAccountMenu = () => {};
    let removed = false;
    const loginLink = { remove() { removed = true; } };
    const nav = {
        querySelectorAll(selector) {
            assert.equal(selector, 'a[href*="auth.html"]');
            return [loginLink];
        },
        querySelector() { return null; },
        appendChild() {}
    };

    context.addLoggedInUI(nav);

    assert.equal(removed, true);
});

test("account menu role labels distinguish drivers and administrators", () => {
    const context = loadAuthUi({ role: "customer" });
    assert.equal(context.getRoleLabel("driver"), "Driver");
    assert.equal(context.getRoleLabel("admin"), "Administrator");
    assert.equal(context.getRoleLabel("customer"), "Customer");
});

test("host login sends credentials to the existing API and redirects a host to the dashboard", async () => {
    const { values, form, redirects, submitHandler } = loadHostLogin({
        response: {
            ok: true,
            async json() { return { success: true, token: "host-token", user: { role: "host", name: "Test Host" } }; }
        }
    });
    let prevented = false;

    await submitHandler({ preventDefault() { prevented = true; } });

    assert.equal(prevented, true);
    assert.equal(values.get("saarthiToken"), "host-token");
    assert.equal(JSON.parse(values.get("saarthiUser")).role, "host");
    assert.deepEqual(redirects, ["host-dashboard.html"]);
});

test("host login refuses a customer account without storing its token", async () => {
    const { values, message, redirects, submitHandler } = loadHostLogin({
        response: {
            ok: true,
            async json() { return { success: true, token: "customer-token", user: { role: "customer" } }; }
        }
    });

    await submitHandler({ preventDefault() {} });

    assert.equal(values.get("saarthiToken"), null);
    assert.match(message.textContent, /not registered as a host/i);
    assert.deepEqual(redirects, []);
});

test("dedicated host dashboard provides host workspace sections and sign-out", () => {
    const dashboardPath = path.resolve(__dirname, "../../frontend/host-dashboard.html");
    const dashboard = fs.readFileSync(dashboardPath, "utf8");
    const dashboardScript = fs.readFileSync(path.resolve(__dirname, "../../frontend/js/pages/host-dashboard.js"), "utf8");

    assert.match(dashboard, /<body class="host-portal">/);
    assert.match(dashboard, /id="hostOverview"/);
    assert.match(dashboard, /id="hostVehicles"/);
    assert.match(dashboard, /id="hostBookings"/);
    assert.match(dashboard, /id="hostLogout"/);
    assert.match(dashboardScript, /window\.location\.replace\("host-login\.html"\)/);
    assert.match(dashboardScript, /Vehicle photo is currently unavailable/);
    assert.match(dashboardScript, /vehicleImage\.closest\("\.host-vehicle-image"\)\.replaceChildren\(placeholder\)/);
});

test("add-vehicle page uses the host portal shell and preserves the existing listing form", () => {
    const hostPage = fs.readFileSync(path.resolve(__dirname, "../../frontend/host.html"), "utf8");
    const hostFormScript = fs.readFileSync(path.resolve(__dirname, "../../frontend/js/pages/host-form.js"), "utf8");
    const hostPortalStyles = fs.readFileSync(path.resolve(__dirname, "../../frontend/css/host-dashboard.css"), "utf8");

    assert.match(hostPage, /<body class="host-page host-portal host-add-page">/);
    assert.match(hostPage, /class="host-portal-topbar"/);
    assert.match(hostPage, /class="host-portal-layout"/);
    assert.match(hostPage, /class="host-market-link" href="index\.html"[^>]*>.*View marketplace/);
    assert.match(hostPage, /class="host-side-link active" href="host\.html"/);
    assert.match(hostPage, /class="host-form"/);
    assert.match(hostPage, /js\/pages\/host-form\.js/);
    assert.match(hostFormScript, /hostPortalName/);
    assert.match(hostFormScript, /getElementById\("hostLogout"\)/);
    assert.match(hostPortalStyles, /\.host-add-main\s*\{[^}]*display:\s*block/s);
    assert.match(hostPortalStyles, /\.host-add-page\s*\{[^}]*display:\s*block/s);
    assert.match(hostPortalStyles, /\.host-add-main \.host-container\s*\{[^}]*display:\s*block/s);
    assert.match(hostPortalStyles, /\.host-side-link:hover\s*\{[^}]*background:\s*#f6f8fc/s);
    assert.match(hostPortalStyles, /\.host-side-link\.active\s*\{[^}]*background:\s*#edf2ff/s);
});

test("registration offers driver accounts and honors the driver signup link", () => {
    for (const authPagePath of authPagePaths) {
        assert.match(
            fs.readFileSync(authPagePath, "utf8"),
            /<option\s+value=["']driver["']>\s*Driver\s*<\/option>/i,
            `${path.relative(path.resolve(__dirname, "../../frontend"), authPagePath)} is missing driver signup.`
        );
    }
    assert.match(authPageScript, /\["customer",\s*"host",\s*"driver"\]\.includes\(requestedRole\)/);
    const driverPage = fs.readFileSync(path.resolve(__dirname, "../../frontend/driver.html"), "utf8");
    const driverScript = fs.readFileSync(path.resolve(__dirname, "../../frontend/js/pages/driver.js"), "utf8");
    const driverLoginPage = fs.readFileSync(path.resolve(__dirname, "../../frontend/driver-login.html"), "utf8");
    const driverLoginScript = fs.readFileSync(path.resolve(__dirname, "../../frontend/js/pages/driver-login.js"), "utf8");
    assert.match(driverScript, /driver-login\.html\?mode=register/);
    assert.match(driverLoginPage, /id="driverLoginForm"/);
    assert.match(driverLoginPage, /id="driverRegisterForm"/);
    assert.match(driverLoginScript, /role:\s*"driver"/);
    assert.match(driverPage, /id="apply"/);
});

test("driver assignments expose inspection upload links that return control to the host", () => {
    const frontendRoot = path.resolve(__dirname, "../../frontend");
    const driverScript = fs.readFileSync(path.join(frontendRoot, "js/pages/driver.js"), "utf8");
    const inspectionScript = fs.readFileSync(path.join(frontendRoot, "js/pages/booking-inspection.js"), "utf8");
    const driverRoutes = fs.readFileSync(path.resolve(__dirname, "../routes/driverRoutes.js"), "utf8");
    const bookingRoutes = fs.readFileSync(path.resolve(__dirname, "../routes/bookingRoutes.js"), "utf8");

    assert.match(driverScript, /canUploadInspection && booking\.status === "confirmed"/);
    assert.match(driverScript, /phase=pickup&source=driver/);
    assert.match(driverScript, /phase=return&source=driver/);
    assert.match(inspectionScript, /\/api\/drivers\/booking\/\$\{encodeURIComponent\(bookingId\)\}\/inspection\/\$\{phase\}/);
    assert.match(inspectionScript, /host will review the inspection and confirm the handover/i);
    assert.match(driverRoutes, /post\("\/booking\/:bookingId\/inspection\/:phase", authenticateUser, saveBookingInspection\)/);
    assert.match(bookingRoutes, /router\.patch\([\s\S]*?"\/host\/:bookingId\/pickup"[\s\S]*?requireHost/);
    assert.match(bookingRoutes, /router\.patch\([\s\S]*?"\/host\/:bookingId\/return"[\s\S]*?requireHost/);
});
