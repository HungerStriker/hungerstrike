const authCard = document.querySelector("#auth-card");
const memberCard = document.querySelector("#member-card");
const alertBox = document.querySelector("#account-alert");
const memberAlert = document.querySelector("#member-alert");
let csrfToken = "";
let challengeId = "";
let oauthAvailable = false;
const signinPanel = document.querySelector("#signin-panel");
const signupPanel = document.querySelector("#signup-panel");
const verificationPanel = document.querySelector("#verification-panel");
const resetPanel = document.querySelector("#reset-panel");

function showError(message) {
  alertBox.textContent = message;
}

async function requestJson(path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  if (options.body) headers.set("Content-Type", "application/json");
  if (csrfToken) headers.set("X-CSRF-Token", csrfToken);
  const response = await fetch(path, { ...options, headers, credentials: "same-origin" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}

function selectTab(name) {
  const signIn = name === "signin";
  challengeId = "";
  document.querySelector(".account-tabs").hidden = false;
  verificationPanel.hidden = true;
  resetPanel.hidden = true;
  signinPanel.hidden = !signIn;
  signupPanel.hidden = signIn;
  document.querySelector("#oauth-options").hidden = !oauthAvailable;
  document.querySelector("#signin-tab").classList.toggle("is-active", signIn);
  document.querySelector("#signup-tab").classList.toggle("is-active", !signIn);
  document.querySelector("#signin-tab").setAttribute("aria-selected", String(signIn));
  document.querySelector("#signup-tab").setAttribute("aria-selected", String(!signIn));
  document.querySelector("#account-title").textContent = signIn ? "Your curiosity has a home." : "Join the community.";
  document.querySelector("#account-intro").textContent = signIn
    ? "Sign in to your free Hunger Strike account."
    : "Create your free member account to save your interests and hear about future community benefits.";
  alertBox.textContent = "";
}

document.querySelector("#signin-tab").addEventListener("click", () => selectTab("signin"));
document.querySelector("#signup-tab").addEventListener("click", () => selectTab("signup"));

function showVerification(id, message) {
  challengeId = id;
  signinPanel.hidden = true;
  signupPanel.hidden = true;
  verificationPanel.hidden = false;
  resetPanel.hidden = true;
  document.querySelector(".account-tabs").hidden = true;
  document.querySelector("#oauth-options").hidden = true;
  document.querySelector("#verification-message").textContent = message;
  document.querySelector("#verification-code").value = "";
  document.querySelector("#verification-code").focus();
}

function showReset() {
  challengeId = "";
  resetPanel.reset();
  document.querySelector("#reset-code-fields").hidden = true;
  document.querySelector("#reset-code").required = false;
  document.querySelector("#reset-password").required = false;
  document.querySelector("#reset-submit").firstChild.textContent = "Send reset code ";
  document.querySelector("#reset-message").textContent = "Enter the email address linked to your member account.";
  signinPanel.hidden = true;
  signupPanel.hidden = true;
  verificationPanel.hidden = true;
  resetPanel.hidden = false;
  document.querySelector(".account-tabs").hidden = true;
  document.querySelector("#oauth-options").hidden = true;
}

async function showMemberAccount(session) {
  if (session.role === "admin") {
    window.location.replace("/admin");
    return;
  }
  authCard.hidden = true;
  memberCard.hidden = false;
  document.querySelector("#member-email").textContent = session.email;
  for (const input of document.querySelectorAll("#member-preferences input[name='goals']")) {
    input.checked = session.goals.includes(input.value);
  }
}

async function initialize() {
  try {
    const [session, services] = await Promise.all([
      requestJson("/api/session"),
      requestJson("/api/services"),
    ]);
    csrfToken = session.csrfToken || "";
    if (session.authenticated) await showMemberAccount(session);
    oauthAvailable = services.googleEnabled || services.githubEnabled;
    document.querySelector("#google-signin").hidden = !services.googleEnabled;
    document.querySelector("#github-signin").hidden = !services.githubEnabled;
    document.querySelector("#oauth-options").hidden = !oauthAvailable;
    document.querySelector("#member-updates-status").textContent = services.emailEnabled
      ? "Community email updates are configured. You can unsubscribe whenever you like."
      : "Community email updates are being prepared and are not being sent yet.";
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth");
    if (authError === "failed") showError("Sign-in was cancelled or could not be completed. Please try again.");
    if (authError === "email-error") showError("Could not send a verification email. Please try again later.");
    if (params.get("challenge")) {
      showVerification(
        params.get("challenge"),
        "Enter the five-digit code sent to your email to finish signing in.",
      );
      window.history.replaceState({}, "", "/account");
    }
  } catch (error) {
    showError(error.message);
  }
}

document.querySelector("#signin-panel").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type='submit']");
  const formData = new FormData(form);
  button.disabled = true;
  showError("");
  try {
    const result = await requestJson("/api/login", {
      method: "POST",
      body: JSON.stringify({ email: formData.get("email"), password: formData.get("password") }),
    });
    showVerification(result.challengeId, result.message);
  } catch (error) {
    showError(error.message || "Unable to sign in right now.");
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#signup-panel").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type='submit']");
  const formData = new FormData(form);
  button.disabled = true;
  showError("");
  try {
    const result = await requestJson("/api/register", {
      method: "POST",
      body: JSON.stringify({
        email: formData.get("email"),
        password: formData.get("password"),
        goals: formData.getAll("goals"),
        consent: formData.get("consent") === "on",
        website: formData.get("website"),
      }),
    });
    showVerification(result.challengeId, result.message);
  } catch (error) {
    showError(error.message || "Unable to create your account right now.");
  } finally {
    button.disabled = false;
  }
});

