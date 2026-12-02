"use strict";

const token = localStorage.getItem("saarthiToken");
let storedUser = {};
try { storedUser = JSON.parse(localStorage.getItem("saarthiUser") || "{}"); } catch (_) { localStorage.removeItem("saarthiUser"); }
const notice = document.getElementById("notice");
const page = { fleet: 1, bookings: 1, accounts: 1, payments: 1, activity: 1, rows: {} };
let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
const configs = {
    fleet: { url: "/api/admin/cars", host: "fleetTable", pager: "fleetPager", fields: ["carId", "vehicle", "owner", "location", "dailyPrice", "status"] },
    bookings: { url: "/api/admin/bookings", host: "bookingsTable", pager: "bookingsPager", fields: ["bookingId", "customer", "carId", "dates", "totalAmount", "status", "paymentStatus"] },
    accounts: { url: "/api/admin/customers", host: "accountsTable", pager: "accountsPager", fields: ["name", "email", "phone", "role", "status", "createdAt"] },
    payments: { url: "/api/admin/payments", host: "paymentsTable", pager: "paymentsPager", fields: ["bookingId", "customer", "paymentId", "totalAmount", "paymentStatus", "refundStatus", "paidAt"] }
};

function escape(value) { const el = document.createElement("span"); el.textContent = String(value ?? ""); return el.innerHTML; }
function setNotice(text = "", state = "") { notice.textContent = text; notice.className = `notice ${state}`; }
function cash(value) { return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value) || 0); }
function date(value) { const d = new Date(value); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-IN"); }
async function api(url, options = {}) {
    if (!token) { window.location.replace("admin-login.html"); throw new Error("Sign in to continue."); }
    const response = await fetch(url, { ...options, headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) } });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
        localStorage.removeItem("saarthiToken"); localStorage.removeItem("saarthiUser");
        window.location.replace("admin-login.html");
        throw new Error("Administrator access is required. Please sign in again.");
    }
    if (!response.ok || !result.success) throw new Error(result.message || "The request failed.");
    return result;
}

async function initialize() {
    try {
        if (!token) { window.location.replace("admin-login.html"); return; }
        await api("/api/admin/overview");
        document.getElementById("authWait").hidden = true;
        document.getElementById("adminShell").hidden = false;
        document.getElementById("adminName").textContent = storedUser.name || storedUser.email || "Administrator";
        openView("overview");
    } catch (error) {
        if (!token) { window.location.replace("admin-login.html"); return; }
        document.getElementById("authWait").textContent = `${error.message} Reload the page or sign in again.`;
    }
}

function openView(name) {
    document.querySelectorAll("[data-view]").forEach(button => button.dataset.view === name ? button.setAttribute("aria-current", "page") : button.removeAttribute("aria-current"));
    document.querySelectorAll("[data-panel]").forEach(panel => panel.hidden = panel.dataset.panel !== name);
    document.getElementById("pageTitle").textContent = ({ overview: "Overview", fleet: "Fleet", bookings: "Bookings", availability: "Availability", accounts: "Accounts", drivers: "Drivers", payments: "Payments", refunds: "Refund review", reports: "Reports", activity: "Activity log" })[name];
    if (name === "overview") loadOverview();
    if (configs[name]) loadTable(name);
    if (name === "availability") loadAvailability();
    if (name === "drivers") loadDrivers();
    if (name === "refunds") loadRefunds();
    if (name === "activity") loadActivity();
}
document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => openView(button.dataset.view)));
document.getElementById("logout").addEventListener("click", () => { localStorage.removeItem("saarthiToken"); localStorage.removeItem("saarthiUser"); window.location.replace("admin-login.html"); });
document.querySelectorAll("[data-search]").forEach(button => button.addEventListener("click", () => { page[button.dataset.search] = 1; loadTable(button.dataset.search); }));
document.querySelectorAll("[data-export]").forEach(button => button.addEventListener("click", () => exportRows(button.dataset.export)));
document.getElementById("reportExport").addEventListener("click", () => exportRows(document.getElementById("reportType").value));
document.querySelectorAll("[data-refresh]").forEach(button => button.addEventListener("click", loadOverview));
document.getElementById("availabilityLoad").addEventListener("click", loadAvailability);
document.getElementById("calendarPrev").addEventListener("click", () => { calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1); loadAvailability(); });
document.getElementById("calendarNext").addEventListener("click", () => { calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1); loadAvailability(); });
document.getElementById("driversReload").addEventListener("click", loadDrivers);
document.getElementById("refundsReload").addEventListener("click", loadRefunds);
document.getElementById("activityReload").addEventListener("click", loadActivity);

