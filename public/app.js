const form = document.querySelector("#login-form");
const message = document.querySelector("#message");
const staffTab = document.querySelector("#staff-tab");
const adminTab = document.querySelector("#admin-tab");
const staffFields = document.querySelector("#staff-fields");
const adminFields = document.querySelector("#admin-fields");
const submitButton = document.querySelector("#submit-button");
let loginMode = "staff";

function setMode(mode) {
  loginMode = mode;
  const isAdmin = mode === "admin";
  staffFields.hidden = isAdmin;
  adminFields.hidden = !isAdmin;
  staffTab.classList.toggle("active", !isAdmin);
  adminTab.classList.toggle("active", isAdmin);
  staffTab.setAttribute("aria-pressed", String(!isAdmin));
  adminTab.setAttribute("aria-pressed", String(isAdmin));
  submitButton.textContent = isAdmin ? "Admin Sign in" : "Sign in";
  message.textContent = "";
}
staffTab.addEventListener("click", () => setMode("staff"));
adminTab.addEventListener("click", () => setMode("admin"));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Signing in…";
  message.style.color = "";
  const endpoint = loginMode === "admin" ? "/api/auth/admin-login" : "/api/auth/login";
  const body = loginMode === "admin"
    ? {
        phone: form.phone.value.trim(),
        password: form.adminPassword.value,
        secretCode: form.secretCode.value
      }
    : {
        username: form.username.value.trim(),
        password: form.password.value
      };
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Login failed");
    sessionStorage.setItem("bsa_token", data.token);
    message.textContent = `Signed in as ${data.user.role}. Dashboard modules are being built next.`;
    message.style.color = "#17633f";
  } catch (error) {
    message.textContent = error.message;
    message.style.color = "#9a3e32";
  }
});