verificationPanel.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = verificationPanel.querySelector("button[type='submit']");
  button.disabled = true;
  try {
    const result = await requestJson("/api/verify-code", {
      method: "POST",
      body: JSON.stringify({
        challengeId,
        code: new FormData(verificationPanel).get("code"),
      }),
    });
    const session = await requestJson("/api/session");
    csrfToken = session.csrfToken || "";
    await showMemberAccount({ ...session, role: result.role, email: result.email });
  } catch (error) {
    showError(error.message || "That code could not be verified.");
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#verification-back").addEventListener("click", () => selectTab("signin"));

document.querySelector("#forgot-password").addEventListener("click", () => showReset());
document.querySelector("#reset-back").addEventListener("click", () => selectTab("signin"));
resetPanel.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(resetPanel);
  const button = document.querySelector("#reset-submit");
  button.disabled = true;
  try {
    if (!challengeId) {
      const result = await requestJson("/api/password-reset", {
        method: "POST",
        body: JSON.stringify({ email: formData.get("email") }),
      });
      challengeId = result.challengeId;
      document.querySelector("#reset-code-fields").hidden = false;
      document.querySelector("#reset-code").required = true;
      document.querySelector("#reset-password").required = true;
      document.querySelector("#reset-message").textContent = result.message;
      button.firstChild.textContent = "Update password ";
    } else {
      const result = await requestJson("/api/password-reset/verify", {
        method: "POST",
        body: JSON.stringify({
          challengeId,
          code: formData.get("code"),
          password: formData.get("password"),
        }),
      });
      challengeId = "";
      resetPanel.reset();
      document.querySelector("#reset-code-fields").hidden = true;
      document.querySelector("#reset-code").required = false;
      document.querySelector("#reset-password").required = false;
      button.firstChild.textContent = "Send reset code ";
      selectTab("signin");
      showError(result.message);
    }
  } catch (error) {
    showError(error.message || "Password reset could not be completed.");
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#member-preferences").addEventListener("submit", async (event) => {
  event.preventDefault();
  const goals = [...event.currentTarget.querySelectorAll("input[name='goals']:checked")].map((input) => input.value);
  try {
    await requestJson("/api/account", { method: "PUT", body: JSON.stringify({ goals }) });
    memberAlert.classList.add("is-success");
    memberAlert.textContent = "Your interests have been saved.";
  } catch (error) {
    memberAlert.classList.remove("is-success");
    memberAlert.textContent = error.message;
  }
});

async function signOut() {
  try {
    await requestJson("/api/logout", { method: "POST", body: "{}" });
    window.location.assign("/");
  } catch (error) {
    memberAlert.classList.remove("is-success");
    memberAlert.textContent = error.message;
  }
}

document.querySelector("#signout-button").addEventListener("click", signOut);
document.querySelector("#unsubscribe-button").addEventListener("click", async () => {
  if (!window.confirm("Unsubscribe from community updates? Your account will remain available.")) return;
  try {
    await requestJson("/api/account", { method: "DELETE", body: "{}" });
    window.location.assign("/");
  } catch (error) {
    memberAlert.classList.remove("is-success");
    memberAlert.textContent = error.message;
  }
});

initialize();