async function loadOverview() {
    setNotice("Loading current platform data…");
    try {
        const { data } = await api("/api/admin/overview");
        const metrics = [["Accounts", data.totals.users], ["Vehicles", data.totals.cars], ["Available cars", data.carStatuses.available || 0], ["Bookings", data.totals.bookings], ["Pending bookings", data.bookingStatuses.pending || 0], ["Confirmed bookings", data.bookingStatuses.confirmed || 0], ["Net collected", cash(data.totals.revenue)], ["Collected this month", cash(data.totals.monthRevenue)], ["Pending payments", data.paymentStatuses.pending || 0], ["Driver profiles", data.totals.drivers]];
        document.getElementById("kpis").innerHTML = metrics.map(([label, value]) => `<article class="card"><span>${escape(label)}</span><strong>${escape(value)}</strong></article>`).join("");
        bars("bookingStatuses", data.bookingStatuses); bars("paymentStatuses", data.paymentStatuses);
        trend("bookingTrend", data.trends?.bookings || [], "count"); trend("revenueTrend", data.trends?.revenue || [], "amount", true);
        setNotice("Overview loaded from MongoDB.", "success");
    } catch (error) { setNotice(error.message, "error"); }
}
function bars(id, map) {
    const rows = Object.entries(map || {}).filter(([, n]) => Number(n) > 0); const host = document.getElementById(id);
    if (!rows.length) { host.innerHTML = '<p class="section-note">No records yet.</p>'; return; }
    const max = Math.max(...rows.map(([, n]) => Number(n)));
    host.innerHTML = rows.map(([name, n]) => `<div class="bar"><span>${escape(name.replaceAll("_", " "))}</span><div class="track"><div class="fill" style="width:${Math.max(2, Number(n) / max * 100)}%"></div></div><strong>${escape(n)}</strong></div>`).join("");
}
function trend(id, rows, field, currency = false) {
    const host = document.getElementById(id), byDate = new Map(rows.map(row => [row._id, row]));
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const list = Array.from({ length: 7 }, (_, index) => { const day = new Date(today); day.setUTCDate(today.getUTCDate() - 6 + index); const key = day.toISOString().slice(0, 10); return { _id: key, [field]: Number(byDate.get(key)?.[field]) || 0 }; });
    const max = Math.max(1, ...list.map(row => Number(row[field]) || 0));
    host.innerHTML = list.map(row => `<div class="bar"><span>${escape(row._id.slice(5))}</span><div class="track"><div class="fill" style="width:${Math.max(2, (Number(row[field]) || 0) / max * 100)}%"></div></div><strong>${escape(currency ? cash(row[field]) : row[field])}</strong></div>`).join("");
}

