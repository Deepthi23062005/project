import React from "react";
import { createRoot } from "react-dom/client";
import Auth from "./Auth";
import Dashboard from "./Dashboard";
import "leaflet/dist/leaflet.css";
import "./style.css";

const savedTheme = localStorage.getItem("repairloop-theme");
document.documentElement.dataset.theme =
  savedTheme === "light" || savedTheme === "dark"
    ? savedTheme
    : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

const isDashboard = /^\/dashboard\/?$/.test(window.location.pathname);
document.body.classList.toggle("dashboard-page", isDashboard);
document.title = isDashboard ? "RepairLoop - Dashboard" : "RepairLoop";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>{isDashboard ? <Dashboard /> : <Auth />}</React.StrictMode>
);
