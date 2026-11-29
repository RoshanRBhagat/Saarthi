"use strict";

const token = localStorage.getItem("saarthiToken");
const statusNode = document.getElementById("adminStatus");
const navButtons = [...document.querySelectorAll("[data-view]")];
const panels = [...document.querySelectorAll("[data-panel]")];
const pageState = { vehicles: 1, bookings: 1, customers: 1, payments: 1, rows: {} };

async function api(path, options = {}) {
    if (!token) throw new Error("Sign in with an administrator account to continue.");
    const response = await fetch(path, {
        ...options,
        headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) }
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
        if (response.status === 401) {
            localStorage.removeItem("saarthiToken");
            localStorage.removeItem("saarthiUser");
        }
        const error = new Error(result.message || (response.status === 401 ? "Your session expired. Sign in again." : "This account does not have administrator access."));
        error.status = response.status;
        throw error;
    }
    if (!response.ok || !result.success) throw new Error(result.message || "The request failed.");
    return result;
}

function showError(error) {
    statusNode.textContent = error.message;
    if (!token || error.status === 401) {
        const link = document.createElement("a");
        link.href = `auth.html?returnUrl=${encodeURIComponent(window.location.pathname)}`;
        link.textContent = " Sign in";
        statusNode.append(link);
    }
}

function setStatus(message = "") { statusNode.textContent = message; }

function switchView(name) {
    navButtons.forEach(button => {
        if (button.dataset.view === name) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
    });
    panels.forEach(panel => { panel.hidden = panel.dataset.panel !== name; });
    if (name === "overview") loadOverview();
    if (name === "drivers") loadDrivers();
    if (name === "refunds") loadRefunds();
    if (["vehicles", "bookings", "customers", "payments"].includes(name)) loadTable(name);
}

navButtons.forEach(button => button.addEventListener("click", () => switchView(button.dataset.view)));
document.getElementById("adminLogout").addEventListener("click", () => {
    localStorage.removeItem("saarthiToken");
    localStorage.removeItem("saarthiUser");
    window.location.href = "auth.html";
});
document.querySelectorAll("[data-load]").forEach(button => button.addEventListener("click", () => {
    pageState[button.dataset.load] = 1;
    loadTable(button.dataset.load);
}));
document.querySelectorAll("[data-export]").forEach(button => button.addEventListener("click", () => exportRows(button.dataset.export)));

async function loadOverview() {
    setStatus("Loading platform overview…");
    try {
        const { data } = await api("/api/admin/overview");
        const { totals, carStatuses, bookingStatuses, paymentStatuses } = data;
        const kpis = [
            ["Platform users", totals.users], ["Vehicles", totals.cars], ["Available vehicles", carStatuses.available || 0],
            ["Bookings", totals.bookings], ["Pending bookings", bookingStatuses.pending || 0],
            ["Confirmed bookings", bookingStatuses.confirmed || 0], ["Paid booking total", money(totals.revenue)],
            ["Paid this month", money(totals.monthRevenue)], ["Pending payments", paymentStatuses.pending || 0], ["Driver profiles", totals.drivers]
        ];
        document.getElementById("overviewKpis").innerHTML = kpis.map(([label, value]) => `<article class="admin-kpi"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></article>`).join("");
        renderBars("bookingChart", data.bookingStatuses);
        renderBars("paymentChart", data.paymentStatuses);
        document.getElementById("recentBookings").innerHTML = compactTable(data.recentBookings, ["bookingId", "customerName", "carId", "status", "paymentStatus", "createdAt"]);
        document.getElementById("recentUsers").innerHTML = compactTable(data.recentUsers, ["name", "email", "role", "createdAt"]);
        setStatus("Overview loaded from current MongoDB records.");
    } catch (error) { showError(error); }
}

const tableConfig = {
    vehicles: { endpoint: "/api/admin/cars", search: "vehicleSearch", status: "vehicleStatus", host: "vehiclesTable", pages: "vehiclesPages", fields: ["carId", "vehicle", "owner", "location", "dailyPrice", "status", "createdAt"], statuses: ["available", "unavailable", "archived"] },
    bookings: { endpoint: "/api/admin/bookings", search: "bookingSearch", status: "bookingStatus", host: "bookingsTable", pages: "bookingsPages", fields: ["bookingId", "customer", "carId", "dates", "totalAmount", "status", "paymentStatus", "createdAt"] },
    customers: { endpoint: "/api/admin/customers", search: "customerSearch", status: "customerStatus", host: "customersTable", pages: "customersPages", fields: ["name", "email", "phone", "role", "status", "createdAt"] },
    payments: { endpoint: "/api/admin/payments", search: "paymentSearch", status: "paymentStatus", host: "paymentsTable", pages: "paymentsPages", fields: ["bookingId", "customer", "paymentId", "totalAmount", "paymentStatus", "refundStatus", "paidAt"] }
};

