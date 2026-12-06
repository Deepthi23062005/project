import type { ReactNode } from "react";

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
