"use strict";

const form = document.getElementById("hostLoginForm");
const button = document.getElementById("hostLoginButton");
const message = document.getElementById("hostLoginMessage");
const passwordInput = document.getElementById("hostPassword");
const passwordToggle = document.getElementById("toggleHostPassword");

function showMessage(text, state = "error") {
    message.textContent = text;
    message.dataset.state = state;
}

try {
    const token = localStorage.getItem("saarthiToken");
    const user = JSON.parse(localStorage.getItem("saarthiUser") || "{}");
    if (token && user.role === "host") window.location.replace("host-dashboard.html");
} catch {
    localStorage.removeItem("saarthiUser");
}

passwordToggle.addEventListener("click", () => {
    const showPassword = passwordInput.type === "password";
    passwordInput.type = showPassword ? "text" : "password";
    passwordToggle.textContent = showPassword ? "Hide" : "Show";
    passwordToggle.setAttribute("aria-pressed", String(showPassword));
});

form.addEventListener("submit", async event => {
    event.preventDefault();
    button.disabled = true;
    showMessage("Signing you in…", "");

    try {
        const response = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: form.elements.email.value.trim(), password: form.elements.password.value })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success) throw new Error(result.message || "Unable to sign in.");
        if (result.user?.role !== "host") throw new Error("This account is not registered as a host. Sign in with a host account or create one first.");

        localStorage.setItem("saarthiToken", result.token);
        localStorage.setItem("saarthiUser", JSON.stringify(result.user));
        window.location.replace("host-dashboard.html");
    } catch (error) {
        showMessage(error.message || "Unable to sign in.");
    } finally {
        button.disabled = false;
    }
});
