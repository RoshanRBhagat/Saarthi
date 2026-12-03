"use strict";

const loginForm = document.getElementById("driverLoginForm");
const registerForm = document.getElementById("driverRegisterForm");
const title = document.getElementById("driverAuthTitle");
const subtitle = document.getElementById("driverAuthSubtitle");
const message = document.getElementById("driverAuthMessage");
const modePrompt = document.getElementById("driverModePrompt");
const modeSwitch = document.getElementById("driverModeSwitch");
const signOutCurrent = document.getElementById("driverSignOutCurrent");
let isLoginMode = true;

function showMessage(text, state = "error") {
    message.textContent = text;
    message.dataset.state = state;
}

try {
    const token = localStorage.getItem("saarthiToken");
    const user = JSON.parse(localStorage.getItem("saarthiUser") || "{}");
    if (token && user.role === "driver") window.location.replace("driver.html");
    else if (token && user.role) {
        showMessage("You are signed in with a different account type. Sign out of that account before continuing as a driver.");
        signOutCurrent.classList.remove("hidden");
    }
} catch {
    localStorage.removeItem("saarthiUser");
}

modeSwitch.addEventListener("click", () => {
    isLoginMode = !isLoginMode;
    loginForm.classList.toggle("hidden", !isLoginMode);
    registerForm.classList.toggle("hidden", isLoginMode);
    title.textContent = isLoginMode ? "Sign in to your driver account" : "Create your driver account";
    subtitle.textContent = isLoginMode
        ? "Use the account registered with the Driver role."
        : "Your account will be registered with the Driver role automatically.";
    modePrompt.textContent = isLoginMode ? "New to Saarthi driving?" : "Already have a driver account?";
    modeSwitch.textContent = isLoginMode ? "Create a driver account" : "Sign in";
    showMessage("");
});

signOutCurrent.addEventListener("click", () => {
    localStorage.removeItem("saarthiToken");
    localStorage.removeItem("saarthiUser");
    signOutCurrent.classList.add("hidden");
    showMessage("You are signed out. You can now sign in or create a driver account.", "success");
});

if (new URLSearchParams(window.location.search).get("mode") === "register") modeSwitch.click();

document.querySelectorAll("[data-toggle-password]").forEach(button => {
    const input = document.getElementById(button.dataset.togglePassword);
    button.setAttribute("aria-controls", input.id);
    button.addEventListener("click", () => {
        const showing = input.type === "password";
        input.type = showing ? "text" : "password";
        button.textContent = showing ? "Hide" : "Show";
        button.setAttribute("aria-pressed", String(showing));
    });
});

async function submitAuth(endpoint, payload, button, expectedMessage) {
    button.disabled = true;
    showMessage(endpoint.endsWith("register") ? "Creating your driver account…" : "Signing you in…", "");
    try {
        const response = await fetch(`/api/auth/${endpoint}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success) throw new Error(result.message || "Unable to continue.");
        if (result.user?.role !== "driver") throw new Error(expectedMessage);
        localStorage.setItem("saarthiToken", result.token);
        localStorage.setItem("saarthiUser", JSON.stringify(result.user));
        showMessage("Success. Opening your driver portal…", "success");
        window.location.replace("driver.html");
    } catch (error) {
        showMessage(error.message || "Unable to continue.");
    } finally {
        button.disabled = false;
    }
}

loginForm.addEventListener("submit", event => {
    event.preventDefault();
    const button = document.getElementById("driverLoginButton");
    submitAuth("login", {
        email: loginForm.elements.email.value.trim(),
        password: loginForm.elements.password.value
    }, button, "This account is not registered as a driver. Create a driver account or sign in with the correct account.");
});

registerForm.addEventListener("submit", event => {
    event.preventDefault();
    const button = document.getElementById("driverRegisterButton");
    submitAuth("register", {
        name: registerForm.elements.name.value.trim(),
        email: registerForm.elements.email.value.trim(),
        phone: registerForm.elements.phone.value.trim(),
        password: registerForm.elements.password.value,
        role: "driver"
    }, button, "Unable to create the driver account.");
});
