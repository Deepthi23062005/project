import { useEffect, useState, type FormEvent } from "react";
import type { ApiResponse, LoginBody, SignupBody } from "../../shared/types";
import { apiRequest, jsonRequest } from "./api";
import { Icon, type Theme } from "./DashboardShell";

export default function Auth() {
  const scannedAssetId = new URLSearchParams(window.location.search).get("assetId") ?? "";
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [loginAsOfficer, setLoginAsOfficer] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [scannedAsset, setScannedAsset] = useState<{ assetId: string; name: string; category: string; location: string } | null>(null);
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === "light" ? "light" : "dark"
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("repairloop-theme", theme);
  }, [theme]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("accountDeleted") === "1") {
      setMessage("Your account was deleted successfully.");
      setSuccess(true);
      window.history.replaceState(null, "", window.location.pathname);
    }
    if (scannedAssetId) {
      void apiRequest<ApiResponse>(`/api/public/assets/${encodeURIComponent(scannedAssetId)}`)
        .then((result) => {
          if (result.asset) setScannedAsset(result.asset);
        })
        .catch((error) => {
          setMessage(error instanceof Error ? error.message : "Could not load the scanned asset.");
          setSuccess(false);
        });
    }
  }, []);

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
          ...(loginAsOfficer ? { loginAs: "officer" as const } : {}),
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
        const destination = scannedAssetId
          ? `/dashboard?assetId=${encodeURIComponent(scannedAssetId)}`
          : "/dashboard";
        window.setTimeout(() => window.location.assign(destination), 600);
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
    setLoginAsOfficer(false);
    setMessage("");
  }

  return (
    <main className="auth-shell">
      <button
        type="button"
        className="auth-theme-toggle"
        aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}
      >
        <Icon name={theme === "dark" ? "sun" : "moon"} size={18} />
      </button>
      <section className="auth-intro" aria-label="About RepairLoop">
        <span className="auth-brand-mark" aria-hidden="true">RL</span>
        <p className="auth-kicker">AURA 2027 / REPAIRLOOP</p>
        <h1>Report.<br />Repair.<br />Verify.<br />Prevent.</h1>
        <p>Join a community-powered system for transparent infrastructure repair and accountability.</p>
        <div className="auth-feature-list" aria-label="RepairLoop complaint lifecycle">
          <span><i>01</i><strong>Report</strong></span>
          <span><i>02</i><strong>Repair</strong></span>
          <span><i>03</i><strong>Verify</strong></span>
          <span><i>04</i><strong>Prevent</strong></span>
        </div>
        <svg className="auth-network-art" viewBox="0 0 360 260" fill="none" aria-hidden="true">
          <g stroke="var(--aura-dark-border)" strokeWidth="1.5">
            <path d="M25 168 91 122l66 36 66-86 81 53" />
            <path d="m91 122 1 77m65-41 1 83m65-169 1 87m80-34 1 114" />
            <path d="M25 168h67l65-10 66-86 81 53" />
            <path d="M25 168v53h67m0-22h65m1 42h65m1-24h80" />
          </g>
          <g stroke="var(--aura-dark-border)" strokeWidth="1.25">
            <path d="M45 221v-28h18v28m49-22v-45h23v45m48 42v-62h23v62m48-24v-92h24v92m43 0v-52h20v52" />
            <path d="M50 201h8m62-35h13m52 11h13m53-44h14m42 45h10" />
          </g>
          <circle cx="25" cy="168" r="5" fill="var(--rl-accent)" />
          <circle cx="91" cy="122" r="4" fill="var(--rl-success)" />
          <circle cx="157" cy="158" r="4" fill="var(--rl-info)" />
          <circle cx="223" cy="72" r="5" fill="var(--rl-accent)" />
          <circle cx="304" cy="125" r="4" fill="var(--rl-warning)" />
        </svg>
      </section>

      <section className="card auth-card">
        <h2>{mode === "login" ? loginAsOfficer ? "Department officer sign-in" : "Welcome back" : "Create an account"}</h2>
        <p className="auth-subtitle">Choose an option to continue</p>
        {scannedAsset && (
          <p className="auth-subtitle">
            Reporting for {scannedAsset.name} ({scannedAsset.assetId}) · {scannedAsset.category} · {scannedAsset.location}
          </p>
        )}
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
          <button
            className={`tab${mode === "login" && loginAsOfficer ? " active" : ""}`}
            type="button"
            role="tab"
            aria-selected={mode === "login" && loginAsOfficer}
            onClick={() => {
              setMode("login");
              setLoginAsOfficer(true);
              setMessage("");
            }}
          >
            Officer Login
          </button>
        </div>

        <form onSubmit={submit}>
          {mode === "signup" && (
            <p className="auth-subtitle">Public signup creates citizen accounts only. Department officer accounts must be provisioned by an administrator.</p>
          )}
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
