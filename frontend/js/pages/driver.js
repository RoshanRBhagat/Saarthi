const token = localStorage.getItem("saarthiToken");
const message = document.getElementById("message");
const assignments = document.getElementById("assignments");
const licenseExpiryInput = document.querySelector('[name="licenseExpiry"]');
licenseExpiryInput.min = getIndiaTodayDateInputValue();
const profileStatus = document.getElementById("profileStatus");
const driverStatusBadge = document.getElementById("driverStatusBadge");
const applyButton = document.getElementById("driverApplyButton");
const driverPortalName = document.getElementById("driverPortalName");
const applyForm = document.getElementById("apply");
const driverProfileForm = document.getElementById("driverProfileForm");
const driverProfileStatus = document.getElementById("driverProfileStatus");
const driverBankSavedHint = document.getElementById("driverBankSavedHint");
updateAssignmentSummary([]);

let cachedUser = {};
try {
    cachedUser = JSON.parse(localStorage.getItem("saarthiUser") || "{}");
    if (driverPortalName) driverPortalName.textContent = cachedUser.name || cachedUser.email || "Driver account";
    const welcome = document.getElementById("driverWelcomeCopy");
    if (cachedUser.name && welcome) welcome.textContent = `Welcome back, ${cachedUser.name}. Keep your driver application and assigned trips up to date.`;
} catch { /* The API remains the source of truth if cached account data is unreadable. */ }

document.getElementById("driverLogout").addEventListener("click", () => {
    localStorage.removeItem("saarthiToken");
    localStorage.removeItem("saarthiUser");
    window.location.replace("driver-login.html");
});

const driverNavLinks = [...document.querySelectorAll(".driver-nav-link")];
function syncDriverNav() {
    const hash = window.location.hash || "#driverOverview";
    driverNavLinks.forEach(link => {
        const current = link.getAttribute("href") === hash;
        link.classList.toggle("active", current);
        if (current) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
    });
}
driverNavLinks.forEach(link => link.addEventListener("click", () => window.setTimeout(syncDriverNav, 0)));
window.addEventListener("hashchange", syncDriverNav);
syncDriverNav();

async function loadProfile() {
    try {
        const result = await api("/api/drivers/me");
        const d = result.data;
        const licenseExpiry = d?.licenseExpiry ? new Date(d.licenseExpiry).toISOString().slice(0, 10) : "";
        const licenseExpired = Boolean(licenseExpiry && licenseExpiry < getIndiaTodayDateInputValue());
        profileStatus.textContent = d
            ? `Application status: ${d.status.replaceAll("_", " ")} · ${d.city}${d.status === "suspended" ? " · You cannot receive assignments while suspended." : licenseExpired ? " · Your license has expired; update your details and resubmit for review before taking inspections." : ""}`
            : "No application submitted yet.";
        profileStatus.className = `driver-inline-status${d?.status === "suspended" ? " error" : ""}`;
        if (driverStatusBadge) {
            const status = d?.status || "not-submitted";
            driverStatusBadge.dataset.status = status;
            driverStatusBadge.textContent = d ? `Application ${status.replaceAll("_", " ")}` : "Application not submitted";
        }
        if (applyButton) applyButton.innerHTML = `<i class="fa-solid fa-paper-plane" aria-hidden="true"></i> ${d ? "Update application" : "Submit application"}`;
        if (d) {
            document.querySelector('[name="licenseNumber"]').value = d.licenseNumber || "";
            document.querySelector('[name="licenseExpiry"]').value = d.licenseExpiry ? new Date(d.licenseExpiry).toISOString().slice(0, 10) : "";
            document.querySelector('[name="city"]').value = d.city || "";
        }
    } catch (error) {
        profileStatus.textContent = error.message;
        profileStatus.className = "driver-inline-status error";
        if (driverStatusBadge) {
            driverStatusBadge.dataset.status = "error";
            driverStatusBadge.textContent = "Unable to load status";
        }
    }
}

async function api(url, options = {}) {
    if (!token) throw new Error("Please log in before using the driver portal.");
    const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(options.headers || {}) } });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || "Request failed.");
    return result;
}

document.getElementById("apply").addEventListener("submit", async event => {
    event.preventDefault();
    if (applyButton) applyButton.disabled = true;
    message.textContent = "Submitting your application…";
    message.className = "driver-inline-status";
    const form = new FormData(event.currentTarget);
    try {
        const result = await api("/api/drivers/apply", { method: "POST", body: JSON.stringify(Object.fromEntries(form)) });
        message.textContent = result.message;
        message.className = "driver-inline-status success";
        await loadProfile();
    } catch (error) {
        message.textContent = error.message;
        message.className = "driver-inline-status error";
    } finally {
        if (applyButton) applyButton.disabled = false;
    }
});

