import { useEffect, useState, type FormEvent } from "react";
import type { ApiResponse, LoginBody, SignupBody } from "../../shared/types";
import { apiRequest, jsonRequest } from "./api";

export default function Auth() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showSignupPassword, setShowSignupPassword] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("accountDeleted") === "1") {
      setMessage("Your account was deleted successfully.");
      setSuccess(true);
      window.history.replaceState(null, "", window.location.pathname);
    }
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");

    const form = event.currentTarget;
    const values = new FormData(form);
    const isSignup = mode === "signup";
    const body: SignupBody | LoginBody = isSignup
      ? {
          name: String(values.get("name") ?? ""),
          email: String(values.get("email") ?? ""),
          dept: String(values.get("dept") ?? ""),
          password: String(values.get("password") ?? ""),
        }
      : {
          email: String(values.get("email") ?? ""),
          password: String(values.get("password") ?? ""),
        };

    try {
      const result = await apiRequest<ApiResponse>(
        isSignup ? "/api/signup" : "/api/login",
        jsonRequest("POST", body)
      );
      setMessage(result.message);
      setSuccess(true);
      if (isSignup) {
        form.reset();
        window.setTimeout(() => {
          setMode("login");
          setMessage("Account created. Please login.");
          setSuccess(true);
        }, 1200);
      } else {
        window.setTimeout(() => window.location.assign("/dashboard"), 600);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Cannot reach the server. Is it running?");
      setSuccess(false);
    } finally {
      setBusy(false);
    }
  }

  function changeMode(nextMode: "login" | "signup") {
    setMode(nextMode);
    setMessage("");
  }

  return (
    <main className="auth-shell">
      <section className="auth-intro" aria-label="About VV Login">
        <span className="auth-brand-mark" aria-hidden="true">V</span>
        <p className="auth-kicker">WELCOME TO VV</p>
        <h1>Your space,<br />all in one place.</h1>
        <p>Sign in securely to manage your profile and stay connected with your account.</p>
        <div className="auth-feature-list" aria-label="Account features">
          <span>Secure sign in</span>
          <span>Personal dashboard</span>
        </div>
      </section>

      <section className="card auth-card">
        <h2>{mode === "login" ? "Welcome back" : "Create an account"}</h2>
        <p className="auth-subtitle">Choose an option to continue</p>
        <div className="tabs" role="tablist" aria-label="Authentication options">
          <button
            className={`tab${mode === "login" ? " active" : ""}`}
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            onClick={() => changeMode("login")}
          >
            Login
          </button>
          <button
            className={`tab${mode === "signup" ? " active" : ""}`}
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            onClick={() => changeMode("signup")}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={submit}>
          {mode === "signup" && (
            <>
              <label htmlFor="signupName">Full Name</label>
              <input id="signupName" name="name" type="text" placeholder="Your name" required />
            </>
          )}

          <label htmlFor={`${mode}Email`}>Email address</label>
          <div className="input-shell">
            <input
              id={`${mode}Email`}
              name="email"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </div>

          {mode === "signup" && (
            <>
              <label htmlFor="signupDept">Department</label>
              <input id="signupDept" name="dept" type="text" placeholder="e.g. CSE" required />
            </>
          )}

          <label htmlFor={`${mode}Password`}>Password</label>
          <div className="input-shell password-shell">
            <input
              id={`${mode}Password`}
              name="password"
              type={mode === "login"
                ? (showLoginPassword ? "text" : "password")
                : (showSignupPassword ? "text" : "password")}
              placeholder={mode === "login" ? "Enter your password" : "At least 6 characters"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={mode === "signup" ? 6 : undefined}
              required
            />
            <button
              className="password-toggle"
              type="button"
              aria-label={(mode === "login" ? showLoginPassword : showSignupPassword)
                ? "Hide password"
                : "Show password"}
              onClick={() => mode === "login"
                ? setShowLoginPassword((visible) => !visible)
                : setShowSignupPassword((visible) => !visible)}
            >
              {(mode === "login" ? showLoginPassword : showSignupPassword) ? "Hide" : "Show"}
            </button>
          </div>

          <button type="submit" className="btn" disabled={busy}>
            {busy ? "Please wait..." : mode === "login" ? "Login" : "Create Account"}
            <span aria-hidden="true"> →</span>
          </button>
        </form>

        <p id="message" className={message ? (success ? "success" : "error") : ""} role="status" aria-live="polite">
          {message}
        </p>
      </section>
    </main>
  );
}