async function loadTable(kind) {
    const c = configs[kind], host = document.getElementById(c.host); host.innerHTML = '<p class="empty">Loading records…</p>';
    try {
        const params = new URLSearchParams({ page: String(page[kind]), limit: "25" });
        const prefixes = { fleet: "fleet", bookings: "booking", accounts: "account", payments: "payment" };
        const prefix = prefixes[kind]; const q = document.getElementById(`${prefix}Q`)?.value.trim(); const status = document.getElementById(`${prefix}Status`)?.value;
        if (q) params.set("q", q); if (status) params.set("status", status);
        const category = kind === "fleet" ? document.getElementById("fleetCategory")?.value : "";
        if (category) params.set("category", category);
        const datePrefix = kind === "bookings" ? "booking" : kind === "payments" ? "payment" : null;
        const from = datePrefix ? document.getElementById(`${datePrefix}From`)?.value : "";
        const to = datePrefix ? document.getElementById(`${datePrefix}To`)?.value : "";
        if (from) params.set("from", from); if (to) params.set("to", to);
        const { data, pagination } = await api(`${c.url}?${params}`); page.rows[kind] = data;
        host.innerHTML = table(kind, data, c.fields); renderPager(kind, pagination); setNotice(`${pagination.total} ${kind} record(s).`, "success");
    } catch (error) { host.innerHTML = `<p class="empty">${escape(error.message)}</p>`; setNotice(error.message, "error"); }
}
function cell(row, field) {
    let value = row[field];
    if (field === "vehicle") value = `${row.year || ""} ${row.make || ""} ${row.model || ""}`.trim();
    if (field === "owner") value = row.ownerId?.name || row.ownerId?.email || "—";
    if (field === "location") value = [row.city, row.state].filter(Boolean).join(", ");
    if (field === "customer") value = `${row.customerName || "—"} · ${row.customerEmail || row.customerPhone || ""}`;
    if (field === "dates") value = `${date(row.pickupDate)} → ${date(row.returnDate)}`;
    if (["dailyPrice", "totalAmount"].includes(field)) value = cash(value);
    if (["createdAt", "paidAt"].includes(field)) value = value ? date(value) : "—";
    return escape(value ?? "—");
}
function table(kind, rows, fields) {
    if (!rows.length) return '<p class="empty">No matching records.</p>';
    const labels = fields.map(field => `<th>${escape(field.replace(/[A-Z]/g, c => ` ${c}`).replace(/^./, c => c.toUpperCase()))}</th>`).join("");
    const body = rows.map(row => `<tr>${fields.map(field => `<td>${cell(row, field)}</td>`).join("")}<td>${actions(kind, row)}</td></tr>`).join("");
    return `<div class="table-wrap"><table class="table"><thead><tr>${labels}<th>Actions</th></tr></thead><tbody>${body}</tbody></table></div>`;
}
function actions(kind, row) {
    if (kind === "fleet") {
        const statusAction = row.status === "available" ? "Disable" : row.status === "archived" ? "Restore" : "Enable";
        return `<button data-action="view" data-id="${escape(row.carId)}">Details & photos</button><button data-action="price" data-id="${escape(row.carId)}">Price</button><button data-action="status" data-id="${escape(row.carId)}">${statusAction}</button>`;
    }
    if (kind === "accounts") return `<button data-action="account" data-id="${escape(row._id)}">${row.status === "blocked" ? "Restore" : "Block"}</button>`;
    if (kind === "bookings") {
        if (row.status === "pending") return `<button data-action="booking" data-id="${escape(row.bookingId)}" data-status="confirmed">Confirm</button><button data-action="booking" data-id="${escape(row.bookingId)}" data-status="cancelled">Cancel</button>`;
        if (row.status !== "confirmed") return "—";
        if (row.pickupStatus === "confirmed") return '<span class="badge">Rental started</span>';
        if (["pending_review", "processing", "failed"].includes(row.refundStatus)) return `<span class="badge">Refund ${escape(row.refundStatus.replaceAll("_", " "))}</span>`;
        return `<button data-action="booking" data-id="${escape(row.bookingId)}" data-status="cancelled">Cancel</button>`;
    }
    return "—";
}
function renderPager(kind, p) {
    const host = document.getElementById(configs[kind].pager); host.replaceChildren();
    const prev = document.createElement("button"); prev.textContent = "Previous"; prev.disabled = p.page <= 1; prev.onclick = () => { page[kind]--; loadTable(kind); };
    const label = document.createElement("span"); label.textContent = `Page ${p.page} of ${Math.max(1, p.pages)} · ${p.total} total`;
    const next = document.createElement("button"); next.textContent = "Next"; next.disabled = p.page >= p.pages; next.onclick = () => { page[kind]++; loadTable(kind); }; host.append(prev, label, next);
}