document.getElementById("load").addEventListener("click", async () => {
    assignments.textContent = "Loading…";
    try {
        const result = await api("/api/drivers/assignments");
        updateAssignmentSummary(result.data);
        assignments.replaceChildren(...(result.data.length ? result.data.map(renderAssignment) : [emptyAssignments()]));
        renderDriverTransactions(result.data);
    } catch (error) {
        updateAssignmentSummary([]);
        assignments.replaceChildren(emptyAssignments(error.message));
        renderDriverTransactions([]);
    }
});

if (token) {
    if (cachedUser.role === "driver") {
        loadProfile();
        loadDriverProfile();
        document.getElementById("load").click();
    } else {
        profileStatus.textContent = "This portal is for driver accounts. Sign out and use or create an account registered with the Driver role.";
        profileStatus.className = "driver-inline-status error";
        if (applyForm) applyForm.hidden = true;
        if (driverProfileForm) driverProfileForm.hidden = true;
        if (driverStatusBadge) {
            driverStatusBadge.dataset.status = "error";
            driverStatusBadge.textContent = "Driver account required";
        }
        assignments.replaceChildren(emptyAssignments("Sign in with a driver account to view assigned bookings."));
    }
} else {
    if (applyForm) applyForm.hidden = true;
    if (driverProfileForm) driverProfileForm.hidden = true;
    const signupLink = document.createElement("a");
    signupLink.href = "driver-login.html?mode=register";
    signupLink.textContent = "Create a driver account";
    const loginLink = document.createElement("a");
    loginLink.href = "driver-login.html";
    loginLink.textContent = "Sign in";
    profileStatus.replaceChildren(
        document.createTextNode("Sign in or create a driver account to apply and manage assignments. "),
        signupLink,
        document.createTextNode(" · "),
        loginLink
    );
    assignments.replaceChildren(emptyAssignments("Sign in to see bookings assigned to you."));
}

async function loadDriverProfile() {
    try {
        const result = await api("/api/drivers/profile");
        renderDriverProfile(result.data);
    } catch (error) {
        if (driverProfileStatus) {
            driverProfileStatus.textContent = error.message || "Unable to load your profile.";
            driverProfileStatus.className = "driver-inline-status error";
        }
    }
}

function renderDriverProfile(profile) {
    document.getElementById("driverProfileName").value = profile.name || "";
    document.getElementById("driverProfileEmail").value = profile.email || "";
    document.getElementById("driverProfilePhone").value = profile.phone || "";
    const bank = profile.bankDetails || {};
    document.getElementById("driverBankHolder").value = bank.holderName || "";
    document.getElementById("driverBankName").value = bank.bankName || "";
    document.getElementById("driverBankIfsc").value = bank.ifsc || "";
    const accountInput = document.getElementById("driverBankAccount");
    accountInput.value = "";
    accountInput.placeholder = bank.configured ? "Leave blank to keep the saved account" : "Enter account number";
    driverBankSavedHint.hidden = !bank.configured;
    driverBankSavedHint.textContent = bank.configured
        ? `Saved account ending in ${bank.accountLast4}. Leave the account number blank to keep it.`
        : "No payout bank account saved yet.";
}

driverProfileForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const button = driverProfileForm.querySelector('[type="submit"]');
    button.disabled = true;
    driverProfileStatus.textContent = "Saving your profile…";
    driverProfileStatus.className = "driver-inline-status";
    try {
        const response = await fetch("/api/drivers/profile", {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({
                name: document.getElementById("driverProfileName").value,
                phone: document.getElementById("driverProfilePhone").value,
                bankDetails: {
                    holderName: document.getElementById("driverBankHolder").value,
                    bankName: document.getElementById("driverBankName").value,
                    accountNumber: document.getElementById("driverBankAccount").value,
                    ifsc: document.getElementById("driverBankIfsc").value
                }
            })
        });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.message || "Unable to save your profile.");
        renderDriverProfile(result.data);
        cachedUser = { ...cachedUser, name: result.data.name, email: result.data.email, phone: result.data.phone };
        localStorage.setItem("saarthiUser", JSON.stringify(cachedUser));
        driverPortalName.textContent = cachedUser.name || cachedUser.email || "Driver account";
        document.getElementById("driverWelcomeCopy").textContent = `Welcome back, ${cachedUser.name}. Keep your driver application and assigned trips up to date.`;
        driverProfileStatus.textContent = result.message || "Profile saved.";
        driverProfileStatus.className = "driver-inline-status success";
    } catch (error) {
        driverProfileStatus.textContent = error.message || "Unable to save your profile.";
        driverProfileStatus.className = "driver-inline-status error";
    } finally {
        button.disabled = false;
    }
});

function emptyAssignments(text = "No assigned bookings yet.") {
    const empty = document.createElement("p");
    empty.className = "driver-empty";
    empty.textContent = text;
    return empty;
}

