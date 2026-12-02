"use strict";

const form = document.getElementById("adminLoginForm");
const button = document.getElementById("adminLoginButton");
const message = document.getElementById("adminLoginMessage");
const passwordInput = document.getElementById("adminPassword");
const passwordToggle = document.getElementById("toggleAdminPassword");

passwordToggle.addEventListener("click", () => {
    const showPassword = passwordInput.type === "password";
    passwordInput.type = showPassword ? "text" : "password";
    passwordToggle.textContent = showPassword ? "Hide" : "Show";
    passwordToggle.setAttribute("aria-pressed", String(showPassword));
});

form.addEventListener("submit", async event => {
    event.preventDefault();
    button.disabled = true;
    message.textContent = "Signing in…";
    message.dataset.state = "";
    try {
        const response = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email: form.elements.email.value.trim(),
                password: form.elements.password.value
            })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success) throw new Error(result.message || "Unable to sign in.");
        if (result.user?.role !== "admin") throw new Error("This account does not have administrator access.");
        localStorage.setItem("saarthiToken", result.token);
        localStorage.setItem("saarthiUser", JSON.stringify(result.user));
        window.location.replace("admin.html");
    } catch (error) {
        message.textContent = error.message;
        message.dataset.state = "error";
    } finally {
        button.disabled = false;
    }
});
