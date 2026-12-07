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
import type { ApiResponse, DashboardAnalytics, DepartmentDirectoryRecord, DepartmentSuggestion, OfficerAccount, OfficerDashboardSummary, PublicUser } from "../../shared/types";
import { departmentCategoryGroup, governmentDepartmentCategories } from "../../shared/departmentCategories";
import { ApiRequestError, apiRequest, jsonRequest } from "./api";
import { Card, CivicHeatmap, EmptyState, Icon, LoadingState, PageHeader, Toast, type Theme } from "./DashboardShell";

const statuses = ["Submitted", "Assigned", "Acknowledged", "In Progress", "Awaiting Verification", "Verified", "Reopened", "Closed"];
const complaintCategories = [
  "Streetlight", "Water Leakage", "Public Tap", "Classroom Fan", "Public Furniture",
  "Public Facility", "Pothole / Damaged Road", "Garbage Overflow", "Blocked Drainage",
  "Park Maintenance", "Public Sanitation", "Other", ...governmentDepartmentCategories,
];

export default function Dashboard() {
  const scannedAssetId = new URLSearchParams(window.location.search).get("assetId") ?? "";
  const [user, setUser] = useState<PublicUser | null>(null);
  const [complaints, setComplaints] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [editingAsset, setEditingAsset] = useState<any | null>(null);
  const [departments, setDepartments] = useState<DepartmentDirectoryRecord[]>([]);
  const [editingDepartment, setEditingDepartment] = useState<DepartmentDirectoryRecord | null>(null);
  const [reportSuggestions, setReportSuggestions] = useState<DepartmentSuggestion[]>([]);
  const [reportSuggestionsLoading, setReportSuggestionsLoading] = useState(false);
  const [routingSuggestions, setRoutingSuggestions] = useState<DepartmentSuggestion[]>([]);
  const [routingSuggestionsLoading, setRoutingSuggestionsLoading] = useState(false);
  const [selectedSuggestedDepartmentId, setSelectedSuggestedDepartmentId] = useState("");
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [officers, setOfficers] = useState<OfficerAccount[]>([]);
  const [officerProvisionDepartmentId, setOfficerProvisionDepartmentId] = useState("");
  const [officerProvisionJurisdiction, setOfficerProvisionJurisdiction] = useState("");
  const [officerDashboard, setOfficerDashboard] = useState<OfficerDashboardSummary | null>(null);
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
  const [locationFilter, setLocationFilter] = useState("");
  const [selectedComplaintId, setSelectedComplaintId] = useState("");
  const selectedComplaint = complaints.find((item) => item._id === selectedComplaintId);
  const selectedComplaintOfficerId = selectedComplaint?.departmentRouting?.assignedOfficer
    ? String(selectedComplaint.departmentRouting.assignedOfficer._id ?? selectedComplaint.departmentRouting.assignedOfficer)
    : "";
  const verifiedOfficerDepartments = departments.filter(
    (department) => department.active && department.jurisdictionVerified && !department.isDemonstration
  );
  const selectedOfficerProvisionDepartment =
    verifiedOfficerDepartments.find((department) => department._id === officerProvisionDepartmentId) ??
    verifiedOfficerDepartments[0];
  const [theme, setTheme] = useState<Theme>(() => {
    const savedTheme = localStorage.getItem("repairloop-theme");
    if (savedTheme === "dark" || savedTheme === "light") return savedTheme;
    return "light";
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

    const [complaintData, notificationData, departmentData] = await Promise.all([
      apiRequest<ApiResponse>("/api/complaints"),
      apiRequest<ApiResponse>("/api/notifications"),
      apiRequest<ApiResponse>("/api/departments"),
    ]);
    setComplaints(complaintData.complaints ?? []);
    setNotifications(notificationData.notifications ?? []);
    setDepartments(departmentData.departments ?? []);

    if (profile.user.role === "officer") {
      const officerData = await apiRequest<ApiResponse>("/api/officer/dashboard");
      setOfficerDashboard(officerData.officerDashboard ?? null);
      setAssets([]);
      setImpact(null);
      setDashboard(null);
      setHeatmap(null);
      if (scannedAssetId) setTab("officer-complaints");
      return;
    }

    const [assetData, impactData, dashboardData, heatmapData] = await Promise.all([
      apiRequest<ApiResponse>("/api/assets"),
      apiRequest<ApiResponse>("/api/community/impact"),
      apiRequest<ApiResponse>("/api/analytics/dashboard"),
      apiRequest<ApiResponse>("/api/heatmap"),
    ]);
    if (!dashboardData.dashboard) throw new Error("The server returned invalid dashboard analytics.");
    setAssets(assetData.assets ?? []);
    setImpact(impactData.impact ?? null);
    setDashboard(dashboardData.dashboard);
    setHeatmap(heatmapData.heatmap ?? null);
    setOfficerDashboard(null);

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
      const [userData, analytics, officerData] = await Promise.all([
        apiRequest<ApiResponse>("/api/users"),
        apiRequest<ApiResponse>("/api/analytics/recurring"),
        apiRequest<ApiResponse>("/api/officers"),
      ]);
      setUsers(userData.users ?? []);
      setOfficers(officerData.officers ?? []);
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

  useEffect(() => {
    setReportSuggestions([]);
    setSelectedSuggestedDepartmentId("");
    if (tab !== "report" || !reportCategory.trim() || !reportLocation.trim()) {
      setReportSuggestionsLoading(false);
      return;
    }

    const controller = new AbortController();
    setReportSuggestionsLoading(true);
    const timeout = window.setTimeout(() => {
      const query = new URLSearchParams({ category: reportCategory, location: reportLocation });
      void apiRequest<ApiResponse>(`/api/departments/recommendation?${query}`, { signal: controller.signal })
        .then((result) => setReportSuggestions(result.suggestions ?? []))
        .catch((error) => {
          if (!controller.signal.aborted) {
            notify(error instanceof Error ? error.message : "Could not load department suggestions.", false);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setReportSuggestionsLoading(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [tab, reportCategory, reportLocation]);

  useEffect(() => {
    if (
      tab !== "details" ||
      !selectedComplaint ||
      (user?.role !== "citizen" && user?.role !== "admin")
    ) {
      setRoutingSuggestions([]);
      setRoutingSuggestionsLoading(false);
      return;
    }
    const controller = new AbortController();
    setRoutingSuggestionsLoading(true);
    const query = new URLSearchParams({
      category: selectedComplaint.category,
      location: selectedComplaint.location,
    });
    void apiRequest<ApiResponse>(`/api/departments/recommendation?${query}`, { signal: controller.signal })
      .then((result) => setRoutingSuggestions(result.suggestions ?? []))
      .catch((error) => {
        if (!controller.signal.aborted) {
          notify(error instanceof Error ? error.message : "Could not load department options.", false);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRoutingSuggestionsLoading(false);
      });
    return () => controller.abort();
  }, [tab, selectedComplaintId, selectedComplaint?.category, selectedComplaint?.location, user?.role]);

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
    if (selectedSuggestedDepartmentId) data.set("departmentId", selectedSuggestedDepartmentId);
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

  async function saveDepartment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const form = event.currentTarget;
    const values = new FormData(form);
    const body = {
      name: String(values.get("name") ?? ""),
      authorityName: String(values.get("authorityName") ?? ""),
      state: String(values.get("state") ?? ""),
      district: String(values.get("district") ?? ""),
      cityTaluk: String(values.get("cityTaluk") ?? ""),
      jurisdiction: String(values.get("jurisdiction") ?? ""),
      categories: [
        ...values.getAll("categories").map(String),
        ...String(values.get("otherCategories") ?? "").split(",").map((item) => item.trim()).filter(Boolean),
      ],
      officialWebsite: String(values.get("officialWebsite") ?? "").trim(),
      contactPhone: String(values.get("contactPhone") ?? "").trim(),
      contactEmail: String(values.get("contactEmail") ?? "").trim(),
      isDemonstration: values.get("isDemonstration") === "on",
      active: values.get("active") === "on",
    };
    if (body.categories.length === 0) {
      notify("Select at least one service category or enter an additional category.", false);
      setBusy(false);
      return;
    }
    try {
      const editing = Boolean(editingDepartment);
      const path = editing ? `/api/departments/${encodeURIComponent(editingDepartment!._id)}` : "/api/departments";
      const result = await apiRequest<ApiResponse>(path, jsonRequest(editing ? "PATCH" : "POST", body));
      notify(result.message, true);
      form.reset();
      setEditingDepartment(null);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not save this department.", false);
    } finally {
      setBusy(false);
    }
  }

  async function verifyDepartmentContact(departmentId: string) {
    const evidence = window.prompt("Enter the source used to verify these details (for example, the official government directory URL or document reference):");
    if (!evidence || evidence.trim().length < 8) {
      notify("Verification evidence must be at least 8 characters.", false);
      return;
    }
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        `/api/departments/${encodeURIComponent(departmentId)}/verify-contact`,
        jsonRequest("POST", { evidence: evidence.trim() })
      );
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not verify department contact details.", false);
    } finally {
      setBusy(false);
    }
  }

  async function verifyDepartmentJurisdiction(departmentId: string) {
    const evidence = window.prompt("Enter the source used to verify this department's actual jurisdiction (official source URL or document reference):");
    if (!evidence || evidence.trim().length < 8) {
      notify("Jurisdiction verification evidence must be at least 8 characters.", false);
      return;
    }
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        `/api/departments/${encodeURIComponent(departmentId)}/verify-jurisdiction`,
        jsonRequest("POST", { evidence: evidence.trim() })
      );
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not verify the department jurisdiction.", false);
    } finally {
      setBusy(false);
    }
  }

  async function assignDepartment(complaintId: string, departmentId: string) {
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        `/api/complaints/${encodeURIComponent(complaintId)}/department`,
        jsonRequest("PATCH", { departmentId: departmentId || null })
      );
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update internal department assignment.", false);
    } finally {
      setBusy(false);
    }
  }

  async function assignDepartmentOfficer(complaintId: string, officerId: string) {
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        `/api/complaints/${encodeURIComponent(complaintId)}/officer-assignment`,
        jsonRequest("PATCH", { officerId: officerId || null })
      );
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update the department officer assignment.", false);
    } finally {
      setBusy(false);
    }
  }

  async function createOfficer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        "/api/officers",
        jsonRequest("POST", {
          name: String(values.get("name") ?? ""),
          email: String(values.get("email") ?? ""),
          password: String(values.get("password") ?? ""),
          departmentId: String(values.get("departmentId") ?? ""),
          jurisdiction: String(values.get("jurisdiction") ?? ""),
          isDemoAccount: values.get("isDemoAccount") === "on",
        })
      );
      notify(result.message, true);
      form.reset();
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not create the officer account.", false);
    } finally {
      setBusy(false);
    }
  }

  async function saveOfficerAssignment(event: FormEvent<HTMLFormElement>, officerId: string) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        `/api/officers/${encodeURIComponent(officerId)}/assignment`,
        jsonRequest("PATCH", {
          departmentId: String(values.get("departmentId") ?? ""),
          jurisdiction: String(values.get("jurisdiction") ?? ""),
        })
      );
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update the officer's jurisdiction.", false);
    } finally {
      setBusy(false);
    }
  }

  async function setOfficerActive(account: OfficerAccount) {
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        `/api/officers/${encodeURIComponent(account.id)}/active`,
        jsonRequest("PATCH", { active: !account.active })
      );
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update the officer account.", false);
    } finally {
      setBusy(false);
    }
  }

  async function acknowledgeOfficerComplaint(event: FormEvent<HTMLFormElement>, complaintId: string) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        `/api/complaints/${encodeURIComponent(complaintId)}/officer/acknowledge`,
        jsonRequest("POST", { message: String(values.get("message") ?? "") })
      );
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not acknowledge this complaint.", false);
    } finally {
      setBusy(false);
    }
  }

  async function sendOfficerResponse(event: FormEvent<HTMLFormElement>, complaintId: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        `/api/complaints/${encodeURIComponent(complaintId)}/officer/responses`,
        jsonRequest("POST", { message: String(values.get("message") ?? "") })
      );
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not send this officer response.", false);
    } finally {
      setBusy(false);
    }
  }

  async function saveDepartmentResponse(event: FormEvent<HTMLFormElement>, complaintId: string) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const result = await apiRequest<ApiResponse>(
        `/api/complaints/${encodeURIComponent(complaintId)}/department-response`,
        jsonRequest("PATCH", { response: String(values.get("response") ?? "") })
      );
      notify(result.message, true);
      await loadAll();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not save the department response.", false);
    } finally {
      setBusy(false);
    }
  }

  async function updateProgress(event: FormEvent<HTMLFormElement>, complaintId: string) {
    event.preventDefault();
    setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const progressPath = user?.role === "officer"
        ? `/api/complaints/${complaintId}/officer/progress`
        : `/api/complaints/${complaintId}/progress`;
      const response = await fetch(progressPath, {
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
        ["departments", "Government Departments"], ["heatmap", "Problem heatmap"], ["users", "Users"], ["analytics", "Analytics"], ["notifications", "Notifications"], ["profile", "Profile"],
      ]
    : user?.role === "worker"
      ? [
          ["overview", "Overview"], ["assignments", "Assigned complaints"],
          ["departments", "Government Departments"], ["heatmap", "Problem heatmap"], ["notifications", "Notifications"], ["profile", "Profile"],
        ]
    : user?.role === "officer"
      ? [
          ["overview", "Officer dashboard"], ["officer-complaints", "Department complaints"],
          ["departments", "Government Departments"], ["notifications", "Notifications"], ["profile", "Profile"],
        ]
      : [
          ["overview", "Overview"], ["complaints", "My complaints"], ["report", "Report issue"],
          ["scan", "Scan & report"], ["assets", "Assets"], ["impact", "Community impact"],
          ["departments", "Government Departments"], ["heatmap", "Problem heatmap"], ["notifications", "Notifications"], ["profile", "Profile"],
        ];
  function getNavIcon(label: string): "grid" | "search" | "bell" | "profile" | "report" | "scan" | "asset" | "impact" | "map" | "complaint" | "building" {
    if (label === "Overview") return "grid";
    if (label.includes("complaint") || label.includes("Complaints")) return "complaint";
    if (label.includes("Report")) return "report";
    if (label.includes("Scan")) return "scan";
    if (label.includes("Assets")) return "asset";
    if (label.includes("Impact")) return "impact";
    if (label.includes("heatmap")) return "map";
    if (label.includes("Department")) return "building";
    if (label.includes("Notifications")) return "bell";
    if (label.includes("Profile") || label.includes("Users")) return "profile";
    return "grid";
  }
  const visibleComplaints = complaints.filter((item) => {
    const search = complaintSearch.trim().toLowerCase();
    const matchesSearch = !search || [
      item._id, item.title, item.category, item.location,
    ].some((value) => String(value ?? "").toLowerCase().includes(search));
    return matchesSearch &&
      (!statusFilter || item.status === statusFilter) &&
      (!categoryFilter || item.category === categoryFilter) &&
      (!locationFilter || String(item.location ?? "").toLowerCase().includes(locationFilter.trim().toLowerCase()));
  });
  const pageTitle = tab === "details"
    ? "Complaint details"
    : navItems.find(([id]) => id === tab)?.[1] ?? "RepairLoop";
  const maxCategoryCount = Math.max(1, ...(impact?.categories ?? []).map((item: any) => item.count));
  const rawResolutionRate = dashboard?.summary.resolutionPercentage;
  const resolutionRate = typeof rawResolutionRate === "number" && Number.isFinite(rawResolutionRate)
    ? Math.min(100, Math.max(0, rawResolutionRate))
    : null;
  const chartStatuses = statuses.map((status) => ({
    status,
    count: dashboard?.statusBreakdown.find((item) => item.status === status)?.count ?? 0,
  }));
  const statusColors: Record<string, string> = {
    Submitted: "var(--aura-warning)",
    Assigned: "var(--aura-warning)",
    Acknowledged: "var(--aura-info)",
    "In Progress": "var(--aura-info)",
    "Awaiting Verification": "var(--aura-warning)",
    Verified: "var(--aura-lime)",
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
        <p className="rl-nav-caption">AURA / WORKSPACE</p>
        <nav className="rl-sidebar-nav" aria-label={`${user?.role ?? "Citizen"} dashboard`}>
          {navItems.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={(tab === id || (tab === "details" && (id === "complaints" || id === "officer-complaints"))) ? "active" : ""}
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
          <div><strong>{user?.name ?? "Loading account"}</strong><small>{user?.isDemoAccount ? "DEMO officer account" : user?.role ?? " "}</small></div>
          <button type="button" aria-label="Log out" onClick={() => void logout()}><Icon name="logout" size={17} /></button>
        </div>
      </aside>

      <main className="rl-workspace">
        <header className="rl-topbar">
          <div className="rl-topbar-heading">
            <button type="button" className="rl-mobile-menu" aria-label="Open navigation" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(true)}>
              <Icon name="menu" size={19} />
            </button>
            <div><span>AURA / {user?.role?.toUpperCase() ?? "ACCOUNT"}</span><h1>{pageTitle}</h1></div>
          </div>
          <div className="rl-topbar-tools">
            <form
              className="rl-global-search"
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                setTab(user?.role === "worker" ? "assignments" : user?.role === "officer" ? "officer-complaints" : "complaints");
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
              eyebrow={user?.role === "admin" ? "SYSTEM OVERVIEW" : user?.role === "officer" ? "DEPARTMENT WORK QUEUE" : user?.role === "worker" ? "YOUR WORK QUEUE" : "YOUR COMMUNITY DASHBOARD"}
              title={`Welcome back, ${user?.name?.split(" ")[0] ?? "there"}`}
              description={user?.role === "officer" ? "Review complaints assigned to your department and authorized jurisdiction." : "Track real reports and repairs from submission through verification."}
              actions={user?.role === "citizen" ? (
                <>
                  <button type="button" className="rl-secondary" onClick={() => setTab("scan")}>Scan QR</button>
                  <button type="button" className="rl-primary" onClick={() => setTab("report")}>＋ Report an issue</button>
                </>
              ) : undefined}
            />
            {user?.role === "officer" ? (
              <>
                <section className="rl-stat-grid rl-stat-grid-six rl-overview-kpis" aria-label="Department complaint statistics">
                  <article className="rl-kpi-total"><span className="rl-kpi-label">Total assigned</span><strong>{officerDashboard?.total ?? "—"}</strong><small>Within your verified scope</small></article>
                  <article className="rl-kpi-pending"><span className="rl-kpi-label">Awaiting acknowledgement</span><strong>{officerDashboard?.awaitingAcknowledgement ?? "—"}</strong><small>New or assigned reports</small></article>
                  <article className="rl-kpi-progress"><span className="rl-kpi-label">In progress</span><strong>{officerDashboard?.inProgress ?? "—"}</strong><small>Repair work underway</small></article>
                  <article className="rl-kpi-pending"><span className="rl-kpi-label">Awaiting verification</span><strong>{officerDashboard?.awaitingVerification ?? "—"}</strong><small>Citizen confirmation requested</small></article>
                  <article className="rl-kpi-resolved"><span className="rl-kpi-label">Resolved</span><strong>{officerDashboard?.resolved ?? "—"}</strong><small>Verified or closed</small></article>
                  <article className="rl-kpi-overdue"><span className="rl-kpi-label">Overdue</span><strong>{officerDashboard?.overdue ?? "—"}</strong><small>Past recorded deadline</small></article>
                </section>
                <section className="rl-content-grid rl-overview-lower">
                  <Card className="rl-recent-card">
                    <div className="rl-card-heading"><div><span className="rl-eyebrow">AUTHORIZED QUEUE</span><h2>Recent department complaints</h2></div>
                      <button type="button" className="rl-link-button" onClick={() => setTab("officer-complaints")}>View queue →</button>
                    </div>
                    {complaints.slice(0, 5).length === 0
                      ? <EmptyState title="No department complaints" description="No complaint is currently assigned to your authorized department and jurisdiction." />
                      : <div className="rl-activity-list">{complaints.slice(0, 5).map((item) => <button key={item._id} type="button" onClick={() => { setSelectedComplaintId(String(item._id)); setTab("details"); }}>
                          <span className="rl-activity-dot" /><span><strong>{item.title}</strong><small>{item.category} · {item.location}</small><small>{item.status} · {new Date(item.createdAt).toLocaleString()}</small></span>
                        </button>)}</div>}
                  </Card>
                  <article className="rl-card">
                    <div className="rl-card-heading"><div><span className="rl-eyebrow">BACKEND EVENTS</span><h2>Recent updates</h2></div></div>
                    {notifications.slice(0, 5).length === 0
                      ? <p className="rl-empty">Complaint activity will appear here when recorded.</p>
                      : <div className="rl-activity-list">{notifications.slice(0, 5).map((item) => <button key={item.id} type="button" onClick={() => { setSelectedComplaintId(String(item.complaintId)); setTab("details"); }}>
                          <span className="rl-activity-dot" /><span><strong>{item.status}</strong><small>{item.complaintTitle}</small><small>{new Date(item.createdAt).toLocaleString()}</small></span>
                        </button>)}</div>}
                  </article>
                </section>
              </>
            ) : (
            <>
            <section className="rl-stat-grid rl-stat-grid-six rl-overview-kpis" aria-label="Complaint statistics">
              <article className="rl-kpi-total"><span className="rl-kpi-label"><span className="rl-kpi-icon"><Icon name="complaint" size={15} /></span>Total complaints</span><strong>{dashboard?.summary.total ?? "—"}</strong><small>Within your authorized view</small></article>
              <article className="rl-kpi-resolved"><span className="rl-kpi-label"><span className="rl-kpi-icon"><Icon name="impact" size={15} /></span>Resolved complaints</span><strong>{dashboard?.summary.resolved ?? "—"}</strong><small>Verified or closed</small></article>
              <article className="rl-kpi-pending"><span className="rl-kpi-label"><span className="rl-kpi-icon"><Icon name="report" size={15} /></span>Pending complaints</span><strong>{dashboard?.summary.pending ?? "—"}</strong><small>Submitted, assigned, or reopened</small></article>
              <article className="rl-kpi-progress"><span className="rl-kpi-label"><span className="rl-kpi-icon"><Icon name="scan" size={15} /></span>In progress</span><strong>{dashboard?.summary.inProgress ?? "—"}</strong><small>Including verification requests</small></article>
              <article className="rl-kpi-overdue"><span className="rl-kpi-label"><span className="rl-kpi-icon"><Icon name="bell" size={15} /></span>Overdue complaints</span><strong>{dashboard?.summary.overdue ?? "—"}</strong><small>Past their recorded deadline</small></article>
              <article className="rl-kpi-rate"><span className="rl-kpi-label"><span className="rl-kpi-icon"><Icon name="impact" size={15} /></span>Resolution rate</span><strong>{resolutionRate === null ? "—" : `${resolutionRate}%`}</strong>{resolutionRate !== null && <div className="rl-rate-meter" role="progressbar" aria-label="Complaint resolution rate" aria-valuemin={0} aria-valuemax={100} aria-valuenow={resolutionRate}><span style={{ width: `${resolutionRate}%` }} /></div>}<small>Resolved / total complaints</small></article>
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
                        <Line type="monotone" dataKey="reported" name="Reported" stroke="var(--aura-accent)" strokeWidth={2.5} dot={false} />
                        <Line type="monotone" dataKey="resolved" name="Resolved" stroke="var(--aura-lime)" strokeWidth={2.5} dot={false} />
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
            </>
            )}
          </div>
        )}

        {(tab === "complaints" || tab === "assignments" || tab === "officer-complaints") && (
          <div className="rl-page rl-records-page">
            <section className="rl-card">
              <div className="rl-card-heading"><div><span className="rl-eyebrow">{tab === "assignments" ? "WORKER QUEUE" : tab === "officer-complaints" ? "AUTHORIZED DEPARTMENT QUEUE" : "TRACKING"}</span><h2>{tab === "assignments" ? "Assigned complaints" : tab === "officer-complaints" ? "Department complaints" : user?.role === "admin" ? "All complaints" : "My complaints"}</h2></div>
                <span className="rl-result-count">{visibleComplaints.length} records</span>
              </div>
              <div className="rl-filters">
                <label className="rl-search"><span aria-hidden="true">⌕</span><input aria-label="Search complaints" placeholder="Search title, location or ID" value={complaintSearch} onChange={(event) => setComplaintSearch(event.target.value)} /></label>
                <label><span className="sr-only">Filter by status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
                <label><span className="sr-only">Filter by category</span><select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="">All categories</option>{[...new Set(complaints.map((item) => item.category))].map((category) => <option key={category}>{category}</option>)}</select></label>
                {user?.role === "officer" && <label><span className="sr-only">Filter by location</span><input value={locationFilter} onChange={(event) => setLocationFilter(event.target.value)} placeholder="Filter location" /></label>}
              </div>
              {tab === "complaints" && user?.role === "citizen" ? (
                <div className="rl-complaint-grid">
                  {visibleComplaints.map((item) => (
                    <article className="rl-complaint-card" key={item._id}>
                      <div className="rl-complaint-cover">
                        {item.photograph
                          ? <img src={item.photograph} alt={`Reported issue: ${item.title}`} />
                          : <div className="rl-complaint-placeholder"><Icon name="asset" size={24} /><span>{item.category}</span></div>}
                        <span className={`rl-badge status-${String(item.status).replaceAll(" ", "-").toLowerCase()}`}>{item.status}</span>
                      </div>
                      <div className="rl-complaint-body">
                        <span className="rl-complaint-id">RL-{String(item._id).slice(-8)}</span>
                        <h3>{item.title}</h3>
                        <p className="rl-complaint-location"><Icon name="map" size={14} />{item.location}</p>
                        <div className="rl-complaint-meta"><span>{item.category}</span><time>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : "Date unavailable"}</time></div>
                        <section className="rl-responsible-mini" aria-label="Responsible Department">
                          <strong>Responsible Department</strong>
                          {item.departmentRouting?.assignedDepartment?.jurisdictionVerified &&
                          item.departmentRouting?.assignedOfficer &&
                          item.departmentRouting.assignedOfficer.active !== false
                            ? <span>Assigned: {item.departmentRouting.assignedDepartment?.name ?? "Department"} · {item.departmentRouting.assignedOfficer.name}</span>
                            : <span>Department assignment pending</span>}
                          {item.departmentRouting?.suggestedDepartment && <small>Suggested department: {item.departmentRouting.suggestedDepartment.name}</small>}
                          {item.departmentRouting?.suggestedDepartment && <small>Authority: {item.departmentRouting.suggestedDepartment.authorityName}</small>}
                          {item.departmentRouting?.assignmentStatus && <small>{item.departmentRouting.assignmentStatus}</small>}
                          <small>Not submitted to a government office through RepairLoop.</small>
                          <small>Recommendation may require verification.</small>
                        </section>
                        <div className="rl-complaint-footer"><span>Priority <strong>{item.priority ?? "Not set"}</strong></span><button className="rl-secondary" type="button" onClick={() => { setSelectedComplaintId(item._id); setTab("details"); }}>View details</button></div>
                      </div>
                    </article>
                  ))}
                  {visibleComplaints.length === 0 && <div className="rl-complaint-empty">{loading ? "Loading complaints…" : "No complaints match these filters."}</div>}
                </div>
              ) : (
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
              )}
            </section>
          </div>
        )}

        {tab === "details" && (
          <div className="rl-page rl-detail-page">
            <button className="rl-back-button" type="button" onClick={() => setTab(user?.role === "worker" ? "assignments" : user?.role === "officer" ? "officer-complaints" : "complaints")}>← Back to complaints</button>
            {!selectedComplaint ? <section className="rl-card"><p className="rl-empty">That complaint is not available in your authorized records.</p></section> : (
              <section className="rl-detail-grid">
                <article className="rl-card rl-card-wide">
                  <div className="rl-card-heading"><div><span className="rl-eyebrow">COMPLAINT {selectedComplaint._id}</span><h2>{selectedComplaint.title}</h2></div><span className={`rl-badge status-${String(selectedComplaint.status).replaceAll(" ", "-").toLowerCase()}`}>{selectedComplaint.status}</span></div>
                  <div className="rl-detail-facts"><span><small>Category</small><strong>{selectedComplaint.category}</strong></span><span><small>Location</small><strong>{selectedComplaint.location}</strong></span><span><small>Priority</small><strong>{selectedComplaint.priority ?? "Not set"}</strong></span><span><small>Submitted</small><strong>{selectedComplaint.createdAt ? new Date(selectedComplaint.createdAt).toLocaleString() : "—"}</strong></span></div>
                  <section className="rl-department-routing" aria-label="Responsible Department">
                    <div className="rl-card-heading"><div><span className="rl-eyebrow">RESPONSIBLE DEPARTMENT</span><h3>Department routing</h3></div>
                      <span className="rl-badge">{selectedComplaint.departmentRouting?.assignmentStatus ?? "Not Suggested"}</span>
                    </div>
                    {selectedComplaint.departmentRouting?.suggestedDepartment ? (
                      <>
                        <p><strong>Suggested department:</strong> {selectedComplaint.departmentRouting.suggestedDepartment.name}</p>
                        <p><strong>Government authority (listed):</strong> {selectedComplaint.departmentRouting.suggestedDepartment.authorityName}</p>
                        {selectedComplaint.departmentRouting.suggestedDepartment.isDemonstration && <p className="rl-demo-label">Demonstration data — this is not a verified government department or jurisdiction.</p>}
                        <p><strong>Reason:</strong> {selectedComplaint.departmentRouting.suggestionReason || "This category and location matched the department directory."}</p>
                        {selectedComplaint.departmentRouting.suggestedAt && <p><strong>Suggested:</strong> {new Date(selectedComplaint.departmentRouting.suggestedAt).toLocaleString()}</p>}
                        {selectedComplaint.departmentRouting.suggestionSource === "citizen-selected" && <p>The citizen selected this department from the jurisdiction-matched options.</p>}
                        {selectedComplaint.departmentRouting.suggestedDepartment.contactDetailsVerified ? (
                          <p>
                            <strong>Verified contact:</strong>{" "}
                            {selectedComplaint.departmentRouting.suggestedDepartment.contactPhone || "No phone listed"}
                            {selectedComplaint.departmentRouting.suggestedDepartment.contactEmail ? ` · ${selectedComplaint.departmentRouting.suggestedDepartment.contactEmail}` : ""}
                            {selectedComplaint.departmentRouting.suggestedDepartment.officialWebsite && <> · <a href={selectedComplaint.departmentRouting.suggestedDepartment.officialWebsite} target="_blank" rel="noreferrer">Official website</a></>}
                          </p>
                        ) : <p>Department contact details have not been verified.</p>}
                      </>
                    ) : <p>No department is suggested because the directory has no category and locality match.</p>}
                    {selectedComplaint.departmentRouting?.assignedDepartment && (
                      <>
                        <p><strong>Internally assigned department:</strong> {selectedComplaint.departmentRouting.assignedDepartment.name} ({selectedComplaint.departmentRouting.assignedDepartment.authorityName})</p>
                        {selectedComplaint.departmentRouting.assignedDepartment.isDemonstration && <p className="rl-demo-label">Demonstration data — this is not a verified government department or jurisdiction.</p>}
                        <p><strong>Jurisdiction verification:</strong> {selectedComplaint.departmentRouting.assignedDepartment.jurisdictionVerified ? "Evidence recorded" : "Not verified"}</p>
                        <p><strong>Assignment date:</strong> {selectedComplaint.departmentRouting.assignedAt ? new Date(selectedComplaint.departmentRouting.assignedAt).toLocaleString() : "Not recorded"}</p>
                        <p><strong>Responsible officer:</strong> {selectedComplaint.departmentRouting.assignedDepartment.jurisdictionVerified && selectedComplaint.departmentRouting.assignedOfficer?.active !== false
                          ? selectedComplaint.departmentRouting.assignedOfficer?.name ?? "Department assignment pending"
                          : "Department assignment pending"}</p>
                      </>
                    )}
                    {!selectedComplaint.departmentRouting?.assignedDepartment && <p><strong>Responsible officer:</strong> Department assignment pending</p>}
                    <p><strong>Government submission:</strong> RepairLoop has not submitted this complaint to a government office.</p>
                    {selectedComplaint.departmentRouting?.departmentResponse && <p><strong>Department response:</strong> {selectedComplaint.departmentRouting.departmentResponse}</p>}
                    {selectedComplaint.departmentRouting?.departmentResponseAt && <p><strong>Response recorded:</strong> {new Date(selectedComplaint.departmentRouting.departmentResponseAt).toLocaleString()}</p>}
                    <p className="rl-routing-note">Department recommendations may require verification. This suggestion is not an official submission or confirmation of jurisdiction.</p>
                  </section>
                  <p className="rl-description">{selectedComplaint.description}</p>
                  {selectedComplaint.photograph && <img className="rl-detail-photo" src={selectedComplaint.photograph} alt={`Reported issue: ${selectedComplaint.title}`} />}
                  {selectedComplaint.beforeRepairPhotos?.length > 0 && <div><h3>Before repair</h3><div className="rl-photo-row">{selectedComplaint.beforeRepairPhotos.map((photo: string) => <img key={photo} src={photo} alt="Before repair" />)}</div></div>}
                  {selectedComplaint.afterRepairPhotos?.length > 0 && <div><h3>After repair</h3><div className="rl-photo-row">{selectedComplaint.afterRepairPhotos.map((photo: string) => <img key={photo} src={photo} alt="After repair" />)}</div></div>}
                  {selectedComplaint.evidencePhotos?.length > 0 && !selectedComplaint.beforeRepairPhotos?.length && <div><h3>Repair evidence</h3><div className="rl-photo-row">{selectedComplaint.evidencePhotos.map((photo: string) => <img key={photo} src={photo} alt="Repair evidence" />)}</div></div>}
                  {selectedComplaint.repairNotes?.length > 0 && <div className="rl-repair-notes"><h3>Worker notes</h3>{selectedComplaint.repairNotes.map((note: any, index: number) => <p key={`${note.at}-${index}`}>{note.text}<small>{note.at ? new Date(note.at).toLocaleString() : ""}</small></p>)}</div>}
                  {selectedComplaint.officerResponses?.length > 0 && (
                    <div className="rl-repair-notes">
                      <h3>Department officer responses and repair updates</h3>
                      {selectedComplaint.officerResponses.map((entry: any) => (
                        <article key={entry._id}>
                          <strong>{entry.kind === "acknowledgement" ? "Acknowledgement" : entry.kind === "progress" ? "Repair progress" : "Officer response"}</strong>
                          <p>{entry.message}</p>
                          <small>{entry.officer?.name ? `${entry.officer.name} · ` : ""}{entry.at ? new Date(entry.at).toLocaleString() : "Time not recorded"}</small>
                          {entry.beforePhotos?.length > 0 && <div><h4>Before repair</h4><div className="rl-photo-row">{entry.beforePhotos.map((photo: string) => <img key={photo} src={photo} alt="Officer repair before evidence" />)}</div></div>}
                          {entry.afterPhotos?.length > 0 && <div><h4>After repair</h4><div className="rl-photo-row">{entry.afterPhotos.map((photo: string) => <img key={photo} src={photo} alt="Officer repair after evidence" />)}</div></div>}
                        </article>
                      ))}
                    </div>
                  )}

                  {user?.role === "admin" && selectedComplaint.status !== "Verified" && (
                    <label className="rl-assignment">Assign maintenance worker
                      <select defaultValue={selectedComplaint.worker?._id ?? ""} disabled={busy} onChange={(event) => event.target.value && void assignComplaint(selectedComplaint._id, event.target.value)}>
                        <option value="">Select worker</option>{users.filter((account) => account.role === "worker").map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
                      </select>
                    </label>
                  )}
                  {user?.role === "admin" && (
                    <label className="rl-assignment">Internally assign department
                      <select
                        value={selectedComplaint.departmentRouting?.assignedDepartment?._id ?? ""}
                        disabled={busy}
                        onChange={(event) => void assignDepartment(selectedComplaint._id, event.target.value)}
                      >
                        <option value="">No internal assignment</option>
                        {routingSuggestionsLoading && <option disabled>Loading jurisdiction matches…</option>}
                        {routingSuggestions.filter(({ department }) => department.jurisdictionVerified && !department.isDemonstration).map(({ department }) => <option key={department._id} value={department._id}>{department.name} · {department.cityTaluk}, {department.district}</option>)}
                      </select>
                      <small>This changes RepairLoop's internal assignment only; jurisdiction must be verified and no government office is contacted.</small>
                    </label>
                  )}
                  {user?.role === "admin" && selectedComplaint.departmentRouting?.assignedDepartment && (
                    <label className="rl-assignment">Assign department officer
                      <select
                        value={selectedComplaintOfficerId}
                        disabled={busy || !selectedComplaint.departmentRouting.assignedDepartment.jurisdictionVerified || selectedComplaint.departmentRouting.assignedDepartment.isDemonstration}
                        onChange={(event) => void assignDepartmentOfficer(selectedComplaint._id, event.target.value)}
                      >
                        <option value="">Department assignment pending</option>
                        {officers.filter((officer) =>
                          officer.active &&
                          officer.departmentId === selectedComplaint.departmentRouting.assignedDepartment._id
                        ).map((officer) => <option key={officer.id} value={officer.id}>{officer.name} · {officer.jurisdiction}</option>)}
                      </select>
                      <small>The backend verifies the officer's jurisdiction matches this complaint before saving.</small>
                    </label>
                  )}
                  {user?.role === "admin" && (
                    <form
                      key={`${selectedComplaint._id}-${selectedComplaint.departmentRouting?.departmentResponseAt ?? "no-response"}`}
                      className="rl-department-response-form"
                      onSubmit={(event) => void saveDepartmentResponse(event, selectedComplaint._id)}
                    >
                      <label>Response received from a department (record only if actually received)
                        <textarea name="response" maxLength={2000} defaultValue={selectedComplaint.departmentRouting?.departmentResponse ?? ""} />
                      </label>
                      <button className="rl-secondary" type="submit" disabled={busy}>Save response</button>
                    </form>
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
                  {user?.role === "officer" && ["Submitted", "Assigned"].includes(selectedComplaint.status) &&
                    (!selectedComplaintOfficerId || selectedComplaintOfficerId === user.id) && (
                    <form className="rl-progress" onSubmit={(event) => void acknowledgeOfficerComplaint(event, selectedComplaint._id)}>
                      <strong>Acknowledge and claim complaint</strong>
                      <label>Acknowledgement message<textarea name="message" required maxLength={2000} placeholder="Confirm receipt and explain the next review step." /></label>
                      <button className="rl-primary" type="submit" disabled={busy}>Acknowledge complaint</button>
                    </form>
                  )}
                  {user?.role === "officer" && selectedComplaintOfficerId === user.id &&
                    ["Acknowledged", "In Progress", "Awaiting Verification", "Reopened"].includes(selectedComplaint.status) && (
                    <form className="rl-progress" onSubmit={(event) => void sendOfficerResponse(event, selectedComplaint._id)}>
                      <strong>Send response to citizen</strong>
                      <label>Response<textarea name="message" required maxLength={2000} placeholder="Write an update for the citizen." /></label>
                      <button className="rl-secondary" type="submit" disabled={busy}>Send response</button>
                    </form>
                  )}
                  {user?.role === "officer" && selectedComplaintOfficerId === user.id &&
                    ["Acknowledged", "In Progress", "Reopened"].includes(selectedComplaint.status) && (
                    <form className="rl-progress" onSubmit={(event) => void updateProgress(event, selectedComplaint._id)}>
                      <strong>Record repair progress</strong>
                      <label>Progress status<select name="status" defaultValue="In Progress"><option value="In Progress">In progress</option><option value="Awaiting Verification">Repair completed — request citizen verification</option></select></label>
                      <label>Progress note<textarea name="note" required maxLength={2000} /></label>
                      <label>Before repair photos<input name="beforePhotos" type="file" multiple accept="image/jpeg,image/png,image/webp" /></label>
                      <label>After repair photos<input name="afterPhotos" type="file" multiple accept="image/jpeg,image/png,image/webp" /></label>
                      <small>Before and after evidence are required when requesting citizen verification.</small>
                      <button className="rl-primary" type="submit" disabled={busy}>Save repair progress</button>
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
                {reportCategory && !complaintCategories.includes(reportCategory) && <option value={reportCategory}>{reportCategory}</option>}
                {complaintCategories.map((category) => <option key={category}>{category}</option>)}
              </select></label>
              <label>Asset ID (if known)<input name="assetId" maxLength={50} placeholder="e.g. TL-001" value={reportAssetId} onChange={(event) => setReportAssetId(event.target.value)} /></label>
              <label>Location<input name="location" maxLength={200} required value={reportLocation} onChange={(event) => setReportLocation(event.target.value)} /></label>
              <section className="rl-department-routing rl-full" aria-live="polite">
                <span className="rl-eyebrow">RESPONSIBLE DEPARTMENT</span>
                {!reportCategory || !reportLocation
                  ? <p>Choose a category and enter a location to check the configured local jurisdiction.</p>
                  : reportSuggestionsLoading
                    ? <p>Checking configured departments for this location…</p>
                  : reportSuggestions.length === 0
                    ? <p>No configured department matches this category and location. You can still submit your complaint.</p>
                    : <>
                        <p><strong>Suggested department:</strong> {reportSuggestions[0].department.name}</p>
                        <p><strong>Government authority (listed):</strong> {reportSuggestions[0].department.authorityName}</p>
                        {reportSuggestions[0].department.isDemonstration && <p className="rl-demo-label">Demonstration data — this suggestion does not establish a verified authority or jurisdiction.</p>}
                        <p><strong>Reason:</strong> {reportSuggestions[0].reason}</p>
                        {reportSuggestions[0].department.contactDetailsVerified && (
                          <p><strong>Verified contact:</strong>{" "}
                            {[reportSuggestions[0].department.contactPhone, reportSuggestions[0].department.contactEmail].filter(Boolean).join(" · ") || "No phone or email listed"}
                            {reportSuggestions[0].department.officialWebsite && <> · <a href={reportSuggestions[0].department.officialWebsite} target="_blank" rel="noreferrer">Official website</a></>}
                          </p>
                        )}
                        <label>Optional manual department selection
                          <select value={selectedSuggestedDepartmentId} onChange={(event) => setSelectedSuggestedDepartmentId(event.target.value)}>
                            <option value="">Use the best match</option>
                            {reportSuggestions.map(({ department }) => <option key={department._id} value={department._id}>{department.name} · {department.cityTaluk}, {department.district}</option>)}
                          </select>
                        </label>
                      </>}
                <p className="rl-routing-note">Department recommendations may require verification. A recommendation is not an official government submission.</p>
              </section>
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

        {tab === "departments" && (
          <div className="rl-page rl-departments-page">
            <PageHeader
              eyebrow="PUBLIC DIRECTORY"
              title="Government Departments"
              description="Browse configured department records by service category. No sample authorities, contacts, websites, or jurisdictions are preloaded. Names and jurisdictions are directory information; RepairLoop does not submit complaints to government offices."
            />
            {user?.role === "admin" && (
            <section className="rl-card rl-form-card">
              <span className="rl-eyebrow">ADMINISTRATION</span>
              <h2>{editingDepartment ? "Edit department record" : "Add a department"}</h2>
              <form key={editingDepartment?._id ?? "new-department"} className="rl-form" onSubmit={(event) => void saveDepartment(event)}>
                <label>Department name<input name="name" maxLength={120} defaultValue={editingDepartment?.name ?? ""} required /></label>
                <label>Government authority (as listed; not independently verified)<input name="authorityName" maxLength={160} defaultValue={editingDepartment?.authorityName ?? ""} required /></label>
                <label>State<input name="state" maxLength={100} defaultValue={editingDepartment?.state ?? ""} required /></label>
                <label>District<input name="district" maxLength={100} defaultValue={editingDepartment?.district ?? ""} required /></label>
                <label>City / Taluk<input name="cityTaluk" maxLength={100} defaultValue={editingDepartment?.cityTaluk ?? ""} required /></label>
                <label>Jurisdiction description<input name="jurisdiction" maxLength={300} defaultValue={editingDepartment?.jurisdiction ?? ""} placeholder="Areas, roads, wards, or services covered" required /></label>
                <fieldset className="rl-category-options rl-full">
                  <legend>Responsible complaint categories</legend>
                  {governmentDepartmentCategories.map((category) => (
                    <label className="rl-check" key={category}>
                      <input name="categories" type="checkbox" value={category} defaultChecked={editingDepartment?.categories.includes(category)} />
                      {category}
                    </label>
                  ))}
                </fieldset>
                <label className="rl-full">Additional or legacy categories (comma-separated)
                  <input name="otherCategories" maxLength={1500} defaultValue={editingDepartment?.categories.filter((category) => !governmentDepartmentCategories.includes(category as typeof governmentDepartmentCategories[number])).join(", ") ?? ""} placeholder="Streetlight, Water Leakage" />
                </label>
                <label>Official website<input name="officialWebsite" type="url" maxLength={300} defaultValue={editingDepartment?.officialWebsite ?? ""} placeholder="Only enter an official URL with a source; hidden until verified" /></label>
                <label>Contact phone<input name="contactPhone" type="tel" maxLength={30} defaultValue={editingDepartment?.contactPhone ?? ""} placeholder="Only add a sourced government contact" /></label>
                <label>Contact email<input name="contactEmail" type="email" maxLength={254} defaultValue={editingDepartment?.contactEmail ?? ""} placeholder="Optional" /></label>
                <label className="rl-check"><input name="isDemonstration" type="checkbox" defaultChecked={editingDepartment?.isDemonstration ?? false} /> Clearly label as demonstration data</label>
                <label className="rl-check"><input name="active" type="checkbox" defaultChecked={editingDepartment?.active ?? true} /> Active for recommendations</label>
                <div className="rl-form-actions rl-full">
                  <button className="rl-primary" type="submit" disabled={busy}>{busy ? "Saving…" : editingDepartment ? "Save department" : "Add department"}</button>
                  {editingDepartment && <button className="rl-secondary" type="button" onClick={() => setEditingDepartment(null)}>Cancel</button>}
                </div>
              </form>
            </section>
            )}
            <section className="rl-card">
              <div className="rl-card-heading"><div><span className="rl-eyebrow">SERVICE AREAS</span><h2>Department categories</h2></div></div>
              <div className="rl-department-grid">
                {governmentDepartmentCategories.map((category) => {
                  const matchingDepartments = departments.filter((department) =>
                    department.categories.some((item) => departmentCategoryGroup(item) === departmentCategoryGroup(category))
                  );
                  return <article className="rl-department-card" key={category}>
                    <h3>{category}</h3>
                    {matchingDepartments.length
                      ? matchingDepartments.map((department) => <div className="rl-service-department" key={department._id}>
                          <strong>{department.name}</strong>
                          <span>Government authority (listed): {department.authorityName}</span>
                          <span>Jurisdiction: {department.jurisdiction} · {department.cityTaluk}, {department.district}, {department.state}</span>
                          <span>{department.jurisdictionVerified ? "Jurisdiction evidence recorded" : "Jurisdiction not verified"}</span>
                          {department.isDemonstration && <span className="rl-demo-label">DEMONSTRATION DATA — NOT VERIFIED</span>}
                          {department.contactDetailsVerified && department.officialWebsite && <a href={department.officialWebsite} target="_blank" rel="noreferrer">Verified official website</a>}
                          {department.contactDetailsVerified && (department.contactPhone || department.contactEmail) && <span>Verified contact: {[department.contactPhone, department.contactEmail].filter(Boolean).join(" · ")}</span>}
                          {!department.contactDetailsVerified && <small>Website and contact details are not verified.</small>}
                        </div>)
                      : <p>No department is configured for this service category. No sample authority or jurisdiction is assumed.</p>}
                  </article>;
                })}
              </div>
            </section>
            <section className="rl-card">
              <div className="rl-card-heading"><div><span className="rl-eyebrow">CONFIGURED JURISDICTIONS</span><h2>Department directory</h2></div><span className="rl-result-count">{departments.length} records</span></div>
              {departments.length === 0
                ? <EmptyState title={loading ? "Loading departments" : "No departments configured"} description="Add a department with its category mapping and city or district jurisdiction to enable recommendations." />
                : <div className="rl-department-grid">
                    {departments.map((department) => {
                      const internallyAssigned = complaints.filter((item) =>
                        item.departmentRouting?.assignedDepartment?._id === department._id
                      );
                      const suggested = complaints.filter((item) =>
                        !item.departmentRouting?.assignedDepartment &&
                        item.departmentRouting?.suggestedDepartment?._id === department._id
                      );
                      return <article className="rl-department-card" key={department._id}>
                        <div className="rl-card-heading"><h3>{department.name}</h3><span className={`rl-badge ${department.active ? "status-verified" : ""}`}>{department.active ? "Active" : "Inactive"}</span></div>
                        {department.isDemonstration && <p className="rl-demo-label">DEMONSTRATION DATA — NOT VERIFIED</p>}
                        <p><strong>Government authority (listed):</strong> {department.authorityName}</p>
                        <p><strong>Location:</strong> {department.cityTaluk}, {department.district}, {department.state}</p>
                        <p><strong>Jurisdiction:</strong> {department.jurisdiction}</p>
                        <p><strong>Jurisdiction verification:</strong> {department.jurisdictionVerified ? `Verified ${department.jurisdictionVerifiedAt ? new Date(department.jurisdictionVerifiedAt).toLocaleDateString() : ""}` : "Not verified"}</p>
                        <p><strong>Responsible complaint categories:</strong> {department.categories.join(", ")}</p>
                        <p><strong>Contact verification:</strong> {department.contactDetailsVerified ? `Verified ${department.contactVerifiedAt ? new Date(department.contactVerifiedAt).toLocaleDateString() : ""}` : "Not verified"}</p>
                        {department.officialWebsite && department.contactDetailsVerified && <p><strong>Verified official website:</strong> <a href={department.officialWebsite} target="_blank" rel="noreferrer">{department.officialWebsite}</a></p>}
                        {user?.role === "admin" && department.officialWebsite && !department.contactDetailsVerified && <p><strong>Unverified website (admin only):</strong> {department.officialWebsite}</p>}
                        {department.contactDetailsVerified && (department.contactPhone || department.contactEmail) && <p><strong>Verified contact:</strong> {[department.contactPhone, department.contactEmail].filter(Boolean).join(" · ")}</p>}
                        {user?.role === "admin" && department.contactVerificationEvidence && <p><strong>Verification evidence:</strong> {department.contactVerificationEvidence}</p>}
                        {user?.role === "admin" && department.jurisdictionVerificationEvidence && <p><strong>Jurisdiction evidence:</strong> {department.jurisdictionVerificationEvidence}</p>}
                        {user?.role === "admin" && <p><strong>Complaints:</strong> {internallyAssigned.length} internally assigned · {suggested.length} suggested</p>}
                        {user?.role === "admin" && [...internallyAssigned, ...suggested].length > 0 && (
                          <div className="rl-department-complaints">
                            {[...internallyAssigned, ...suggested].map((complaint) => (
                              <button key={complaint._id} type="button" onClick={() => {
                                setSelectedComplaintId(complaint._id);
                                setTab("details");
                              }}>
                                <strong>{complaint.title}</strong>
                                <small>{complaint.category} · {complaint.location} · {complaint.status}</small>
                              </button>
                            ))}
                          </div>
                        )}
                        {user?.role === "admin" && <div className="rl-form-actions">
                          <button type="button" className="rl-secondary" onClick={() => setEditingDepartment(department)}>Edit</button>
                          {!department.isDemonstration && !department.contactDetailsVerified && (department.officialWebsite || department.contactPhone || department.contactEmail) &&
                            <button type="button" className="rl-secondary" disabled={busy} onClick={() => void verifyDepartmentContact(department._id)}>Verify contact details</button>}
                          {!department.isDemonstration && department.active && !department.jurisdictionVerified &&
                            <button type="button" className="rl-secondary" disabled={busy} onClick={() => void verifyDepartmentJurisdiction(department._id)}>Verify jurisdiction</button>}
                        </div>}
                      </article>;
                    })}
                  </div>}
            </section>
            <p className="rl-routing-note">Directory entries are configurable records, not an external government integration. Contact details appear publicly only after an administrator records verification evidence. Department assignments remain internal to RepairLoop.</p>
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
              <label>Department<input name="dept" type="text" maxLength={50} defaultValue={user.dept} readOnly={user.role === "officer"} required />
                {user.role === "officer" && <small>Department and authorized jurisdiction are managed by an administrator.</small>}
              </label>
              <button className="rl-primary rl-full" type="submit" disabled={profileBusy}>{profileBusy ? "Saving…" : "Save profile"}</button>
            </form>
            <div className="rl-danger-zone"><div><strong>Delete account</strong><p>Permanently remove your account and its private records.</p></div><button type="button" className="rl-danger" onClick={() => void deleteAccount()}>Delete account</button></div>
          </section></div>
        )}

        {tab === "users" && user?.role === "admin" && (
          <div className="rl-page rl-users-page">
          <section className="rl-card rl-form-card">
            <div className="rl-card-heading"><div><span className="rl-eyebrow">AUTHORIZED PROVISIONING</span><h2>Create department officer</h2></div></div>
            <p>Officer accounts are created by an administrator only and require an active, verified department jurisdiction. Public signup cannot create officers.</p>
            <form className="rl-form" onSubmit={(event) => void createOfficer(event)}>
              <label>Full name<input name="name" maxLength={100} required /></label>
              <label>Officer email<input name="email" type="email" maxLength={254} required /></label>
              <label>Temporary password<input name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" required /><small>Use a unique password of at least 12 characters and share it securely.</small></label>
              <label>Verified department<select
                name="departmentId"
                required
                value={officerProvisionDepartmentId || selectedOfficerProvisionDepartment?._id || ""}
                onChange={(event) => {
                  const department = verifiedOfficerDepartments.find((item) => item._id === event.target.value);
                  setOfficerProvisionDepartmentId(event.target.value);
                  setOfficerProvisionJurisdiction(department?.cityTaluk ?? "");
                }}
              >
                <option value="">Select verified department</option>
                {verifiedOfficerDepartments.map((department) => <option key={department._id} value={department._id}>{department.name}</option>)}
              </select></label>
              <label>Authorized jurisdiction<select
                name="jurisdiction"
                required
                value={officerProvisionJurisdiction || selectedOfficerProvisionDepartment?.cityTaluk || ""}
                onChange={(event) => setOfficerProvisionJurisdiction(event.target.value)}
                disabled={!selectedOfficerProvisionDepartment}
              >
                {[...new Set([selectedOfficerProvisionDepartment?.cityTaluk, selectedOfficerProvisionDepartment?.district].filter(Boolean))].map((scope) => <option key={scope} value={scope}>{scope}</option>)}
              </select></label>
              <label className="rl-check"><input name="isDemoAccount" type="checkbox" /> Label as DEMO account (non-production only)</label>
              <div className="rl-form-actions rl-full">
                <button className="rl-primary" type="submit" disabled={busy || !verifiedOfficerDepartments.length}>Create officer account</button>
                {!verifiedOfficerDepartments.length && <small>Verify a real department jurisdiction before provisioning officers.</small>}
              </div>
            </form>
          </section>
          <section className="rl-card">
            <div className="rl-card-heading"><div><span className="rl-eyebrow">DEPARTMENT ACCESS</span><h2>Officer accounts</h2></div><span className="rl-result-count">{officers.length} accounts</span></div>
            {officers.length === 0
              ? <EmptyState title="No officer accounts" description="Create an officer account after verifying a department jurisdiction." />
              : <div className="rl-officer-account-list">{officers.map((officer) => (
                <article className="rl-officer-account" key={officer.id}>
                  <div className="rl-card-heading">
                    <div><h3>{officer.name} {officer.isDemoAccount && <span className="rl-demo-label">DEMO</span>}</h3><p>{officer.email}</p></div>
                    <span className={`rl-badge ${officer.active ? "status-verified" : ""}`}>{officer.active ? "Active" : "Inactive"}</span>
                  </div>
                  <form className="rl-form" onSubmit={(event) => void saveOfficerAssignment(event, officer.id)}>
                    <label>Department<select name="departmentId" defaultValue={officer.departmentId ?? ""} required>
                      <option value="">Select verified department</option>
                      {verifiedOfficerDepartments.map((department) => <option key={department._id} value={department._id}>{department.name}</option>)}
                    </select></label>
                    <label>Jurisdiction<input name="jurisdiction" defaultValue={officer.jurisdiction} maxLength={120} required /></label>
                    <div className="rl-form-actions rl-full">
                      <button className="rl-secondary" type="submit" disabled={busy}>Save department & jurisdiction</button>
                      <button className={officer.active ? "rl-danger" : "rl-primary"} type="button" disabled={busy} onClick={() => void setOfficerActive(officer)}>
                        {officer.active ? "Deactivate access" : "Activate account"}
                      </button>
                    </div>
                  </form>
                </article>
              ))}</div>}
          </section>
          <section className="rl-card"><div className="rl-card-heading"><div><span className="rl-eyebrow">CITIZEN & WORKER ACCOUNTS</span><h2>User and role management</h2></div></div>
            <div className="rl-table-wrap"><table className="rl-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead><tbody>
              {users.filter((account) => account.role !== "officer").map((account) => <tr key={account.id}><td>{account.name}</td><td>{account.email}</td><td><select value={account.role} disabled={busy} onChange={(event) => void changeRole(account.id, event.target.value as "citizen" | "worker" | "admin")}><option value="citizen">Citizen</option><option value="worker">Maintenance worker</option><option value="admin">Administrator</option></select></td></tr>)}
              {users.filter((account) => account.role !== "officer").length === 0 && <tr><td colSpan={3} className="rl-empty-cell">No citizen or maintenance worker accounts found.</td></tr>}
            </tbody></table></div>
          </section>
          </div>
        )}

        {tab === "analytics" && user?.role === "admin" && (
          <div className="rl-page rl-analytics-page"><section className="rl-stat-grid"><article><span>Total complaints</span><strong>{summary?.totalComplaints ?? 0}</strong></article><article><span>Registered users</span><strong>{users.length}</strong></article><article><span>Active assets</span><strong>{assets.filter((asset) => asset.active).length}</strong></article><article><span>Recurring asset records</span><strong>{recurring.length}</strong></article></section>
            <section className="rl-card"><div className="rl-card-heading"><div><span className="rl-eyebrow">DATABASE AGGREGATES</span><h2>Recurring infrastructure problems</h2></div></div>
              {recurring.length === 0 ? <p className="rl-empty">No recurring complaint history is recorded.</p> : <div className="rl-asset-grid">{recurring.map((item) => <article key={item.assetId}><span className="rl-eyebrow">{item.assetId}</span><h3>{item.complaintCount} complaints</h3><p>{item.reopenedCount} reopened · {item.failedVerifications} failed verifications</p><small>{item.categories.map((entry: any) => `${entry.category} (${entry.count})`).join(", ")}</small><p className="rl-recurring-reason"><strong>Why flagged:</strong> {item.reason}</p><p className="rl-recurring-reason"><strong>Suggested action:</strong> {item.recommendation}</p></article>)}</div>}
            </section>
          </div>
        )}

        <footer className="rl-footer"><span>RepairLoop · Report. Repair. Verify. Prevent.</span><button type="button" onClick={() => void logout()}>Log out</button></footer>
      </main>
    </div>
  );
}