function updateAssignmentSummary(bookings) {
    const pickup = bookings.filter(booking => booking.canUploadInspection && booking.status === "confirmed" && booking.pickupStatus !== "confirmed" && booking.pickupInspectionStatus !== "completed").length;
    const returns = bookings.filter(booking => booking.canUploadInspection && booking.status === "confirmed" && booking.pickupStatus === "confirmed" && booking.returnStatus !== "confirmed" && booking.returnInspectionStatus !== "completed").length;
    const completed = bookings.filter(booking => booking.pickupStatus === "confirmed" && booking.returnStatus === "confirmed").length;
    document.getElementById("driverAssignmentCount").textContent = String(bookings.length);
    document.getElementById("driverPickupCount").textContent = String(pickup);
    document.getElementById("driverReturnCount").textContent = String(returns);
    document.getElementById("driverCompletedCount").textContent = String(completed);
}

function escapeText(value) { const node = document.createElement("span"); node.textContent = String(value ?? ""); return node.innerHTML; }

function renderDriverTransactions(bookings) {
    const target = document.getElementById("driverTransactionList");
    if (!target) return;
    const feeBookings = bookings.filter(booking => Number(booking.driverFeeTotal) > 0);
    if (!feeBookings.length) {
        target.innerHTML = '<p class="driver-empty">No driver-fee bookings are assigned yet.</p>';
        return;
    }
    target.innerHTML = feeBookings.map(booking => `<article class="driver-transaction-card"><div><strong>${escapeText(booking.bookingId)} · ${escapeText(booking.car?.make || "Car")} ${escapeText(booking.car?.model || "")}</strong><p>${Number(booking.totalDays) || 0} days × ₹${Number(booking.driverFeePerDay) || 700} · ${formatDate(booking.pickupDate)} – ${formatDate(booking.returnDate)}</p></div><div class="driver-transaction-amount"><strong>₹${Number(booking.driverFeeTotal).toLocaleString("en-IN")}</strong><span>${booking.paymentStatus === "paid" ? "Collected from customer · payout pending" : "Customer payment pending"}</span></div></article>`).join("");
}

function renderAssignment(booking) {
    const card = document.createElement("article");
    card.className = "driver-row";
    const host = booking.car?.host || {};
    const phone = String(host.phone || "");
    const safeHostPhone = /^[0-9+ -]{7,20}$/.test(phone) ? phone : "";
    const pickupAvailable = booking.canUploadInspection && booking.status === "confirmed" && booking.pickupStatus !== "confirmed" &&
        booking.pickupInspectionStatus !== "completed" && !["pending_review", "processing", "failed"].includes(booking.refundStatus);
    const returnAvailable = booking.canUploadInspection && booking.status === "confirmed" && booking.pickupStatus === "confirmed" &&
        booking.returnStatus !== "confirmed" && booking.returnInspectionStatus !== "completed" &&
        !["pending_review", "processing", "failed"].includes(booking.refundStatus);
    card.innerHTML = `
        <strong>${escapeText(booking.bookingId)} · ${escapeText(booking.car?.make || "Car")} ${escapeText(booking.car?.model || "")}</strong>
        <p>Customer: ${escapeText(booking.customerName || "Customer")} · ${escapeText(booking.customerPhone || "")}</p>
        <p>Pickup: ${formatDate(booking.pickupDate)} · Return: ${formatDate(booking.returnDate)}</p>
        <p>Vehicle city: ${escapeText(booking.car?.city || "Not provided")}</p>
        ${booking.car?.handoverInstructions ? `<p class="driver-handover-instructions"><strong>Host pickup instructions:</strong> ${escapeText(booking.car.handoverInstructions)}</p>` : ""}
        <p>Handover contact: ${escapeText(host.name || "Host")}${safeHostPhone ? ` · <a href="tel:${escapeText(safeHostPhone)}">${escapeText(safeHostPhone)}</a>` : " · Confirm pickup instructions with the host before travel."}</p>
        <span>Booking: ${escapeText(booking.status)} · Pickup: ${escapeText(booking.pickupStatus || "pending")} · Return: ${escapeText(booking.returnStatus || "pending")}</span>
        ${booking.pickupInspectionStatus === "completed" && booking.pickupStatus !== "confirmed" ? `<p role="status">Pickup photos submitted. Waiting for the host to confirm handover.</p>` : ""}
        ${booking.returnInspectionStatus === "completed" && booking.returnStatus !== "confirmed" ? `<p role="status">Return photos submitted. Waiting for the host to confirm vehicle return.</p>` : ""}
        <div class="driver-inspection-actions">
            ${pickupAvailable ? `<a class="driver-inspection-action" href="booking-inspection.html?bookingId=${encodeURIComponent(booking.bookingId)}&phase=pickup&source=driver">Start pickup inspection</a>` : ""}
            ${returnAvailable ? `<a class="driver-inspection-action" href="booking-inspection.html?bookingId=${encodeURIComponent(booking.bookingId)}&phase=return&source=driver">Start return inspection</a>` : ""}
        </div>
    `;
    return card;
}

function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleDateString("en-IN");
}

function getIndiaTodayDateInputValue() {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(new Date());
    const part = type => parts.find(item => item.type === type).value;
    return `${part("year")}-${part("month")}-${part("day")}`;
}
