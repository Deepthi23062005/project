import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { ApiResponse, PublicUser } from "../../shared/types";
import { ApiRequestError, apiRequest, jsonRequest } from "./api";

type DashboardResponse = ApiResponse;

export default function Dashboard() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [accounts, setAccounts] = useState<PublicUser[]>([]);
  const [message, setMessage] = useState("");
  const [messageSuccess, setMessageSuccess] = useState(false);
  const [accountQuery, setAccountQuery] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">(
    localStorage.getItem("vvTheme") === "dark" ? "dark" : "light"
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [editMessage, setEditMessage] = useState("");
  const [logoutMessage, setLogoutMessage] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const editDialog = useRef<HTMLDialogElement>(null);
  const logoutDialog = useRef<HTMLDialogElement>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const profileMenu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("vvTheme", theme);
  }, [theme]);

  useEffect(() => {
    function closeMenu(event: MouseEvent) {
      if (event.target instanceof Node && !profileMenu.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    function closeMenuOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("click", closeMenu);
    document.addEventListener("keydown", closeMenuOnEscape);
    return () => {
      document.removeEventListener("click", closeMenu);
      document.removeEventListener("keydown", closeMenuOnEscape);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const result = await apiRequest<DashboardResponse>("/api/profile");
        if (!result.user) throw new Error("The server returned an invalid profile.");
        if (!active) return;
        setUser(result.user);
        localStorage.setItem("vvUser", JSON.stringify(result.user));
        if (result.user.isAdmin) await loadAccounts(() => active);
      } catch (error) {
        if (!active) return;
        if (error instanceof ApiRequestError && error.status === 401) {
          localStorage.removeItem("vvUser");
          window.location.assign("/");
          return;
        }
        showMessage(error instanceof Error ? error.message : "Could not load your profile.", false);
      }
    }

    void loadProfile();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const dialogs = [editDialog.current, logoutDialog.current, deleteDialog.current];
    return () => {
      for (const dialog of dialogs) {
        if (dialog?.open) dialog.close();
      }
    };
  }, []);

  const filteredAccounts = useMemo(() => {
    const query = accountQuery.trim().toLowerCase();
    return accounts.filter((account) =>
      [account.name, account.email, account.dept].some((value) =>
        value.toLowerCase().includes(query)
      )
    );
  }, [accounts, accountQuery]);

  function showMessage(text: string, success: boolean) {
    setMessage(text);
    setMessageSuccess(success);
  }

  async function loadAccounts(isActive: () => boolean = () => true): Promise<void> {
    const result = await apiRequest<DashboardResponse>("/api/users");
    if (!result.users) throw new Error("The server returned an invalid account list.");
    if (isActive()) setAccounts(result.users);
  }

  function openEditProfile() {
    setMenuOpen(false);
    setEditMessage("");
    editDialog.current?.showModal();
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    setEditMessage("");
    const form = event.currentTarget;
    const values = new FormData(form);

    try {
      const result = await apiRequest<DashboardResponse>(
        "/api/profile",
        jsonRequest("PATCH", {
          name: String(values.get("name") ?? ""),
          email: String(values.get("email") ?? ""),
          dept: String(values.get("dept") ?? ""),
        })
      );
      if (!result.user) throw new Error("The server returned an invalid profile.");
      setUser(result.user);
      localStorage.setItem("vvUser", JSON.stringify(result.user));
      editDialog.current?.close();
      if (result.user.isAdmin) await loadAccounts();
      showMessage(result.message, true);
    } catch (error) {
      const text = error instanceof Error ? error.message : "Could not update your profile.";
      setEditMessage(text);
    } finally {
      setSavingProfile(false);
    }
  }

  async function logout() {
    setBusyAction(true);
    setLogoutMessage("");
    try {
      await apiRequest<DashboardResponse>("/api/logout", jsonRequest("POST"));
      localStorage.removeItem("vvUser");
      window.location.assign("/");
    } catch (error) {
      setLogoutMessage(error instanceof Error ? error.message : "Could not logout. Please try again.");
    } finally {
      setBusyAction(false);
    }
  }

  async function deleteOwnAccount() {
    setBusyAction(true);
    try {
      await apiRequest<DashboardResponse>("/api/delete-account", jsonRequest("DELETE"));
      localStorage.removeItem("vvUser");
      window.location.assign("/?accountDeleted=1");
    } catch (error) {
      deleteDialog.current?.close();
      showMessage(error instanceof Error ? error.message : "Could not delete your account.", false);
    } finally {
      setBusyAction(false);
    }
  }

  async function deleteAccount(account: PublicUser) {
    if (!window.confirm("Are you sure you want to delete this account? This action cannot be undone.")) {
      return;
    }
    setDeletingId(account.id);
    try {
      const result = await apiRequest<DashboardResponse>(
        `/api/users/${encodeURIComponent(account.id)}`,
        jsonRequest("DELETE")
      );
      if (account.id === user?.id) {
        localStorage.removeItem("vvUser");
        window.location.assign("/");
        return;
      }
      await loadAccounts();
      showMessage(result.message, true);
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Could not delete the account.", false);
    } finally {
      setDeletingId(null);
    }
  }

  const today = new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());
  const loginTime = new Intl.DateTimeFormat("en", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date());

  return (
    <div className="dashboard-card">
      <nav className="dashboard-nav" aria-label="Dashboard navigation">
        <h1 className="dashboard-brand">
          <span className="brand-mark" aria-hidden="true">v<span>.</span></span>
          <span className="brand-wordmark">vv<span>space</span></span>
        </h1>
        <div className="dashboard-nav-context">
          <span>Workspace</span><span className="nav-context-divider">/</span><strong>Overview</strong>
        </div>
        <button
          className="theme-toggle"
          type="button"
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}
        >
          <span className="theme-icon" aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>
          <span className="theme-label">{theme === "dark" ? "Light" : "Dark"}</span>
        </button>
        <div className="profile-menu" ref={profileMenu}>
          <button
            className="profile-menu-trigger"
            type="button"
            aria-label="Open profile menu"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="profile-avatar" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 12a4.25 4.25 0 1 0 0-8.5 4.25 4.25 0 0 0 0 8.5Z" />
                <path d="M4.5 20.25a7.5 7.5 0 0 1 15 0" />
              </svg>
              <span className="profile-presence"></span>
            </span>
            <span className="profile-menu-label">Profile</span>
            <svg className="profile-chevron" viewBox="0 0 20 20" aria-hidden="true">
              <path d="m5 7.5 5 5 5-5" />
            </svg>
          </button>
          {menuOpen && (
            <div className="profile-dropdown" role="menu">
              <button type="button" role="menuitem" onClick={openEditProfile}>Edit Profile</button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setLogoutMessage("");
                  logoutDialog.current?.showModal();
                }}
              >
                Logout
              </button>
            </div>
          )}
        </div>
      </nav>

      <main className="dashboard-content">
        <section className="dashboard-overview dashboard-hero" aria-label="Account overview">
          <div className="hero-decoration hero-decoration-one" aria-hidden="true"></div>
          <div className="hero-decoration hero-decoration-two" aria-hidden="true"></div>
          <div className="hero-copy">
            <p className="dashboard-eyebrow">YOUR PERSONAL SPACE</p>
            <div className="hero-greeting">
              <span className="hero-avatar" aria-hidden="true">{user?.name.charAt(0).toUpperCase() ?? "V"}</span>
              <div>
                <p className="welcome">Hello, <strong>{user?.name ?? "..."}</strong> <span aria-hidden="true">✦</span></p>
                <p className="dashboard-date">{today}</p>
              </div>
            </div>
            <p className="hero-quote">“Great things are done by a series of small things brought together.”</p>
            <p className="hero-quote-author">— Vincent van Gogh</p>
            <div className="hero-contact">
              <span>{user?.email}</span>
              <span className="hero-contact-divider" aria-hidden="true"></span>
              <span>Department <strong>{user?.dept || "Not set"}</strong></span>
            </div>
          </div>
          <div className="hero-side-note" aria-hidden="true">
            <span className="hero-side-note-icon">✧</span>
            <span className="hero-side-note-title">Make today<br />count</span>
            <span className="hero-side-note-caption">one idea at a time</span>
          </div>
        </section>

        <div className="dashboard-section-heading">
          <div><p className="panel-kicker">THE SNAPSHOT</p><h2>Your progress at a glance</h2></div>
          <span className="section-heading-note">Small steps, bright ideas <span aria-hidden="true">✦</span></span>
        </div>
        <section className="dashboard-stats" aria-label="Dashboard summary">
          <article className="stat-card stat-card-primary">
            <span className="stat-icon" aria-hidden="true">✓</span>
            <div><strong>Active</strong><span>Account status</span></div>
          </article>
          <article className="stat-card stat-card-blue">
            <span className="stat-icon" aria-hidden="true">☆</span>
            <div><strong>5 Days</strong><span>Login streak</span></div>
          </article>
          <article className="stat-card stat-card-coral">
            <span className="stat-icon" aria-hidden="true">◷</span>
            <div><strong>Today, {loginTime}</strong><span>Last login</span></div>
          </article>
          <article className="stat-card stat-card-purple">
            <span className="stat-icon" aria-hidden="true">✦</span>
            <div><strong>{user?.isAdmin ? "Admin" : "Member"}</strong><span>Account role</span></div>
          </article>
        </section>

        <section className="completion-card" aria-label="Profile completion">
          <div className="completion-copy"><span className="completion-icon" aria-hidden="true">✦</span><div><h2>Profile completion</h2><p>You’re off to a great start. Add a little more to your profile.</p></div></div>
          <div className="completion-progress"><div className="completion-progress-label"><span>Profile strength</span><strong>80%</strong></div><div className="completion-track" role="progressbar" aria-label="Profile completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={80}><span /></div></div>
        </section>

        <section className="dashboard-panels" aria-label="Activity and quick actions">
          <article className="dashboard-panel activity-panel" id="recentActivity">
            <div className="panel-heading"><div><p className="panel-kicker">YOUR JOURNEY</p><h2>Recent activity</h2></div><span className="panel-heading-icon" aria-hidden="true">◷</span></div>
            <ol className="activity-timeline">
              <li className="activity-item"><span className="activity-marker activity-marker-violet" aria-hidden="true">✓</span><div><strong>Signed in to your account</strong><p>Today <span>·</span> Just now</p></div><span className="activity-status">Now</span></li>
              <li className="activity-item"><span className="activity-marker activity-marker-blue" aria-hidden="true">◎</span><div><strong>Profile is looking good</strong><p>Your details are up to date</p></div></li>
              <li className="activity-item"><span className="activity-marker activity-marker-pink" aria-hidden="true">▤</span><div><strong>Welcome to VV Login</strong><p>Your account is ready to go</p></div></li>
            </ol>
          </article>
          <article className="dashboard-panel quick-actions-panel">
            <div className="panel-heading"><div><p className="panel-kicker">AT YOUR FINGERTIPS</p><h2>Quick actions</h2></div><span className="panel-heading-icon panel-heading-icon-warm" aria-hidden="true">✧</span></div>
            <div className="quick-actions-list">
              <button className="quick-action" type="button" onClick={openEditProfile}><span className="quick-action-icon quick-action-violet" aria-hidden="true">✎</span><span className="quick-action-copy"><strong>Edit profile</strong><span>Update your personal details</span></span><span className="quick-action-arrow" aria-hidden="true">↗</span></button>
              <button className="quick-action" type="button" disabled><span className="quick-action-icon quick-action-blue" aria-hidden="true">▣</span><span className="quick-action-copy"><strong>Change password</strong><span>Coming soon</span></span><span className="quick-action-arrow" aria-hidden="true">↗</span></button>
              <a className="quick-action" href="#recentActivity"><span className="quick-action-icon quick-action-pink" aria-hidden="true">⌁</span><span className="quick-action-copy"><strong>View activity</strong><span>See your latest account updates</span></span><span className="quick-action-arrow" aria-hidden="true">↗</span></a>
              <button className="quick-action" type="button" onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}><span className="quick-action-icon quick-action-amber" aria-hidden="true">☼</span><span className="quick-action-copy"><strong>Settings</strong><span>Adjust your dashboard appearance</span></span><span className="quick-action-arrow" aria-hidden="true">↗</span></button>
            </div>
          </article>
        </section>

        <div className="dashboard-actions">
          <button className="btn delete-account-btn" type="button" onClick={() => deleteDialog.current?.showModal()}>Delete Account</button>
        </div>

        {user?.isAdmin && (
          <section id="accountManagement" aria-labelledby="accountsHeading">
            <div className="account-section-header">
              <div><h2 id="accountsHeading">User Accounts</h2><p className="account-count" aria-live="polite">{accountQuery ? `Showing ${filteredAccounts.length} of ${accounts.length} accounts` : `${accounts.length} ${accounts.length === 1 ? "account" : "accounts"}`}</p></div>
              <label className="account-search"><span className="visually-hidden">Search accounts</span><input type="search" placeholder="Search accounts" autoComplete="off" value={accountQuery} onChange={(event) => setAccountQuery(event.target.value)} /></label>
            </div>
            {filteredAccounts.length === 0 && <p className="account-search-empty">{accountQuery ? "No accounts match your search." : "No accounts to display."}</p>}
            <ul className="account-list">
              {filteredAccounts.map((account) => (
                <li className="account-item" key={account.id}>
                  <div className="account-details"><strong>{account.name}</strong><span>{account.email}</span><span>Dept: {account.dept || "Not set"}</span></div>
                  <button className="delete-btn" type="button" disabled={deletingId === account.id} onClick={() => void deleteAccount(account)}>{deletingId === account.id ? "Deleting..." : "Delete"}</button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p id="dashboardMessage" className={message ? (messageSuccess ? "success" : "error") : ""} role="status" aria-live="polite">{message}</p>
      </main>

      <dialog ref={editDialog} onClose={() => setEditMessage("")}>
        <h2>Edit Profile</h2>
        <form key={`${user?.id ?? ""}:${user?.email ?? ""}`} onSubmit={saveProfile}>
          <label htmlFor="editProfileName">Full Name</label><input id="editProfileName" name="name" type="text" maxLength={100} defaultValue={user?.name ?? ""} required />
          <label htmlFor="editProfileEmail">Email</label><input id="editProfileEmail" name="email" type="email" maxLength={254} defaultValue={user?.email ?? ""} required />
          <label htmlFor="editProfileDept">Department</label><input id="editProfileDept" name="dept" type="text" maxLength={50} defaultValue={user?.dept ?? ""} required />
          <p className={editMessage ? "error" : ""} role="status" aria-live="polite">{editMessage}</p>
          <div className="dialog-actions"><button type="button" className="dialog-cancel-btn" onClick={() => editDialog.current?.close()}>Cancel</button><button type="submit" className="save-btn" disabled={savingProfile}>{savingProfile ? "Saving..." : "Save Changes"}</button></div>
        </form>
      </dialog>

      <dialog ref={logoutDialog} onClose={() => setLogoutMessage("")}>
        <h2>Log out?</h2><p>Are you sure you want to log out?</p>
        <p className={logoutMessage ? "error" : ""} role="status" aria-live="polite">{logoutMessage}</p>
        <div className="dialog-actions"><button type="button" className="dialog-cancel-btn" onClick={() => logoutDialog.current?.close()}>Cancel</button><button type="button" className="delete-btn" disabled={busyAction} onClick={() => void logout()}>{busyAction ? "Please wait..." : "Confirm Logout"}</button></div>
      </dialog>

      <dialog ref={deleteDialog}>
        <h2>Delete Account</h2><p>Are you sure you want to permanently delete your account? This action cannot be undone.</p>
        <div className="dialog-actions"><button type="button" className="dialog-cancel-btn" onClick={() => deleteDialog.current?.close()}>Cancel</button><button type="button" className="delete-btn" disabled={busyAction} onClick={() => void deleteOwnAccount()}>{busyAction ? "Deleting..." : "Confirm Delete"}</button></div>
      </dialog>
    </div>
  );
}
