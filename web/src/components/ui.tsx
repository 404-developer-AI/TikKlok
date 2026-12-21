import type { ReactNode } from "react";
import { useT } from "../i18n";
import { common } from "../i18n/common";

export function Icon({ name, className }: { name: string; className?: string }) {
  return (
    <span className={`icon ${className ?? ""}`} aria-hidden="true">
      {name}
    </span>
  );
}

export function BrandMark() {
  return (
    <span className="brand-mark">
      <Icon name="schedule" />
    </span>
  );
}

export function Alert({ kind, children }: { kind: "error" | "info" | "warning" | "ok"; children: ReactNode }) {
  const icon = { error: "error_outline", info: "info", warning: "warning_amber", ok: "check_circle" }[kind];
  return (
    <div className={`alert alert-${kind}`} role={kind === "error" ? "alert" : "status"}>
      <Icon name={icon} />
      <div>{children}</div>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="page-header">
      <div>
        <h3>{title}</h3>
        {subtitle && <div className="muted">{subtitle}</div>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function Loading() {
  const t = useT(common);
  return <div className="center-screen">{t("loading")}</div>;
}

export function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function Dialog({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="dialog-head">
          <h4>{title}</h4>
        </div>
        <div className="dialog-body">{children}</div>
        <div className="dialog-foot">{footer}</div>
      </div>
    </div>
  );
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}
