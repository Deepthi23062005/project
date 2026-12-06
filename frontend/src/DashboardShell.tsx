import { useEffect, useRef, type ReactNode } from "react";
import L from "leaflet";

export type Theme = "dark" | "light";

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
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <section className="rl-page-header">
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
    zones.forEach((zone) => {
      const position: L.LatLngExpression = [zone.latitude, zone.longitude];
      bounds.push(position);
      const radius = Math.min(1200, 300 + zone.count * 125);
      const color = zone.highPriorityCount > 0
        ? "#ef6a5b"
        : zone.repeated
          ? "#f2c14e"
          : "#1db954";
      L.circle(position, {
        radius,
        color,
        weight: 2,
        fillColor: color,
        fillOpacity: zone.repeated ? 0.38 : 0.28,
      }).addTo(map);

      const marker = L.circleMarker(position, {
        radius: Math.min(18, 8 + zone.count * 2),
        color: "#ffffff",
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
