const form = document.querySelector("#login-form");
const message = document.querySelector("#message");
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Signing in…";
  const body = {
    username: form.username.value.trim(),
    password: form.password.value
  };
  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Login failed");
    // Token is kept only for this browser tab in this starter. Production hardening
    // should move sessions to secure, HttpOnly cookies before public launch.
    sessionStorage.setItem("bsa_token", data.token);
    message.textContent = `Signed in as ${data.user.role}. Dashboard modules are being built next.`;
    message.style.color = "#17633f";
  } catch (error) {
    message.textContent = error.message;
    message.style.color = "#9a3e32";
  }
});