document.getElementById("fleetTable").addEventListener("click", async event => {
    const b = event.target.closest("button[data-action]"); if (!b) return; const row = page.rows.fleet?.find(x => x.carId === b.dataset.id); if (!row) return;
    if (b.dataset.action === "view") { showCarDetails(row); return; }
    let body; if (b.dataset.action === "price") { const value = prompt("New daily price in INR", row.dailyPrice); if (value === null) return; body = { dailyPrice: Number(value) }; }
    else {
        body = { status: row.status === "available" ? "unavailable" : "available" };
        const action = row.status === "archived" ? "Restore this archived car to available" : `Set this car to ${body.status}`;
        if (!confirm(`${action}?`)) return;
    }
    b.disabled = true; try { await api(`/api/admin/cars/${encodeURIComponent(row.carId)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); await loadTable("fleet"); setNotice("Vehicle updated.", "success"); } catch (e) { setNotice(e.message, "error"); b.disabled = false; }
});
document.getElementById("accountsTable").addEventListener("click", async event => {
    const b = event.target.closest("button[data-action=account]"); if (!b) return; const row = page.rows.accounts?.find(x => String(x._id) === b.dataset.id); if (!row) return;
    const status = row.status === "blocked" ? "active" : "blocked"; if (!confirm(`${status === "blocked" ? "Block" : "Restore"} ${row.email}?`)) return;
    b.disabled = true; try { await api(`/api/admin/customers/${encodeURIComponent(row._id)}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) }); await loadTable("accounts"); } catch (e) { setNotice(e.message, "error"); b.disabled = false; }
});
document.getElementById("bookingsTable").addEventListener("click", async event => {
    const b = event.target.closest("button[data-action=booking]"); if (!b) return; const row = page.rows.bookings?.find(x => x.bookingId === b.dataset.id); if (!row) return;
    const status = b.dataset.status; if (!confirm(`${status === "confirmed" ? "Confirm" : "Cancel"} booking ${row.bookingId}? Paid cancellations enter the refund review workflow.`)) return;
    const body = { status }; if (status === "cancelled" && row.paymentStatus === "paid") body.reason = "Administrator cancellation";
    b.disabled = true; try { const result = await api(`/api/admin/bookings/${encodeURIComponent(row.bookingId)}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); setNotice(result.message || "Booking updated.", "success"); await loadTable("bookings"); } catch (e) { setNotice(e.message, "error"); b.disabled = false; }
});

async function loadAvailability() {
    const from = monthDateKey(calendarMonth), last = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0), to = monthDateKey(last);
    const host = document.getElementById("availabilityResults"), grid = document.getElementById("availabilityCalendar");
    document.getElementById("calendarMonth").textContent = calendarMonth.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
    host.innerHTML = '<p class="empty">Loading reservations…</p>'; grid.innerHTML = '<p class="empty">Loading calendar…</p>';
    try {
        const { data } = await api(`/api/admin/availability?${new URLSearchParams({ from, to })}`);
        host.innerHTML = data.length ? data.map(row => `<article class="event"><span>${escape(date(row.pickupDate))} – ${escape(date(row.returnDate))}</span><div><strong>${escape(row.car ? `${row.car.make} ${row.car.model}` : row.carId)}</strong><br><span class="section-note">${escape(row.customerName)} · ${escape(row.bookingId)}</span></div><span class="badge">${escape(row.car?.city || "Confirmed")}</span></article>`).join("") : '<p class="empty">No confirmed rentals this month.</p>';
        renderCalendar(grid, data);
    } catch (e) { host.innerHTML = `<p class="empty">${escape(e.message)}</p>`; grid.innerHTML = `<p class="empty">${escape(e.message)}</p>`; }
}
function monthDateKey(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function localDateKey(value) { const d = new Date(value); return Number.isNaN(d.getTime()) ? "" : monthDateKey(d); }
function renderCalendar(host, rows) {
    const weekdays = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(day => `<div role="columnheader">${day}</div>`).join("");
    const start = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1); start.setDate(1 - start.getDay());
    const cells = Array.from({length:42}, (_,i) => { const d = new Date(start); d.setDate(start.getDate()+i); const key = monthDateKey(d); const events = rows.filter(r => key >= localDateKey(r.pickupDate) && key <= localDateKey(r.returnDate)); return `<div class="month-day${d.getMonth()===calendarMonth.getMonth()?"":" outside"}" role="gridcell" aria-label="${escape(d.toLocaleDateString("en-IN"))}${events.length?`, ${events.length} confirmed rental(s)`:""}"><strong>${d.getDate()}</strong>${events.slice(0,2).map(r=>`<span class="day-booking" title="${escape(r.bookingId)} · ${escape(r.car?.make||r.carId)}">${escape(r.car?.make||r.carId)} · ${escape(r.customerName||"")}</span>`).join("")}${events.length>2?`<span class="day-booking">+${events.length-2} more</span>`:""}</div>`; }).join("");
    host.innerHTML = weekdays + cells;
}

function safeCarImage(path) {
    const value = String(path || "").trim();
    if (/^https?:\/\//i.test(value) || value.startsWith("/")) return value;
    if (/^(uploads\/cars|uploads\\cars)\//i.test(value)) return `/${value.replaceAll("\\", "/")}`;
    return "";
}
function showCarDetails(car) {
    const dialog = document.getElementById("carDialog"), host = document.getElementById("carDialogContent");
    const photos = [...new Set([car.mainImage, ...(car.images || [])].filter(Boolean))];
    const photoMarkup = photos.length ? photos.map((path,index) => { const src=safeCarImage(path); return src ? `<img src="${escape(src)}" alt="${escape(car.make)} ${escape(car.model)} photo ${index+1}" loading="lazy" onerror="this.hidden=true">` : ""; }).join("") : '<p class="empty">No listing photos stored.</p>';
    const facts = [["Car ID",car.carId],["Owner",car.ownerId?.name||car.ownerId?.email],["Category",car.category],["Year",car.year],["Seats",car.seats],["Fuel",car.fuelType],["Transmission",car.transmission],["Price per day",cash(car.dailyPrice)],["Location",[car.city,car.state].filter(Boolean).join(", ")],["Status",car.status],["Rating",car.rating],["Completed trips",car.totalTrips],["Description",car.description||"—"]];
    host.innerHTML = `<h2>${escape(car.year)} ${escape(car.make)} ${escape(car.model)}</h2><div class="photo-grid">${photoMarkup}</div><dl class="dialog-facts">${facts.map(([label,value])=>`<div><dt>${escape(label)}</dt><dd>${escape(value??"—")}</dd></div>`).join("")}</dl>`;
    dialog.showModal();
}
async function loadDrivers() {
    const host = document.getElementById("driversList"); host.innerHTML = '<p class="empty">Loading driver profiles…</p>';
    try { const { data } = await api("/api/drivers/admin"); host.innerHTML = data.length ? data.map(d => `<article class="card"><span class="badge">${escape((d.status || "unknown").replaceAll("_", " "))}</span><strong>${escape(d.userId?.name || "Driver")}</strong><span>${escape(d.userId?.email || "")} · ${escape(d.userId?.phone || "")}</span><span>License ${escape(d.licenseNumber || "—")} · expires ${escape(date(d.licenseExpiry))}</span><span>${escape(d.city || "")}</span>${driverAction(d)}</article>`).join("") : '<p class="empty">No driver applications.</p>'; } catch (e) { host.innerHTML = `<p class="empty">${escape(e.message)}</p>`; }
}
function driverAction(d) { const status = d.status === "pending_review" ? "active" : d.status === "active" ? "suspended" : d.status === "suspended" ? "active" : ""; if (!status) return ""; const text = status === "active" ? (d.status === "pending_review" ? "Approve" : "Reactivate") : "Suspend"; return `<button class="form-control" data-driver="${escape(d._id)}" data-status="${status}">${text}</button>`; }
document.getElementById("driversList").addEventListener("click", async e => { const b = e.target.closest("button[data-driver]"); if (!b) return; if (b.dataset.status === "suspended" && !confirm("Suspend this driver?")) return; b.disabled = true; try { await api(`/api/drivers/${encodeURIComponent(b.dataset.driver)}/review`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: b.dataset.status }) }); await loadDrivers(); } catch (err) { setNotice(err.message, "error"); b.disabled = false; } });

async function loadRefunds() {
    const host = document.getElementById("refundList"); host.innerHTML = '<p class="empty">Loading refund requests…</p>';
    try { const { data } = await api("/api/payments/refunds/pending"); host.innerHTML = data.length ? data.map(r => { const remaining=Math.max(0,(Number(r.totalAmount||0)*100-Number(r.refundedAmountPaise||0))/100); return `<article class="card"><span class="badge">${escape(r.refundStatus || "pending review")}</span><strong>${escape(r.bookingId)} · ${escape(r.carId)}</strong><span>${escape(r.customerName)} · ${escape(r.customerEmail)}</span><span>Amount paid ${escape(cash(r.totalAmount))} · Already refunded ${escape(cash((r.refundedAmountPaise || 0) / 100))}</span><span>${escape(r.refundReason || "No reason supplied")}</span><label>Refund amount (INR)<input class="form-control" type="number" min="0.01" step="0.01" max="${remaining.toFixed(2)}" value="${remaining.toFixed(2)}" data-amount="${escape(r.bookingId)}"></label><label>Admin note<input class="form-control" maxlength="500" data-note="${escape(r.bookingId)}"></label><div>${r.refundStatus === "processing" ? `<button class="form-control" data-refund="refresh" data-id="${escape(r.bookingId)}">Refresh status</button>` : `<button class="form-control" data-refund="refund" data-id="${escape(r.bookingId)}">${r.refundStatus === "failed" ? "Retry refund" : "Approve & refund"}</button>${r.refundStatus === "failed" || r.status === "cancelled" ? "" : `<button class="form-control" data-refund="reject" data-id="${escape(r.bookingId)}">Reject</button>`}`}</div></article>`; }).join("") : '<p class="empty">No refund requests need review.</p>'; } catch (e) { host.innerHTML = `<p class="empty">${escape(e.message)}</p>`; }
}
document.getElementById("refundList").addEventListener("click", async e => {
    const b = e.target.closest("button[data-refund]"); if (!b) return; const id = b.dataset.id, action = b.dataset.refund;
    if (action === "refund" && !confirm(`Submit refund for booking ${id} to Razorpay?`)) return;
    if (action === "reject" && !confirm(`Reject refund request for booking ${id}?`)) return;
    const amount = Math.round(Number(document.querySelector(`[data-amount="${CSS.escape(id)}"]`)?.value) * 100);
    const note = document.querySelector(`[data-note="${CSS.escape(id)}"]`)?.value || "";
    b.disabled = true; try { const result = await api(`/api/payments/refunds/${encodeURIComponent(id)}/${action === "refresh" ? "refresh" : "review"}`, { method: action === "refresh" ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, ...(action === "refresh" ? {} : { body: JSON.stringify({ decision: action, amountPaise: action === "refund" ? amount : undefined, note }) }) }); setNotice(result.message || "Refund request updated.", "success"); await loadRefunds(); } catch (err) { setNotice(err.message, "error"); b.disabled = false; }
});

async function loadActivity() {
    const host = document.getElementById("activityTable"); host.innerHTML = '<p class="empty">Loading activity…</p>';
    try { const { data, pagination } = await api(`/api/admin/activity?page=${page.activity}&limit=25`); host.innerHTML = simpleTable(data.map(row => ({ admin: row.adminId?.email || "—", action: row.action, method: row.method, path: row.path, result: row.statusCode, date: date(row.createdAt) }))); renderSimplePager("activityPager", pagination, () => { page.activity--; loadActivity(); }, () => { page.activity++; loadActivity(); }); } catch (e) { host.innerHTML = `<p class="empty">${escape(e.message)}</p>`; }
}
function simpleTable(rows) { if (!rows.length) return '<p class="empty">No admin actions have been recorded yet.</p>'; const keys = Object.keys(rows[0]); return `<div class="table-wrap"><table class="table"><thead><tr>${keys.map(k => `<th>${escape(k)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${keys.map(k => `<td>${escape(r[k])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`; }
function renderSimplePager(id, p, prevFn, nextFn) { const host = document.getElementById(id); host.replaceChildren(); const prev = document.createElement("button"); prev.textContent = "Previous"; prev.disabled = p.page <= 1; prev.onclick = prevFn; const t = document.createElement("span"); t.textContent = `Page ${p.page} of ${Math.max(1, p.pages)}`; const next = document.createElement("button"); next.textContent = "Next"; next.disabled = p.page >= p.pages; next.onclick = nextFn; host.append(prev, t, next); }

async function exportRows(kind) {
    const c = configs[kind]; if (!c) return;
    setNotice("Preparing the filtered CSV export…");
    let rows = [];
    try {
        const prefixes = { fleet: "fleet", bookings: "booking", accounts: "account", payments: "payment" }, prefix = prefixes[kind];
        const base = new URLSearchParams({ limit: "100" });
        const q = document.getElementById(`${prefix}Q`)?.value.trim(), status = document.getElementById(`${prefix}Status`)?.value;
        if (q) base.set("q", q); if (status) base.set("status", status);
        const category = kind === "fleet" ? document.getElementById("fleetCategory")?.value : "";
        if (category) base.set("category", category);
        const datePrefix = kind === "bookings" || kind === "payments" ? prefix : null;
        const from = datePrefix && document.getElementById(`${datePrefix}From`)?.value, to = datePrefix && document.getElementById(`${datePrefix}To`)?.value;
        if (from) base.set("from", from); if (to) base.set("to", to);
        let current = 1, pages = 1;
        do { const params = new URLSearchParams(base); params.set("page", String(current)); const result = await api(`${c.url}?${params}`); rows.push(...result.data); pages = result.pagination.pages; current++; } while (current <= pages);
    } catch (error) { setNotice(error.message, "error"); return; }
    if (!rows.length) { setNotice("No matching records to export.", "error"); return; }
    const fields = configs[kind].fields; const csvValue = (row, field) => {
        let v = row[field]; if (field === "vehicle") v = `${row.year || ""} ${row.make || ""} ${row.model || ""}`.trim(); if (field === "owner") v = row.ownerId?.email || row.ownerId?.name; if (field === "location") v = [row.city, row.state].filter(Boolean).join(", "); if (field === "customer") v = `${row.customerName || ""} ${row.customerEmail || row.customerPhone || ""}`; if (field === "dates") v = `${date(row.pickupDate)} to ${date(row.returnDate)}`; if (["createdAt", "paidAt"].includes(field)) v = v ? date(v) : ""; let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replaceAll('"', '""')}"`;
    };
    const csv = [fields, ...rows.map(row => fields.map(field => csvValue(row, field)))].map(line => line.join(",")).join("\r\n"); const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }); const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `saarthi-${kind}-${new Date().toISOString().slice(0,10)}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); setNotice(`Exported ${rows.length} ${kind} record(s).`, "success");
}

initialize();
