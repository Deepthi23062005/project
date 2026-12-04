import React from "react";
import { createRoot } from "react-dom/client";
import Auth from "./Auth";
import Dashboard from "./Dashboard";
import "./style.css";

const isDashboard = /^\/dashboard\/?$/.test(window.location.pathname);
document.body.classList.toggle("dashboard-page", isDashboard);
document.title = isDashboard ? "VV Login - Dashboard" : "VV Login";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>{isDashboard ? <Dashboard /> : <Auth />}</React.StrictMode>
);