async function loadTable(name) {
    const config = tableConfig[name];
    const host = document.getElementById(config.host);
    host.textContent = "Loading records…";
    setStatus(`Loading ${name}…`);
    try {
        const params = new URLSearchParams({ page: String(pageState[name]), limit: "25" });
        const search = document.getElementById(config.search)?.value.trim();
        const filter = document.getElementById(config.status)?.value;
        if (search) params.set("q", search);
        if (filter) params.set("status", filter);
        const datePrefix = name === "vehicles" ? "vehicle" : name === "bookings" ? "booking" : name === "customers" ? "customer" : "payment";
        const from = document.getElementById(`${datePrefix}From`)?.value;
        const to = document.getElementById(`${datePrefix}To`)?.value;
        if (from) params.set("from", from);
        if (to) params.set("to", to);
        const { data, pagination } = await api(`${config.endpoint}?${params}`);
        pageState.rows[name] = data;
        host.innerHTML = makeTable(name, data, config.fields);
        renderPagination(config, pagination, name);
        setStatus(`${pagination.total} ${name} record(s).`);
    } catch (error) { host.textContent = ""; showError(error); }
}

function makeTable(kind, rows, fields) {
    if (!rows.length) return "<p>No matching records.</p>";
    const headers = fields.map(field => `<th scope="col">${escapeHtml(field.replace(/[A-Z]/g, letter => ` ${letter}`).replace(/^./, c => c.toUpperCase()))}</th>`).join("");
    const body = rows.map(row => `<tr>${fields.map(field => `<td>${formatCell(row, field)}</td>`).join("")}<td>${renderRowActions(kind, row)}</td></tr>`).join("");
    return `<div class="admin-table-wrap"><table class="admin-table"><thead><tr>${headers}<th scope="col">Admin action</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

function renderRowActions(kind, row) {
    if (kind === "vehicles") return `<button type="button" data-action="price" data-car-id="${escapeHtml(row.carId)}">Change price</button> <button type="button" data-action="status" data-car-id="${escapeHtml(row.carId)}">${row.status === "available" ? "Make unavailable" : "Make available"}</button>`;
    if (kind === "customers") return `<button type="button" data-user-id="${escapeHtml(row._id)}">${row.status === "blocked" ? "Unblock" : "Block"}</button>`;
    if (kind === "bookings") {
        if (row.status === "pending") return `<button type="button" data-booking-id="${escapeHtml(row.bookingId)}" data-status="confirmed">Confirm</button> <button type="button" data-booking-id="${escapeHtml(row.bookingId)}" data-status="cancelled">Cancel</button>`;
        if (row.status === "confirmed") return `<button type="button" data-booking-id="${escapeHtml(row.bookingId)}" data-status="cancelled">Cancel</button>`;
    }
    return "View only";
}

function formatCell(row, field) {
    let value = row[field];
    if (field === "vehicle") value = `${row.year || ""} ${row.make || ""} ${row.model || ""}`.trim();
    if (field === "owner") value = row.ownerId?.name || row.ownerId?.email || "—";
    if (field === "customer") value = `${row.customerName || "—"} · ${row.customerEmail || row.customerPhone || ""}`;
    if (field === "dates") value = `${formatDate(row.pickupDate)} → ${formatDate(row.returnDate)}`;
    if (["dailyPrice", "totalAmount"].includes(field)) value = money(value);
    if (["createdAt", "paidAt"].includes(field)) value = value ? formatDate(value) : "—";
    if (field === "status" && row.role) value = row.status;
    return escapeHtml(value ?? "—");
}

function compactTable(rows, fields) {
    if (!rows?.length) return "<p>No recent records.</p>";
    const body = rows.map(row => `<tr>${fields.map(field => `<td>${escapeHtml(field === "createdAt" ? formatDate(row[field]) : row[field] ?? "—")}</td>`).join("")}</tr>`).join("");
    return `<div class="admin-table-wrap"><table class="admin-table"><thead><tr>${fields.map(field => `<th>${escapeHtml(field)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function renderBars(targetId, values) {
    const host = document.getElementById(targetId);
    const entries = Object.entries(values || {}).filter(([, count]) => Number(count) > 0);
    if (!entries.length) { host.textContent = "No records yet."; return; }
    const max = Math.max(...entries.map(([, count]) => Number(count)));
    host.innerHTML = entries.map(([label, count]) => `<div class="admin-bar"><span>${escapeHtml(label.replaceAll("_", " "))}</span><div class="admin-bar-track"><div class="admin-bar-fill" style="width:${Math.max(2, (Number(count) / max) * 100)}%"></div></div><strong>${escapeHtml(count)}</strong></div>`).join("");
}

function exportRows(name) {
    const rows = pageState.rows[name] || [];
    if (!rows.length) { setStatus("Load records before exporting."); return; }
    const fields = tableConfig[name].fields;
    const label = field => field.replace(/[A-Z]/g, letter => ` ${letter}`).replace(/^./, c => c.toUpperCase());
    const csv = [[...fields.map(label)], ...rows.map(row => fields.map(field => {
        let value = row[field];
        if (field === "vehicle") value = `${row.year || ""} ${row.make || ""} ${row.model || ""}`.trim();
        if (field === "owner") value = row.ownerId?.name || row.ownerId?.email || "";
        if (field === "customer") value = `${row.customerName || ""} ${row.customerEmail || row.customerPhone || ""}`.trim();
        if (field === "dates") value = `${formatDate(row.pickupDate)} to ${formatDate(row.returnDate)}`;
        if (["createdAt", "paidAt"].includes(field)) value = value ? formatDate(value) : "";
        let text = String(value ?? "");
        if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
        return `"${text.replaceAll('"', '""')}"`;
    }))].map(line => line.join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `saarthi-${name}-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(link.href);
}

function renderPagination(config, pagination, name) {
    const host = document.getElementById(config.pages);
    host.replaceChildren();
    const label = document.createElement("span"); label.textContent = `Page ${pagination.page} of ${Math.max(pagination.pages, 1)} · ${pagination.total} total`;
    const prev = document.createElement("button"); prev.type = "button"; prev.textContent = "Previous"; prev.disabled = pagination.page <= 1;
    const next = document.createElement("button"); next.type = "button"; next.textContent = "Next"; next.disabled = pagination.page >= pagination.pages;
    prev.addEventListener("click", () => { pageState[name] -= 1; loadTable(name); });
    next.addEventListener("click", () => { pageState[name] += 1; loadTable(name); });
    host.append(prev, label, next);
}

async function loadDrivers() {
    const listNode = document.getElementById("applications");
    const messageNode = document.getElementById("status");
    messageNode.textContent = "Loading driver profiles…";
    try {
        const { data } = await api("/api/drivers/admin");
        const counts = data.reduce((result, driver) => (result[driver.status] = (result[driver.status] || 0) + 1, result), {});
        messageNode.textContent = `${data.length} profiles · ${counts.pending_review || 0} pending · ${counts.active || 0} active · ${counts.suspended || 0} suspended`;
        listNode.replaceChildren(...data.map(renderDriverCard));
        if (!data.length) listNode.textContent = "No driver profiles have been submitted.";
    } catch (error) { messageNode.textContent = error.message; }
}

function renderDriverCard(driver) {
    const card = document.createElement("article"); card.className = "application";
    const user = driver.userId || {}; const state = driver.status || "unknown";
    const actionStatus = state === "pending_review" ? "active" : state === "active" ? "suspended" : state === "suspended" ? "active" : "";
    const actionText = state === "pending_review" ? "Approve" : state === "active" ? "Suspend" : state === "suspended" ? "Reactivate" : "";
    card.innerHTML = `<span class="driver-state">${escapeHtml(state.replaceAll("_", " "))}</span><h2>${escapeHtml(user.name || "Driver profile")}</h2><p>${escapeHtml(user.email || "")} · ${escapeHtml(user.phone || "")}</p><p>License: ${escapeHtml(driver.licenseNumber || "Not provided")} · expires ${escapeHtml(formatDate(driver.licenseExpiry))}</p><p>Operating city: ${escapeHtml(driver.city || "Not provided")}</p>${actionStatus ? `<div class="driver-review-actions"><button type="button" data-status="${actionStatus}">${actionText}</button></div>` : ""}`;
    card.addEventListener("click", async event => {
        const button = event.target.closest("button[data-status]"); if (!button) return;
        if (button.dataset.status === "suspended" && !window.confirm("Suspend this driver? They will no longer receive new assignments.")) return;
        button.disabled = true;
        try {
            await api(`/api/drivers/${encodeURIComponent(driver._id)}/review`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: button.dataset.status }) });
            await loadDrivers();
        } catch (error) { messageNodeError(error); button.disabled = false; }
    });
    return card;
}

async function loadRefunds() {
    try {
        const { data } = await api("/api/payments/refunds/pending");
        const node = document.getElementById("refundStatus"); node.textContent = `${data.length} refund request(s) need attention.`;
        const list = document.getElementById("refundList");
        list.replaceChildren(...data.map(row => {
            const item = document.createElement("article"); item.className = "refund-card";
            item.innerHTML = `<h3>${escapeHtml(row.customerName || "Customer")} · ${escapeHtml(row.carId)} · ${escapeHtml(row.bookingId)}</h3><p>Status: ${escapeHtml(row.refundStatus)} · paid total ${escapeHtml(money(row.totalAmount))}</p><p>${escapeHtml(row.refundReason || "No reason provided")}</p><a href="admin-refunds.html">Open refund controls</a>`;
            return item;
        }));
        if (!data.length) list.textContent = "There are no refund requests to review.";
    } catch (error) { document.getElementById("refundStatus").textContent = error.message; }
}

document.getElementById("vehiclesTable").addEventListener("click", async event => {
    const button = event.target.closest("button[data-car-id]"); if (!button) return;
    const car = (pageState.rows.vehicles || []).find(item => item.carId === button.dataset.carId); if (!car) return;
    let body;
    if (button.dataset.action === "price") {
        const price = window.prompt("New daily rental price (₹):", String(car.dailyPrice));
        if (price === null) return;
        body = { dailyPrice: Number(price) };
    } else {
        const status = car.status === "available" ? "unavailable" : "available";
        if (!window.confirm(`Set this vehicle to ${status}?`)) return;
        body = { status };
    }
    button.disabled = true;
    try {
        await api(`/api/admin/cars/${encodeURIComponent(car.carId)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        await loadTable("vehicles");
        await loadOverview();
    } catch (error) { showError(error); button.disabled = false; }
});

