import { useEffect, useState, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ApiResponse, DashboardAnalytics, PublicUser } from "../../shared/types";
import { ApiRequestError, apiRequest, jsonRequest } from "./api";
import { Card, CivicHeatmap, EmptyState, Icon, LoadingState, PageHeader, Toast, type Theme } from "./DashboardShell";

const statuses = ["Submitted", "Assigned", "In Progress", "Awaiting Verification", "Verified", "Reopened", "Closed"];

export default function Dashboard() {
  const scannedAssetId = new URLSearchParams(window.location.search).get("assetId") ?? "";
  const [user, setUser] = useState<PublicUser | null>(null);
  const [complaints, setComplaints] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [editingAsset, setEditingAsset] = useState<any | null>(null);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [recurring, setRecurring] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [dashboard, setDashboard] = useState<DashboardAnalytics | null>(null);
  const [impact, setImpact] = useState<any>(null);
  const [heatmap, setHeatmap] = useState<ApiResponse["heatmap"] | null>(null);
  const [heatmapCategory, setHeatmapCategory] = useState("");
  const [heatmapStatus, setHeatmapStatus] = useState("");
  const [heatmapSeverity, setHeatmapSeverity] = useState("");
  const [selectedHeatmapIssue, setSelectedHeatmapIssue] = useState<any>(null);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [profileBusy, setProfileBusy] = useState(false);
  const [tab, setTab] = useState(scannedAssetId ? "scan" : "overview");
  const [reportAssetId, setReportAssetId] = useState(scannedAssetId);
  const [reportCategory, setReportCategory] = useState("");
  const [reportLocation, setReportLocation] = useState("");
  const [assetLookup, setAssetLookup] = useState(scannedAssetId);
  const [complaintSearch, setComplaintSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [selectedComplaintId, setSelectedComplaintId] = useState("");
  const [theme, setTheme] = useState<Theme>(() => {
    const savedTheme = localStorage.getItem("repairloop-theme");
    if (savedTheme === "dark" || savedTheme === "light") return savedTheme;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem("repairloop-sidebar") === "collapsed"
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("repairloop-theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("repairloop-sidebar", sidebarCollapsed ? "collapsed" : "expanded");
  }, [sidebarCollapsed]);

  async function loadAll() {
    const profile = await apiRequest<ApiResponse>("/api/profile");
    if (!profile.user) throw new Error("Invalid profile response.");
    setUser(profile.user);

    const [complaintData, assetData, notificationData, impactData, dashboardData, heatmapData] = await Promise.all([
      apiRequest<ApiResponse>("/api/complaints"),
      apiRequest<ApiResponse>("/api/assets"),
      apiRequest<ApiResponse>("/api/notifications"),
      apiRequest<ApiResponse>("/api/community/impact"),
      apiRequest<ApiResponse>("/api/analytics/dashboard"),
      apiRequest<ApiResponse>("/api/heatmap"),
    ]);
    if (!dashboardData.dashboard) throw new Error("The server returned invalid dashboard analytics.");
    setComplaints(complaintData.complaints ?? []);
    setAssets(assetData.assets ?? []);
    setNotifications(notificationData.notifications ?? []);
    setImpact(impactData.impact ?? null);
    setDashboard(dashboardData.dashboard);
    setHeatmap(heatmapData.heatmap ?? null);

    if (profile.user.role === "citizen" && scannedAssetId) {
      const assetData = await apiRequest<ApiResponse>(`/api/assets/${encodeURIComponent(scannedAssetId)}`);
      if (!assetData.asset) throw new Error("The scanned asset was not found or is inactive.");
      setReportAssetId(assetData.asset.assetId);
      setAssetLookup(assetData.asset.assetId);
      setReportCategory(assetData.asset.category);
      setReportLocation(assetData.asset.location);
      setTab("report");
    } else if (scannedAssetId) {
      setTab("overview");
    }

    if (profile.user.role === "admin") {
      const [userData, analytics] = await Promise.all([
        apiRequest<ApiResponse>("/api/users"),
        apiRequest<ApiResponse>("/api/analytics/recurring"),
      ]);
      setUsers(userData.users ?? []);
      setRecurring(analytics.recurring ?? []);
      setSummary(analytics.summary ?? null);
    }
  }

  useEffect(() => {
    let active = true;
    void loadAll().catch((error) => {
      if (!active) return;
      if (error instanceof ApiRequestError && error.status === 401) {
        localStorage.removeItem("vvUser");
        window.location.assign(scannedAssetId ? `/?assetId=${encodeURIComponent(scannedAssetId)}` : "/");
        return;
      }
      setMessage(error instanceof Error ? error.message : "Could not load the dashboard.");
      setSuccess(false);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (tab !== "heatmap") return;
    const params = new URLSearchParams();
    if (heatmapCategory) params.set("category", heatmapCategory);
    if (heatmapStatus) params.set("status", heatmapStatus);
    if (heatmapSeverity) params.set("severity", heatmapSeverity);
    const query = params.toString();
    void apiRequest<ApiResponse>(`/api/heatmap${query ? `?${query}` : ""}`)
      .then((result) => setHeatmap(result.heatmap ?? null))
      .catch((error) => notify(error instanceof Error ? error.message : "Could not load the heatmap.", false));
  }, [tab, heatmapCategory, heatmapStatus, heatmapSeverity]);

  function notify(text: string, ok = true) {
    setMessage(text);
    setSuccess(ok);
  }

  async function logout() {
    try {
      await apiRequest<ApiResponse>("/api/logout", jsonRequest("POST"));
      localStorage.removeItem("vvUser");
      window.location.assign("/");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not log out. Please try again.", false);
    }
  }

  async function deleteAccount() {
    if (!window.confirm("Permanently delete your RepairLoop account?")) return;
    try {
      await apiRequest<ApiResponse>("/api/delete-account", jsonRequest("DELETE"));
      localStorage.removeItem("vvUser");
      window.location.assign("/?accountDeleted=1");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not delete your account.", false);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setProfileBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        "/api/profile",
        jsonRequest("PATCH", {
          name: String(values.get("name") ?? ""),
          email: String(values.get("email") ?? ""),
          dept: String(values.get("dept") ?? ""),
        })
      );
      if (!result.user) throw new Error("The server returned an invalid profile.");
      setUser(result.user);
      notify(result.message, true);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update your profile.", false);
    } finally {
      setProfileBusy(false);
    }
  }

  async function reportProblem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const requiredFields = [
      ["title", "problem title"],
      ["category", "category"],
      ["location", "location"],
      ["description", "description"],
    ] as const;
    const missingField = requiredFields.find(([name]) => {
      const value = data.get(name);
      return typeof value !== "string" || !value.trim();
    });
    if (missingField) {
      notify(`Please enter a ${missingField[1]}.`, false);
      return;
    }

    const photograph = data.get("photograph");
    if (!(photograph instanceof File) || photograph.size === 0) {
      notify("Please select a problem photograph.", false);
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(photograph.type)) {
      notify("Use a JPEG, PNG, or WebP photograph.", false);
      return;
    }
    if (photograph.size > 5 * 1024 * 1024) {
      notify("The photograph must be 5 MB or smaller.", false);
      return;
    }

    setBusy(true);
    try {
      const duplicateCheck = await apiRequest<ApiResponse>(
        "/api/complaints/duplicates",
        jsonRequest("POST", {
          title: String(data.get("title") ?? ""),
          description: String(data.get("description") ?? ""),
          category: String(data.get("category") ?? ""),
          location: String(data.get("location") ?? ""),
          assetId: String(data.get("assetId") ?? ""),
        })
      );
      const match = duplicateCheck.possibleDuplicates?.[0];
      if (match) {
        const supportExisting = window.confirm(
          `A possible matching report already exists: "${match.title}" at ${match.location} (${match.status}, ${match.supportCount} supports). OK adds your support to that issue; Cancel submits a separate report.`
        );
        if (supportExisting) {
          const supportResult = await apiRequest<ApiResponse>(
            `/api/complaints/${match._id}/support`,
            jsonRequest("POST")
          );
          notify(supportResult.message, true);
          form.reset();
          await loadAll();
          return;
        }
      }

      const response = await fetch("/api/complaints", {
        method: "POST",
        credentials: "include",
        body: data,
      });
      const result = await response.json() as ApiResponse;
      if (!response.ok) throw new Error(result.message || "Could not submit complaint.");
      notify(result.message, true);
      form.reset();
      if (!scannedAssetId) {
        setReportAssetId("");
        setReportCategory("");
        setReportLocation("");
      }
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not submit complaint.", false);
    } finally {
      setBusy(false);
    }
  }

  async function assignComplaint(complaintId: string, workerId: string) {
    setBusy(true);
    try {
      await apiRequest<ApiResponse>(`/api/complaints/${complaintId}/assign`, jsonRequest("PATCH", { workerId }));
      notify("Complaint assigned.", true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not assign complaint.", false);
    } finally {
      setBusy(false);
    }
  }

  async function respondToAssignment(complaintId: string, action: "accept" | "reject") {
    const reason = action === "reject"
      ? window.prompt("Why are you unable to take this assignment?")
      : undefined;
    if (action === "reject" && (!reason || reason.trim().length < 3)) return;
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        `/api/complaints/${complaintId}/assignment`,
        jsonRequest("PATCH", { action, reason })
      );
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update this assignment.", false);
    } finally {
      setBusy(false);
    }
  }

  async function saveSla(event: FormEvent<HTMLFormElement>, complaintId: string) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        `/api/complaints/${complaintId}/sla`,
        jsonRequest("PATCH", {
          priority: String(values.get("priority") ?? ""),
          deadline: String(values.get("deadline") ?? ""),
        })
      );
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update complaint priority or deadline.", false);
    } finally {
      setBusy(false);
    }
  }

  async function createAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const form = event.currentTarget;
    const values = new FormData(form);
    const body: Record<string, unknown> = Object.fromEntries(values.entries());
    body.active = values.get("active") === "on";
    const latitude = String(values.get("latitude") ?? "").trim();
    const longitude = String(values.get("longitude") ?? "").trim();
    if (Boolean(latitude) !== Boolean(longitude)) {
      notify("Enter both latitude and longitude, or leave both blank.", false);
      setBusy(false);
      return;
    }
    if (latitude && longitude) {
      body.coordinates = { latitude: Number(latitude), longitude: Number(longitude) };
    } else if (editingAsset) {
      body.coordinates = null;
    }
    delete body.latitude;
    delete body.longitude;
    try {
      const editing = Boolean(editingAsset);
      const path = editing ? `/api/assets/${encodeURIComponent(editingAsset.assetId)}` : "/api/assets";
      await apiRequest<ApiResponse>(path, jsonRequest(editing ? "PATCH" : "POST", body));
      notify(editing ? "Infrastructure asset updated." : "Infrastructure asset registered.", true);
      form.reset();
      setEditingAsset(null);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not register asset.", false);
    } finally {
      setBusy(false);
    }
  }

  async function updateProgress(event: FormEvent<HTMLFormElement>, complaintId: string) {
    event.preventDefault();
    setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const response = await fetch(`/api/complaints/${complaintId}/progress`, {
        method: "PATCH",
        credentials: "include",
        body: data,
      });
      const result = await response.json() as ApiResponse;
      if (!response.ok) throw new Error(result.message || "Could not update progress.");
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update progress.", false);
    } finally {
      setBusy(false);
    }
  }

  async function verifyComplaint(complaintId: string, successful: boolean) {
    let reason: string | undefined;
    if (!successful) {
      const promptedReason = window.prompt("Explain why the repair remains unresolved:");
      if (!promptedReason) return;
      reason = promptedReason;
    }
    setBusy(true);
    try {
      await apiRequest<ApiResponse>(`/api/complaints/${complaintId}/verify`, jsonRequest("POST", { successful, reason }));
      notify(successful ? "Repair verified." : "Complaint reopened.", true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not verify complaint.", false);
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(accountId: string, role: "citizen" | "worker" | "admin") {
    setBusy(true);
    try {
      await apiRequest<ApiResponse>(`/api/users/${accountId}/role`, jsonRequest("PATCH", { role }));
      notify("Account role updated.", true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update role.", false);
    } finally {
      setBusy(false);
    }
  }

  async function findAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const assetId = assetLookup.trim();
    if (!assetId) {
      notify("Enter the asset ID printed beside its QR code.", false);
      return;
    }
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(`/api/assets/${encodeURIComponent(assetId)}`);
      if (!result.asset) throw new Error("No active asset matches that ID.");
      setReportAssetId(result.asset.assetId);
      setReportCategory(result.asset.category);
      setReportLocation(result.asset.location);
      notify("Asset found. Its details are ready for a report.", true);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not find that asset.", false);
    } finally {
      setBusy(false);
    }
  }

  const navItems = user?.role === "admin"
    ? [
        ["overview", "Overview"], ["complaints", "Complaints"], ["assets", "Assets"],
        ["heatmap", "Problem heatmap"], ["users", "Users"], ["analytics", "Analytics"], ["notifications", "Notifications"], ["profile", "Profile"],
      ]
    : user?.role === "worker"
      ? [
          ["overview", "Overview"], ["assignments", "Assigned complaints"],
          ["heatmap", "Problem heatmap"], ["notifications", "Notifications"], ["profile", "Profile"],
        ]
      : [
          ["overview", "Overview"], ["complaints", "My complaints"], ["report", "Report issue"],
          ["scan", "Scan & report"], ["assets", "Assets"], ["impact", "Community impact"],
          ["heatmap", "Problem heatmap"], ["notifications", "Notifications"], ["profile", "Profile"],
        ];
  function getNavIcon(label: string): "grid" | "search" | "bell" | "profile" | "report" | "scan" | "asset" | "impact" | "map" | "complaint" {
    if (label === "Overview") return "grid";
    if (label.includes("complaint") || label.includes("Complaints")) return "complaint";
    if (label.includes("Report")) return "report";
    if (label.includes("Scan")) return "scan";
    if (label.includes("Assets")) return "asset";
    if (label.includes("Impact")) return "impact";
    if (label.includes("heatmap")) return "map";
    if (label.includes("Notifications")) return "bell";
    if (label.includes("Profile") || label.includes("Users")) return "profile";
    return "grid";
  }
  const selectedComplaint = complaints.find((item) => item._id === selectedComplaintId);
  const visibleComplaints = complaints.filter((item) => {
    const search = complaintSearch.trim().toLowerCase();
    const matchesSearch = !search || [
      item._id, item.title, item.category, item.location,
    ].some((value) => String(value ?? "").toLowerCase().includes(search));
    return matchesSearch &&
      (!statusFilter || item.status === statusFilter) &&
      (!categoryFilter || item.category === categoryFilter);
  });
  const pageTitle = tab === "details"
    ? "Complaint details"
    : navItems.find(([id]) => id === tab)?.[1] ?? "RepairLoop";
  const maxCategoryCount = Math.max(1, ...(impact?.categories ?? []).map((item: any) => item.count));
  const chartStatuses = statuses.map((status) => ({
    status,
    count: dashboard?.statusBreakdown.find((item) => item.status === status)?.count ?? 0,
  }));
  const statusColors: Record<string, string> = {
    Submitted: "var(--aura-warning)",
    Assigned: "var(--aura-accent)",
    "In Progress": "var(--aura-info)",
    "Awaiting Verification": "var(--aura-lime)",
    Verified: "var(--aura-accent)",
    Reopened: "var(--aura-danger)",
    Closed: "var(--aura-muted)",
  };
  const formatMonth = (month: string) =>
    new Date(`${month}-01T00:00:00Z`).toLocaleDateString(undefined, { month: "short", year: "2-digit", timeZone: "UTC" });

  return (
    <div className="rl-layout">
      {mobileNavOpen && <button type="button" className="rl-mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`rl-sidebar${sidebarCollapsed ? " collapsed" : ""}${mobileNavOpen ? " open" : ""}`}>
        <div className="rl-brand-row">
          <a className="rl-brand" href="/dashboard" aria-label="RepairLoop overview">
            <span>RL</span><div><strong>RepairLoop</strong><small>Report. Repair. Verify. Prevent.</small></div>
          </a>
          <button
            type="button"
            className="rl-sidebar-collapse"
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
          >
            <Icon name="chevron" size={16} />
          </button>
        </div>
        <p className="rl-nav-caption">WORKSPACE</p>
        <nav className="rl-sidebar-nav" aria-label={`${user?.role ?? "Citizen"} dashboard`}>
          {navItems.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={(tab === id || (tab === "details" && id === "complaints")) ? "active" : ""}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => {
                setTab(id);
                setMobileNavOpen(false);
              }}
            >
              <span className="rl-nav-icon" aria-hidden="true"><Icon name={getNavIcon(label)} size={17} /></span>
              <span>{label}</span>
              {id === "notifications" && notifications.length > 0 && <small>{notifications.length}</small>}
            </button>
          ))}
        </nav>
        <div className="rl-sidebar-user">
          <div className="rl-avatar">{user?.name?.slice(0, 1).toUpperCase() ?? "?"}</div>
          <div><strong>{user?.name ?? "Loading account"}</strong><small>{user?.role ?? " "}</small></div>
          <button type="button" aria-label="Log out" onClick={() => void logout()}><Icon name="logout" size={17} /></button>
        </div>
      </aside>

      <main className="rl-workspace">
        <header className="rl-topbar">
          <div className="rl-topbar-heading">
            <button type="button" className="rl-mobile-menu" aria-label="Open navigation" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(true)}>
              <Icon name="menu" size={19} />
            </button>
            <div><span>REPAIRLOOP / {user?.role?.toUpperCase() ?? "ACCOUNT"}</span><h1>{pageTitle}</h1></div>
          </div>
          <div className="rl-topbar-tools">
            <form
              className="rl-global-search"
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                setTab(user?.role === "worker" ? "assignments" : "complaints");
              }}
            >
              <span aria-hidden="true"><Icon name="search" size={16} /></span>
              <input
                aria-label="Search complaints"
                placeholder="Search complaints"
                value={complaintSearch}
                onChange={(event) => setComplaintSearch(event.target.value)}
              />
            </form>
            <button
              type="button"
              className="rl-theme-toggle"
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}
            >
              <Icon name={theme === "dark" ? "sun" : "moon"} size={17} />
            </button>
            <button type="button" className="rl-notification-button" onClick={() => setTab("notifications")} aria-label={`${notifications.length} unread updates`}>
              <Icon name="bell" size={17} /><span>{notifications.length}</span>
            </button>
            <button type="button" className="rl-top-profile" onClick={() => setTab("profile")}>Profile</button>
          </div>
        </header>
        {loading
          ? <LoadingState label="Loading live RepairLoop data" />
          : <Toast message={message} success={success} />}

        {tab === "overview" && (
          <div className="rl-page rl-overview">
            <PageHeader
              className="rl-overview-hero"
              eyebrow={user?.role === "admin" ? "SYSTEM OVERVIEW" : user?.role === "worker" ? "YOUR WORK QUEUE" : "YOUR COMMUNITY DASHBOARD"}
              title={`Welcome back, ${user?.name?.split(" ")[0] ?? "there"}`}
              description="Track real reports and repairs from submission through verification."
              actions={user?.role === "citizen" ? (
                <>
                  <button type="button" className="rl-secondary" onClick={() => setTab("scan")}>Scan QR</button>
                  <button type="button" className="rl-primary" onClick={() => setTab("report")}>＋ Report an issue</button>
                </>
              ) : undefined}
            />
            <section className="rl-stat-grid rl-stat-grid-six rl-overview-kpis" aria-label="Complaint statistics">
              <article className="rl-kpi-total"><span><i aria-hidden="true" /><span>Total complaints</span></span><strong>{dashboard?.summary.total ?? "—"}</strong><small>Within your authorized view</small></article>
              <article className="rl-kpi-resolved"><span><i aria-hidden="true" /><span>Resolved complaints</span></span><strong>{dashboard?.summary.resolved ?? "—"}</strong><small>Verified or closed</small></article>
              <article className="rl-kpi-pending"><span><i aria-hidden="true" /><span>Pending complaints</span></span><strong>{dashboard?.summary.pending ?? "—"}</strong><small>Submitted, assigned, or reopened</small></article>
              <article className="rl-kpi-progress"><span><i aria-hidden="true" /><span>In progress</span></span><strong>{dashboard?.summary.inProgress ?? "—"}</strong><small>Including verification requests</small></article>
              <article className="rl-kpi-overdue"><span><i aria-hidden="true" /><span>Overdue complaints</span></span><strong>{dashboard?.summary.overdue ?? "—"}</strong><small>Past their recorded deadline</small></article>
              <article className="rl-kpi-rate"><span><i aria-hidden="true" /><span>Resolution rate</span></span><strong>{dashboard ? `${dashboard.summary.resolutionPercentage}%` : "—"}</strong><small>Resolved / total complaints</small></article>
            </section>
            <section className="rl-dashboard-charts rl-overview-charts" aria-label="Complaint analytics">
              <article className="rl-card rl-chart-card rl-chart-status">
                <div className="rl-card-heading"><div><span className="rl-eyebrow">CURRENT WORKLOAD</span><h2>Complaints by status</h2></div><span className="rl-chart-period">LIVE TOTAL</span></div>
                {!dashboard || dashboard.summary.total === 0
                  ? <p className="rl-chart-empty">{loading ? "Loading complaint data…" : dashboard ? "No complaints to chart yet." : "Analytics are unavailable."}</p>
                  : <div className="rl-chart rl-donut-chart"><ResponsiveContainer width="100%" height={280}>
                      <PieChart>
                        <Pie data={chartStatuses} dataKey="count" nameKey="status" innerRadius={70} outerRadius={96} paddingAngle={3} stroke="none">
                          {chartStatuses.map((entry) => <Cell key={entry.status} fill={statusColors[entry.status]} />)}
                        </Pie>
                        <Tooltip contentStyle={{ background: "var(--aura-surface-secondary)", border: "1px solid var(--aura-border)", borderRadius: 12, color: "var(--aura-mist)" }} />
                        <Legend verticalAlign="bottom" height={54} iconType="circle" />
                      </PieChart>
                    </ResponsiveContainer><div className="rl-donut-center" aria-label={`${dashboard.summary.total} total complaints`}><strong>{dashboard.summary.total}</strong><span>total reports</span></div></div>}
              </article>
              <article className="rl-card rl-chart-card rl-chart-monthly">
                <div className="rl-card-heading"><div><span className="rl-eyebrow">REPORTING PULSE</span><h2>Reported vs resolved</h2></div><span className="rl-chart-period">LAST 12 MONTHS</span></div>
                {!dashboard || dashboard.monthly.every((item) => item.reported === 0 && item.resolved === 0)
                  ? <p className="rl-chart-empty">{loading ? "Loading monthly data…" : dashboard ? "No monthly complaint history yet." : "Analytics are unavailable."}</p>
                  : <div className="rl-chart"><ResponsiveContainer width="100%" height={280}>
                      <LineChart data={dashboard.monthly} margin={{ top: 8, right: 12, bottom: 4, left: -18 }}>
                        <CartesianGrid stroke="var(--aura-border)" strokeDasharray="3 3" />
                        <XAxis dataKey="month" tickFormatter={formatMonth} minTickGap={22} tick={{ fill: "var(--aura-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fill: "var(--aura-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                        <Tooltip labelFormatter={(value) => formatMonth(String(value))} contentStyle={{ background: "var(--aura-surface-secondary)", border: "1px solid var(--aura-border)", borderRadius: 12, color: "var(--aura-mist)" }} />
                        <Legend iconType="circle" />
                        <Line type="monotone" dataKey="reported" name="Reported" stroke="var(--aura-warning)" strokeWidth={2.5} dot={false} />
                        <Line type="monotone" dataKey="resolved" name="Resolved" stroke="var(--aura-accent)" strokeWidth={2.5} dot={false} />
                      </LineChart>
                    </ResponsiveContainer></div>}
              </article>
              <article className="rl-card rl-chart-card">
                <div className="rl-card-heading"><div><span className="rl-eyebrow">ISSUE MIX</span><h2>Complaints by category</h2></div></div>
                {!dashboard?.categoryBreakdown.length
                  ? <p className="rl-chart-empty">{loading ? "Loading categories…" : dashboard ? "No categorized complaints yet." : "Analytics are unavailable."}</p>
                  : <div className="rl-chart"><ResponsiveContainer width="100%" height={280}>
                      <BarChart data={dashboard.categoryBreakdown} margin={{ top: 8, right: 12, bottom: 46, left: -18 }}>
                        <CartesianGrid stroke="var(--aura-border)" strokeDasharray="3 3" />
                        <XAxis dataKey="category" interval={0} angle={-24} textAnchor="end" height={62} tick={{ fill: "var(--aura-muted)", fontSize: 10 }} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fill: "var(--aura-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ background: "var(--aura-surface-secondary)", border: "1px solid var(--aura-border)", borderRadius: 12, color: "var(--aura-mist)" }} />
                        <Bar dataKey="count" name="Complaints" fill="var(--aura-accent)" radius={[5, 5, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer></div>}
              </article>
              <article className="rl-card rl-chart-card">
                <div className="rl-card-heading"><div><span className="rl-eyebrow">RESOLVED RECORDS</span><h2>Average resolution time</h2></div></div>
                {!dashboard?.resolutionByCategory.length
                  ? <p className="rl-chart-empty">{loading ? "Loading resolution times…" : dashboard ? "No verified or closed repairs to measure yet." : "Analytics are unavailable."}</p>
                  : <div className="rl-chart"><ResponsiveContainer width="100%" height={280}>
                      <BarChart data={dashboard.resolutionByCategory} layout="vertical" margin={{ top: 8, right: 24, bottom: 8, left: 12 }}>
                        <CartesianGrid stroke="var(--aura-border)" strokeDasharray="3 3" />
                        <XAxis type="number" tickFormatter={(value) => `${value}d`} tick={{ fill: "var(--aura-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="category" width={112} tick={{ fill: "var(--aura-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                        <Tooltip formatter={(value) => [`${value} days`, "Average resolution"]} contentStyle={{ background: "var(--aura-surface-secondary)", border: "1px solid var(--aura-border)", borderRadius: 12, color: "var(--aura-mist)" }} />
                        <Bar dataKey="averageDays" name="Average days" fill="var(--aura-info)" radius={[0, 5, 5, 0]} />
                      </BarChart>
                    </ResponsiveContainer></div>}
              </article>
              <article className="rl-card rl-chart-card">
                <div className="rl-card-heading"><div><span className="rl-eyebrow">REPEAT ASSETS</span><h2>Recurring complaints over time</h2></div></div>
                {!dashboard || dashboard.recurringTrend.every((item) => item.count === 0)
                  ? <p className="rl-chart-empty">{loading ? "Loading recurrence history…" : dashboard ? "No repeat reports for registered assets yet." : "Analytics are unavailable."}</p>
                  : <div className="rl-chart"><ResponsiveContainer width="100%" height={280}>
                      <LineChart data={dashboard.recurringTrend} margin={{ top: 8, right: 12, bottom: 4, left: -18 }}>
                        <CartesianGrid stroke="var(--aura-border)" strokeDasharray="3 3" />
                        <XAxis dataKey="month" tickFormatter={formatMonth} minTickGap={22} tick={{ fill: "var(--aura-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fill: "var(--aura-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                        <Tooltip labelFormatter={(value) => formatMonth(String(value))} contentStyle={{ background: "var(--aura-surface-secondary)", border: "1px solid var(--aura-border)", borderRadius: 12, color: "var(--aura-mist)" }} />
                        <Line type="monotone" dataKey="count" name="Reports on repeat assets" stroke="var(--aura-danger)" strokeWidth={2.5} activeDot={{ r: 5 }} />
                      </LineChart>
                    </ResponsiveContainer></div>}
              </article>
            </section>
            <section className="rl-content-grid rl-overview-lower">
              <Card className="rl-recent-card">
                <div className="rl-card-heading"><div><span className="rl-eyebrow">LATEST REPORTS</span><h2>Recent complaints</h2></div>
                  <button type="button" className="rl-link-button" onClick={() => setTab(user?.role === "worker" ? "assignments" : "complaints")}>View records →</button>
                </div>
                {complaints.slice(0, 5).length === 0
                  ? loading
                    ? <LoadingState label="Loading complaints" />
                    : dashboard
                      ? <EmptyState title="No complaint records yet" description="Real complaint records will appear here when they are submitted." />
                      : <EmptyState title="Complaint records unavailable" description="Authorized complaint data could not be loaded." />
                  : <div className="rl-activity-list">{complaints.slice(0, 5).map((item) => <button key={item._id} type="button" onClick={() => { setSelectedComplaintId(String(item._id)); setTab("details"); }}>
                      <span className="rl-activity-dot" /><span><strong>{item.title}</strong><small>{item.category} · {item.location}</small><small>{new Date(item.createdAt).toLocaleString()}</small></span>
                    </button>)}</div>}
              </Card>
              <article className="rl-card">
                <div className="rl-card-heading"><div><span className="rl-eyebrow">LATEST ACTIVITY</span><h2>Status & repair updates</h2></div></div>
                {notifications.slice(0, 5).length === 0
                  ? <p className="rl-empty">{loading ? "Loading updates…" : dashboard ? "Updates will appear here when a complaint changes." : "Activity records are unavailable."}</p>
                  : <div className="rl-activity-list">{notifications.slice(0, 5).map((item) => <button key={item.id} type="button" onClick={() => { setSelectedComplaintId(String(item.complaintId)); setTab("details"); }}>
                      <span className="rl-activity-dot" /><span><strong>{item.status === "Awaiting Verification" ? "Repair submitted for verification" : item.status}</strong><small>{item.complaintTitle}</small><small>{new Date(item.createdAt).toLocaleString()}</small></span>
                    </button>)}</div>}
              </article>
            </section>
          </div>
        )}

        {(tab === "complaints" || tab === "assignments") && (
          <div className="rl-page rl-records-page">
            <section className="rl-card">
              <div className="rl-card-heading"><div><span className="rl-eyebrow">{tab === "assignments" ? "WORKER QUEUE" : "TRACKING"}</span><h2>{tab === "assignments" ? "Assigned complaints" : user?.role === "admin" ? "All complaints" : "My complaints"}</h2></div>
                <span className="rl-result-count">{visibleComplaints.length} records</span>
              </div>
              <div className="rl-filters">
                <label className="rl-search"><span aria-hidden="true">⌕</span><input aria-label="Search complaints" placeholder="Search title, location or ID" value={complaintSearch} onChange={(event) => setComplaintSearch(event.target.value)} /></label>
                <label><span className="sr-only">Filter by status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
                <label><span className="sr-only">Filter by category</span><select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="">All categories</option>{[...new Set(complaints.map((item) => item.category))].map((category) => <option key={category}>{category}</option>)}</select></label>
              </div>
              <div className="rl-table-wrap"><table className="rl-table">
                <thead><tr><th>Complaint ID</th><th>Issue</th><th>Location</th><th>Priority</th><th>Status</th><th>Submitted</th><th>Photo</th><th /></tr></thead>
                <tbody>
                  {visibleComplaints.map((item) => <tr key={item._id}>
                    <td className="rl-id" title={item._id}>{String(item._id).slice(-8)}</td>
                    <td><strong>{item.title}</strong><small>{item.category}</small></td>
                    <td>{item.location}</td><td>{item.priority ?? "Not set"}</td>
                    <td><span className={`rl-badge status-${String(item.status).replaceAll(" ", "-").toLowerCase()}`}>{item.status}</span></td>
                    <td>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : "—"}</td>
                    <td>{item.photograph ? <img className="rl-thumb" src={item.photograph} alt={`Photo for ${item.title}`} /> : "—"}</td>
                    <td><button className="rl-link-button" type="button" onClick={() => { setSelectedComplaintId(item._id); setTab("details"); }}>Details</button></td>
                  </tr>)}
                  {visibleComplaints.length === 0 && <tr><td colSpan={8} className="rl-empty-cell">{loading ? "Loading complaints…" : "No complaints match these filters."}</td></tr>}
                </tbody>
              </table></div>
            </section>
          </div>
        )}

        {tab === "details" && (
          <div className="rl-page rl-detail-page">
            <button className="rl-back-button" type="button" onClick={() => setTab(user?.role === "worker" ? "assignments" : "complaints")}>← Back to complaints</button>
            {!selectedComplaint ? <section className="rl-card"><p className="rl-empty">That complaint is not available in your authorized records.</p></section> : (
              <section className="rl-detail-grid">
                <article className="rl-card rl-card-wide">
                  <div className="rl-card-heading"><div><span className="rl-eyebrow">COMPLAINT {selectedComplaint._id}</span><h2>{selectedComplaint.title}</h2></div><span className={`rl-badge status-${String(selectedComplaint.status).replaceAll(" ", "-").toLowerCase()}`}>{selectedComplaint.status}</span></div>
                  <div className="rl-detail-facts"><span><small>Category</small><strong>{selectedComplaint.category}</strong></span><span><small>Location</small><strong>{selectedComplaint.location}</strong></span><span><small>Priority</small><strong>{selectedComplaint.priority ?? "Not set"}</strong></span><span><small>Submitted</small><strong>{selectedComplaint.createdAt ? new Date(selectedComplaint.createdAt).toLocaleString() : "—"}</strong></span></div>
                  <p className="rl-description">{selectedComplaint.description}</p>
                  {selectedComplaint.photograph && <img className="rl-detail-photo" src={selectedComplaint.photograph} alt={`Reported issue: ${selectedComplaint.title}`} />}
                  {selectedComplaint.beforeRepairPhotos?.length > 0 && <div><h3>Before repair</h3><div className="rl-photo-row">{selectedComplaint.beforeRepairPhotos.map((photo: string) => <img key={photo} src={photo} alt="Before repair" />)}</div></div>}
                  {selectedComplaint.afterRepairPhotos?.length > 0 && <div><h3>After repair</h3><div className="rl-photo-row">{selectedComplaint.afterRepairPhotos.map((photo: string) => <img key={photo} src={photo} alt="After repair" />)}</div></div>}
                  {selectedComplaint.evidencePhotos?.length > 0 && !selectedComplaint.beforeRepairPhotos?.length && <div><h3>Repair evidence</h3><div className="rl-photo-row">{selectedComplaint.evidencePhotos.map((photo: string) => <img key={photo} src={photo} alt="Repair evidence" />)}</div></div>}
                  {selectedComplaint.repairNotes?.length > 0 && <div className="rl-repair-notes"><h3>Worker notes</h3>{selectedComplaint.repairNotes.map((note: any, index: number) => <p key={`${note.at}-${index}`}>{note.text}<small>{note.at ? new Date(note.at).toLocaleString() : ""}</small></p>)}</div>}

                  {user?.role === "admin" && selectedComplaint.status !== "Verified" && (
                    <label className="rl-assignment">Assign maintenance worker
                      <select defaultValue={selectedComplaint.worker?._id ?? ""} disabled={busy} onChange={(event) => event.target.value && void assignComplaint(selectedComplaint._id, event.target.value)}>
                        <option value="">Select worker</option>{users.filter((account) => account.role === "worker").map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
                      </select>
                    </label>
                  )}
                  {user?.role === "admin" && (
                    <form key={`${selectedComplaint._id}-${selectedComplaint.updatedAt}`} className="rl-sla-form" onSubmit={(event) => void saveSla(event, selectedComplaint._id)}>
                      <strong>Priority & service deadline</strong>
                      <label>Priority<select name="priority" defaultValue={selectedComplaint.priority ?? "Medium"} disabled={busy}>
                        <option>Low</option><option>Medium</option><option>High</option><option>Critical</option>
                      </select></label>
                      <label>Repair deadline<input name="deadline" type="date" defaultValue={selectedComplaint.deadline ? new Date(selectedComplaint.deadline).toISOString().slice(0, 10) : ""} disabled={busy} /></label>
                      <button className="rl-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save SLA"}</button>
                    </form>
                  )}
                  {user?.role === "worker" && selectedComplaint.status === "Assigned" && (
                    <div className="rl-verification"><button type="button" className="rl-primary" disabled={busy} onClick={() => void respondToAssignment(selectedComplaint._id, "accept")}>Accept assignment</button><button type="button" className="rl-danger" disabled={busy} onClick={() => void respondToAssignment(selectedComplaint._id, "reject")}>Reject assignment</button></div>
                  )}
                  {user?.role === "worker" && selectedComplaint.worker && ["In Progress", "Reopened"].includes(selectedComplaint.status) && (
                    <form className="rl-progress" onSubmit={(event) => void updateProgress(event, selectedComplaint._id)}>
                      <label>Progress status<select name="status" defaultValue="In Progress"><option value="In Progress">In progress</option><option value="Awaiting Verification">Repair completed — request verification</option></select></label>
                      <label>Repair note<input name="note" required maxLength={1000} /></label>
                      <label>Before repair photos<input name="beforePhotos" type="file" multiple accept="image/jpeg,image/png,image/webp" /></label>
                      <label>After repair photos<input name="afterPhotos" type="file" multiple accept="image/jpeg,image/png,image/webp" /></label>
                      <button className="rl-primary" type="submit" disabled={busy}>Save progress</button>
                    </form>
                  )}
                  {user?.role === "citizen" && selectedComplaint.status === "Awaiting Verification" && (
                    <div className="rl-verification"><button type="button" className="rl-primary" onClick={() => void verifyComplaint(selectedComplaint._id, true)}>Confirm repair</button><button type="button" className="rl-danger" onClick={() => void verifyComplaint(selectedComplaint._id, false)}>Reopen issue</button></div>
                  )}
                </article>
                <article className="rl-card">
                  <div className="rl-card-heading"><div><span className="rl-eyebrow">AUDIT HISTORY</span><h2>Status timeline</h2></div></div>
                  {!selectedComplaint.history?.length ? <p className="rl-empty">No history has been recorded.</p> : <ol className="rl-timeline">
                    {[...selectedComplaint.history].reverse().map((entry: any, index: number) => <li key={entry._id ?? `${entry.status}-${index}`}>
                      <span className="rl-timeline-marker" /><div><strong>{entry.status}</strong><p>{entry.note || "Status updated"}</p><small>{entry.at ? new Date(entry.at).toLocaleString() : "Time not recorded"}</small></div>
                    </li>)}
                  </ol>}
                </article>
              </section>
            )}
          </div>
        )}

        {tab === "report" && user?.role === "citizen" && (
          <div className="rl-page rl-report-page"><section className="rl-card rl-form-card">
            <span className="rl-eyebrow">CITIZEN REPORT</span><h2>Report an infrastructure problem</h2>
            <form className="rl-form" noValidate onSubmit={reportProblem}>
              <label>Problem title<input name="title" maxLength={120} required /></label>
              <label>Category<select name="category" value={reportCategory} onChange={(event) => setReportCategory(event.target.value)} required>
                <option value="">Select category</option>
                {reportCategory && !["Streetlight", "Water Leakage", "Public Tap", "Classroom Fan", "Public Furniture", "Public Facility", "Other"].includes(reportCategory) && <option value={reportCategory}>{reportCategory}</option>}
                <option>Streetlight</option><option>Water Leakage</option><option>Public Tap</option><option>Classroom Fan</option><option>Public Furniture</option><option>Public Facility</option><option>Other</option>
              </select></label>
              <label>Asset ID (if known)<input name="assetId" maxLength={50} placeholder="e.g. TL-001" value={reportAssetId} onChange={(event) => setReportAssetId(event.target.value)} /></label>
              <label>Location<input name="location" maxLength={200} required value={reportLocation} onChange={(event) => setReportLocation(event.target.value)} /></label>
              <label className="rl-full">Description<textarea name="description" maxLength={2000} required /></label>
              <label className="rl-full">Problem photograph<input name="photograph" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
              <button className="rl-primary rl-full" type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit complaint"}</button>
            </form>
          </section></div>
        )}

        {tab === "scan" && user?.role === "citizen" && (
          <div className="rl-page rl-scan-page">
            <section className="rl-welcome"><div><span className="rl-eyebrow">ASSET REPORTING</span><h2>Scan & report</h2><p>Scan an asset QR code or enter its printed ID to prefill a report.</p></div></section>
            <section className="rl-card rl-scan-card">
              <form className="rl-asset-lookup" onSubmit={(event) => void findAsset(event)}>
                <label htmlFor="assetLookup">Asset ID</label><div><input id="assetLookup" value={assetLookup} onChange={(event) => setAssetLookup(event.target.value)} placeholder="e.g. TL-001" required /><button className="rl-primary" type="submit" disabled={busy}>{busy ? "Looking up…" : "Find asset"}</button></div>
              </form>
              {reportAssetId && <div className="rl-asset-result"><div><span className="rl-eyebrow">REGISTERED ASSET</span><h3>{reportAssetId}</h3><p>{reportCategory || "Category unavailable"} · {reportLocation || "Location unavailable"}</p></div><button className="rl-primary" type="button" onClick={() => setTab("report")}>Report this asset</button></div>}
            </section>
            <section className="rl-card"><div className="rl-card-heading"><div><span className="rl-eyebrow">REGISTERED INFRASTRUCTURE</span><h2>Browse assets</h2></div><button className="rl-link-button" type="button" onClick={() => setTab("assets")}>View all →</button></div>
              <div className="rl-asset-grid">{assets.slice(0, 6).map((asset) => <article key={asset._id}><span className="rl-asset-symbol">{asset.category?.slice(0, 1) ?? "A"}</span><h3>{asset.name}</h3><p>{asset.category} · {asset.location}</p><button className="rl-link-button" type="button" onClick={() => { setReportAssetId(asset.assetId); setAssetLookup(asset.assetId); setReportCategory(asset.category); setReportLocation(asset.location); }}>Use this asset →</button></article>)}
                {assets.length === 0 && <p className="rl-empty">{loading ? "Loading assets…" : "No active assets are registered yet."}</p>}</div>
            </section>
          </div>
        )}

        {tab === "assets" && (
          <div className="rl-page rl-assets-page">
            {user?.role === "admin" && <section className="rl-card"><div className="rl-card-heading"><div><span className="rl-eyebrow">ADMINISTRATION</span><h2>{editingAsset ? "Update asset" : "Register infrastructure asset"}</h2></div></div>
              <form key={editingAsset?._id ?? "new-asset"} className="rl-form" onSubmit={createAsset}>
                <label>Name<input name="name" maxLength={120} defaultValue={editingAsset?.name ?? ""} required /></label><label>Unique asset ID<input name="assetId" maxLength={50} defaultValue={editingAsset?.assetId ?? ""} required /></label>
                <label>Category<input name="category" maxLength={50} defaultValue={editingAsset?.category ?? ""} required /></label><label>Location<input name="location" maxLength={200} defaultValue={editingAsset?.location ?? ""} required /></label>
                <label>Registration date<input name="registrationDate" type="date" defaultValue={editingAsset?.registrationDate ? new Date(editingAsset.registrationDate).toISOString().slice(0, 10) : ""} /></label>
                <label>Installation date<input name="installationDate" type="date" defaultValue={editingAsset?.installationDate ? new Date(editingAsset.installationDate).toISOString().slice(0, 10) : ""} /></label>
                <label>Latitude<input name="latitude" type="number" step="any" min="-90" max="90" defaultValue={editingAsset?.coordinates?.latitude ?? ""} /></label>
                <label>Longitude<input name="longitude" type="number" step="any" min="-180" max="180" defaultValue={editingAsset?.coordinates?.longitude ?? ""} /></label>
                <label>Condition<select name="condition" defaultValue={editingAsset?.condition ?? "Good"}><option>Good</option><option>Needs Attention</option><option>Damaged</option><option>Out of Service</option></select></label>
                <label className="rl-full">Description<textarea name="description" maxLength={1000} defaultValue={editingAsset?.description ?? ""} required /></label>
                <label className="rl-check rl-full"><input name="active" type="checkbox" defaultChecked={editingAsset?.active ?? true} /> Active asset</label>
                <div className="rl-form-actions rl-full"><button className="rl-primary" type="submit" disabled={busy}>{editingAsset ? "Save asset" : "Register asset"}</button>
                  {editingAsset && <button className="rl-secondary" type="button" onClick={() => setEditingAsset(null)}>Cancel</button>}</div>
              </form>
            </section>}
            <section className="rl-card"><div className="rl-card-heading"><div><span className="rl-eyebrow">ASSET REGISTRY</span><h2>Infrastructure assets</h2></div><span className="rl-result-count">{assets.filter((asset) => asset.active).length} active</span></div>
              <div className="rl-asset-grid">{assets.map((asset) => {
                const reportUrl = `${window.location.origin}/dashboard?assetId=${encodeURIComponent(asset.assetId)}`;
                return <article key={asset._id}><div className="rl-asset-card-head"><span className="rl-asset-symbol">{asset.category?.slice(0, 1) ?? "A"}</span><span className={`rl-badge ${asset.active ? "status-verified" : ""}`}>{asset.active ? asset.condition : "Inactive"}</span></div>
                  <h3>{asset.name}</h3><p>{asset.assetId} · {asset.category}<br />{asset.location}</p>
                  {asset.coordinates && <small>Coordinates: {asset.coordinates.latitude}, {asset.coordinates.longitude}</small>}
                  {asset.active && user?.role === "admin" && <div className="rl-asset-qr"><QRCodeSVG value={reportUrl} size={88} title={`QR code for ${asset.assetId}`} /><a href={reportUrl}>Open scan report</a></div>}
                  {user?.role === "admin" && <button className="rl-secondary" type="button" onClick={() => setEditingAsset(asset)}>Edit asset</button>}
                  {user?.role !== "admin" && asset.active && <button className="rl-link-button" type="button" onClick={() => { setReportAssetId(asset.assetId); setAssetLookup(asset.assetId); setReportCategory(asset.category); setReportLocation(asset.location); setTab("report"); }}>Report this asset →</button>}
                </article>;
              })}
                {assets.length === 0 && <p className="rl-empty">{loading ? "Loading assets…" : "No assets have been registered."}</p>}</div>
            </section>
          </div>
        )}

        {tab === "heatmap" && (
          <div className="rl-page rl-heatmap-page">
            <PageHeader
              eyebrow="CIVIC INTELLIGENCE"
              title="Problem heatmap"
              description="Real report locations are grouped around registered infrastructure coordinates."
            />
            <section className="rl-card rl-heatmap-controls">
              <div className="rl-filters">
                <label>
                  <span className="sr-only">Filter by category</span>
                  <select value={heatmapCategory} onChange={(event) => setHeatmapCategory(event.target.value)}>
                    <option value="">All categories</option>
                    {heatmap?.categories.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Filter by status</span>
                  <select value={heatmapStatus} onChange={(event) => setHeatmapStatus(event.target.value)}>
                    <option value="">All statuses</option>
                    {heatmap?.statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Filter by severity</span>
                  <select value={heatmapSeverity} onChange={(event) => setHeatmapSeverity(event.target.value)}>
                    <option value="">All severity</option>
                    <option value="high">High / Critical</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </label>
                {(heatmapCategory || heatmapStatus || heatmapSeverity) && (
                  <button type="button" className="rl-link-button" onClick={() => {
                    setHeatmapCategory("");
                    setHeatmapStatus("");
                    setHeatmapSeverity("");
                  }}>Clear filters</button>
                )}
              </div>
              <div className="rl-heatmap-summary" aria-label="Heatmap coverage summary">
                <span><strong>{heatmap?.positionedCount ?? 0}</strong> positioned reports</span>
                <span><strong>{heatmap?.unpositionedCount ?? 0}</strong> not positioned</span>
              </div>
            </section>
            <section className="rl-card rl-heatmap-card">
              {!heatmap
                ? <LoadingState label="Loading civic problem heatmap" />
                : heatmap.zones.length === 0
                  ? <EmptyState
                      title="No positioned reports match"
                      description="Reports appear only when they are linked to a registered asset with coordinates and match the selected filters."
                    />
                  : <CivicHeatmap
                      zones={heatmap.zones}
                      onIssue={(complaintId) => {
                        const issue = heatmap.zones
                          .flatMap((zone) => zone.complaints)
                          .find((complaint) => complaint.id === complaintId);
                        setSelectedHeatmapIssue(issue ?? null);
                      }}
                    />}
            </section>
            {selectedHeatmapIssue && (
              <section className="rl-card rl-map-issue">
                <div className="rl-card-heading">
                  <div><span className="rl-eyebrow">SELECTED MAP ISSUE</span><h2>{selectedHeatmapIssue.title}</h2></div>
                  <button type="button" className="rl-link-button" onClick={() => setSelectedHeatmapIssue(null)}>Close</button>
                </div>
                <div className="rl-detail-facts">
                  <span><small>Category</small><strong>{selectedHeatmapIssue.category}</strong></span>
                  <span><small>Location</small><strong>{selectedHeatmapIssue.location}</strong></span>
                  <span><small>Status</small><strong>{selectedHeatmapIssue.status}</strong></span>
                  <span><small>Priority</small><strong>{selectedHeatmapIssue.priority}</strong></span>
                </div>
                {complaints.some((item) => item._id === selectedHeatmapIssue.id) && (
                  <button type="button" className="rl-primary" onClick={() => {
                    setSelectedComplaintId(selectedHeatmapIssue.id);
                    setTab("details");
                  }}>Open authorized complaint details</button>
                )}
              </section>
            )}
            <p className="rl-map-disclaimer">
              Map locations come from registered asset coordinates and recorded complaint links. They are not emergency geolocations and are not sent to official emergency services.
            </p>
          </div>
        )}

        {tab === "impact" && user?.role === "citizen" && (
          <div className="rl-page rl-impact-page"><section className="rl-welcome"><div><span className="rl-eyebrow">COMMUNITY TRANSPARENCY</span><h2>Community impact</h2><p>Aggregate counts from RepairLoop records. No resident details are shown.</p></div></section>
            <section className="rl-stat-grid"><article><span>Community reports</span><strong>{impact?.totalComplaints ?? "—"}</strong><small>All recorded complaints</small></article><article><span>Active assets</span><strong>{impact?.activeAssets ?? "—"}</strong><small>In the asset registry</small></article><article><span>Verified repairs</span><strong>{impact?.statusCounts?.Verified ?? "—"}</strong><small>Citizen-confirmed</small></article><article><span>Awaiting verification</span><strong>{impact?.statusCounts?.["Awaiting Verification"] ?? "—"}</strong><small>Repair submitted</small></article></section>
            <section className="rl-card"><div className="rl-card-heading"><div><span className="rl-eyebrow">REPORTED ISSUES</span><h2>Category distribution</h2></div></div>
              {!impact ? <p className="rl-empty">{loading ? "Loading community data…" : "Community analytics are unavailable."}</p> : impact.categories.length === 0 ? <p className="rl-empty">There are no recorded reports to chart yet.</p> : <div className="rl-category-chart">{impact.categories.map((entry: any) => <div key={entry.category}><span>{entry.category}</span><div><i style={{ width: `${Math.max(3, entry.count / maxCategoryCount * 100)}%` }} /></div><strong>{entry.count}</strong></div>)}</div>}
            </section>
            <section className="rl-card">
              <div className="rl-card-heading"><div><span className="rl-eyebrow">COMMUNITY TREND</span><h2>Monthly reports vs verified repairs</h2></div></div>
              {!impact ? <p className="rl-chart-empty">{loading ? "Loading monthly data…" : "Community analytics are unavailable."}</p>
                : impact.monthly.every((item: any) => item.reported === 0 && item.resolved === 0)
                  ? <p className="rl-chart-empty">No monthly community history yet.</p>
                  : <div className="rl-chart"><ResponsiveContainer width="100%" height={280}>
                      <LineChart data={impact.monthly} margin={{ top: 8, right: 12, bottom: 4, left: -18 }}>
                        <CartesianGrid stroke="var(--aura-border)" strokeDasharray="3 3" />
                        <XAxis dataKey="month" tickFormatter={formatMonth} minTickGap={22} tick={{ fill: "var(--aura-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fill: "var(--aura-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                        <Tooltip labelFormatter={(value) => formatMonth(String(value))} contentStyle={{ background: "var(--aura-surface-secondary)", border: "1px solid var(--aura-border)", borderRadius: 12, color: "var(--aura-mist)" }} />
                        <Legend iconType="circle" />
                        <Line type="monotone" dataKey="reported" name="Reported" stroke="var(--aura-warning)" strokeWidth={2.5} dot={false} />
                        <Line type="monotone" dataKey="resolved" name="Verified or closed" stroke="var(--aura-accent)" strokeWidth={2.5} dot={false} />
                      </LineChart>
                    </ResponsiveContainer></div>}
            </section>
          </div>
        )}

        {tab === "notifications" && (
          <div className="rl-page rl-notifications-page"><section className="rl-card"><div className="rl-card-heading"><div><span className="rl-eyebrow">COMPLAINT ACTIVITY</span><h2>Notifications & updates</h2></div><span className="rl-result-count">{notifications.length} updates</span></div>
            {notifications.length === 0 ? <p className="rl-empty">No complaint updates are available for this account yet.</p> : <ol className="rl-notification-list">{notifications.map((item) => <li key={item.id}><span className="rl-activity-dot" /><div><strong>{item.status}</strong><p>{item.message || `Complaint status changed to ${item.status}.`}</p><button className="rl-link-button" type="button" onClick={() => { setSelectedComplaintId(String(item.complaintId)); setTab("details"); }}>{item.complaintTitle} · View details →</button></div><time>{new Date(item.createdAt).toLocaleString()}</time></li>)}</ol>}
          </section></div>
        )}

        {tab === "profile" && user && (
          <div className="rl-page rl-profile-page"><section className="rl-card rl-form-card"><span className="rl-eyebrow">ACCOUNT SETTINGS</span><h2>Profile management</h2>
            <form className="rl-form" onSubmit={(event) => void saveProfile(event)}>
              <label>Full name<input name="name" type="text" maxLength={100} defaultValue={user.name} required /></label>
              <label>Email address<input name="email" type="email" maxLength={254} defaultValue={user.email} required /></label>
              <label>Department<input name="dept" type="text" maxLength={50} defaultValue={user.dept} required /></label>
              <button className="rl-primary rl-full" type="submit" disabled={profileBusy}>{profileBusy ? "Saving…" : "Save profile"}</button>
            </form>
            <div className="rl-danger-zone"><div><strong>Delete account</strong><p>Permanently remove your account and its private records.</p></div><button type="button" className="rl-danger" onClick={() => void deleteAccount()}>Delete account</button></div>
          </section></div>
        )}

        {tab === "users" && user?.role === "admin" && (
          <div className="rl-page rl-users-page"><section className="rl-card"><div className="rl-card-heading"><div><span className="rl-eyebrow">ACCESS CONTROL</span><h2>User and role management</h2></div></div>
            <div className="rl-table-wrap"><table className="rl-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead><tbody>
              {users.map((account) => <tr key={account.id}><td>{account.name}</td><td>{account.email}</td><td><select value={account.role} disabled={busy} onChange={(event) => void changeRole(account.id, event.target.value as "citizen" | "worker" | "admin")}><option value="citizen">Citizen</option><option value="worker">Maintenance worker</option><option value="admin">Administrator</option></select></td></tr>)}
              {users.length === 0 && <tr><td colSpan={3} className="rl-empty-cell">No users found.</td></tr>}
            </tbody></table></div>
          </section></div>
        )}

        {tab === "analytics" && user?.role === "admin" && (
          <div className="rl-page rl-analytics-page"><section className="rl-stat-grid"><article><span>Total complaints</span><strong>{summary?.totalComplaints ?? 0}</strong></article><article><span>Registered users</span><strong>{users.length}</strong></article><article><span>Active assets</span><strong>{assets.filter((asset) => asset.active).length}</strong></article><article><span>Recurring asset records</span><strong>{recurring.length}</strong></article></section>
            <section className="rl-card"><div className="rl-card-heading"><div><span className="rl-eyebrow">DATABASE AGGREGATES</span><h2>Recurring infrastructure problems</h2></div></div>
              {recurring.length === 0 ? <p className="rl-empty">No recurring complaint history is recorded.</p> : <div className="rl-asset-grid">{recurring.map((item) => <article key={item.assetId}><span className="rl-eyebrow">{item.assetId}</span><h3>{item.complaintCount} complaints</h3><p>{item.reopenedCount} reopened · {item.failedVerifications} failed verifications</p><small>{item.categories.map((entry: any) => `${entry.category} (${entry.count})`).join(", ")}</small><p className="rl-recurring-reason"><strong>Why flagged:</strong> {item.reason}</p><p className="rl-recurring-reason"><strong>Suggested action:</strong> {item.recommendation}</p></article>)}</div>}
            </section>
          </div>
        )}

        <footer className="rl-footer"><span>RepairLoop · Report. Repair. Verify.</span><button type="button" onClick={() => void logout()}>Log out</button></footer>
      </main>
    </div>
  );
}
