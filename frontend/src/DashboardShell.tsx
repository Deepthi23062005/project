import { useEffect, useRef, type ReactNode } from "react";
import L from "leaflet";

export type Theme = "dark" | "light";

export function Icon({
  name,
  size = 18,
}: {
  name: "grid" | "search" | "bell" | "sun" | "moon" | "menu" | "profile" | "logout" | "chevron" | "report" | "scan" | "asset" | "impact" | "map" | "complaint" | "building";
  size?: number;
}) {
  const paths: Record<typeof name, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
    search: <><circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42" /></>,
    moon: <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z" />,
    menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
    profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.2-6 8-6s6.5 2 8 6" /></>,
    logout: <><path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M14 8l4 4-4 4M18 12H8" /></>,
    chevron: <path d="m9 18 6-6-6-6" />,
    report: <><path d="M12 3v18M3 12h18" /><circle cx="12" cy="12" r="9" /></>,
    scan: <><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" /><path d="M7 12h10" /></>,
    asset: <><path d="M3 21h18M5 21V8l7-5 7 5v13M9 12h6M9 16h6" /></>,
    impact: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
    map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z" /><path d="M9 3v15M15 6v15" /></>,
    complaint: <><path d="M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-5 3V5a2 2 0 0 1 1-2Z" /><path d="M8 8h8M8 12h5" /></>,
    building: <><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5M9 9h.01M15 9h.01M9 12h.01M15 12h.01" /></>,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <article className={`rl-card ${className}`}>{children}</article>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className = "",
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rl-page-header ${className}`}>
      <div>
        <span className="rl-eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="rl-page-header-actions">{actions}</div>}
    </section>
  );
}

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="rl-loading" role="status" aria-label={label}>
      <span />
      <span />
      <span />
    </div>
  );
}

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rl-empty-state">
      <span className="rl-empty-state-mark" aria-hidden="true">RL</span>
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  );
}

export function Toast({
  message,
  success,
}: {
  message: string;
  success: boolean;
}) {
  if (!message) return null;
  return (
    <div className={`rl-toast ${success ? "success" : "error"}`} role="status" aria-live="polite">
      {message}
    </div>
  );
}

export function CivicHeatmap({
  zones,
  onIssue,
}: {
  zones: Array<{
    key: string;
    latitude: number;
    longitude: number;
    count: number;
    highPriorityCount: number;
    unresolvedCount: number;
    repeated: boolean;
    complaints: Array<{
      id: string;
      title: string;
      category: string;
      location: string;
      status: string;
      priority: string;
      createdAt: string;
    }>;
  }>;
  onIssue: (complaintId: string) => void;
}) {
  const mapElement = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mapElement.current) return;

    const map = L.map(mapElement.current, {
      scrollWheelZoom: true,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const bounds: L.LatLngExpression[] = [];
    const palette = getComputedStyle(document.documentElement);
    const danger = palette.getPropertyValue("--aura-danger").trim();
    const warning = palette.getPropertyValue("--aura-warning").trim();
    const accent = palette.getPropertyValue("--aura-accent").trim();
    const text = palette.getPropertyValue("--aura-mist").trim();
    zones.forEach((zone) => {
      const position: L.LatLngExpression = [zone.latitude, zone.longitude];
      bounds.push(position);
      const radius = Math.min(1200, 300 + zone.count * 125);
      const color = zone.highPriorityCount > 0
        ? danger
        : zone.repeated
          ? warning
          : accent;
      L.circle(position, {
        radius,
        color,
        weight: 2,
        fillColor: color,
        fillOpacity: zone.repeated ? 0.38 : 0.28,
      }).addTo(map);

      const marker = L.circleMarker(position, {
        radius: Math.min(18, 8 + zone.count * 2),
        color: text,
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      }).addTo(map);

      const popup = document.createElement("div");
      popup.className = "rl-map-popup";
      const heading = document.createElement("strong");
      heading.textContent = `${zone.count} report${zone.count === 1 ? "" : "s"} in this zone`;
      popup.appendChild(heading);

      const summary = document.createElement("p");
      summary.textContent = `${zone.unresolvedCount} unresolved · ${zone.highPriorityCount} high or critical · ${zone.repeated ? "Repeated problem zone" : "Recorded problem zone"}`;
      popup.appendChild(summary);

      zone.complaints.slice(0, 5).forEach((complaint) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = `${complaint.title} — ${complaint.status}`;
        button.addEventListener("click", () => onIssue(complaint.id));
        popup.appendChild(button);
      });
      marker.bindPopup(popup);
    });

    if (bounds.length > 0) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [28, 28], maxZoom: 15 });
    } else {
      map.setView([20.5937, 78.9629], 5);
    }

    return () => {
      map.remove();
    };
  }, [zones, onIssue]);

  return <div ref={mapElement} className="rl-civic-map" aria-label="Civic problem heatmap" />;
}