document.getElementById("customersTable").addEventListener("click", async event => {
    const button = event.target.closest("button[data-user-id]"); if (!button) return;
    const user = (pageState.rows.customers || []).find(item => String(item._id) === button.dataset.userId); if (!user) return;
    const status = user.status === "blocked" ? "active" : "blocked";
    if (!window.confirm(`${status === "blocked" ? "Block" : "Unblock"} ${user.email}?`)) return;
    button.disabled = true;
    try {
        await api(`/api/admin/customers/${encodeURIComponent(user._id)}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
        await loadTable("customers");
        await loadOverview();
    } catch (error) { showError(error); button.disabled = false; }
});

document.getElementById("bookingsTable").addEventListener("click", async event => {
    const button = event.target.closest("button[data-booking-id]"); if (!button) return;
    const booking = (pageState.rows.bookings || []).find(item => item.bookingId === button.dataset.bookingId); if (!booking) return;
    const nextStatus = button.dataset.status;
    if (!window.confirm(`${nextStatus === "confirmed" ? "Confirm" : "Cancel"} booking ${booking.bookingId}? Paid cancellations go through the existing refund review workflow.`)) return;
    const body = { status: nextStatus };
    if (nextStatus === "cancelled" && booking.paymentStatus === "paid") body.reason = window.prompt("Reason for cancellation/refund review:", "Administrator cancellation") || "Administrator cancellation";
    button.disabled = true;
    try {
        const result = await api(`/api/admin/bookings/${encodeURIComponent(booking.bookingId)}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        setStatus(result.message || "Booking updated.");
        await loadTable("bookings");
        await loadOverview();
    } catch (error) { showError(error); button.disabled = false; }
});

function messageNodeError(error) { setStatus(error.message); }
function money(value) { return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(value) || 0); }
function formatDate(value) { const date = new Date(value); return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-IN"); }
function escapeHtml(value) { const node = document.createElement("span"); node.textContent = String(value ?? ""); return node.innerHTML; }

switchView("overview");
