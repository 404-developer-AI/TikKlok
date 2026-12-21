import type { MeResponse } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { api } from "../lib/api";
import { can } from "../lib/auth";
import { useT } from "../i18n";
import { layoutMessages } from "../i18n/layout";
import { TimeClock } from "./TimeClock";
import { BrandMark, Icon, initials } from "./ui";

type NavLabel = keyof (typeof layoutMessages)["en"];

interface NavItem {
  to: string;
  label: NavLabel;
  icon: string;
  /** Shown when the user has any of these permissions. */
  permission?: string | string[];
  /** Shown in the phone's bottom bar. */
  bottom?: boolean;
}

/**
 * Employee functions (time clock, leave) are added here with `bottom: true`
 * so they are one tap away on a phone, for every role.
 */
const MAIN: NavItem[] = [
  { to: "/", label: "home", icon: "home", bottom: true },
  { to: "/time", label: "time", icon: "schedule", permission: ["time.clock", "time.view"], bottom: true },
  { to: "/leave", label: "leave", icon: "beach_access", permission: ["leave.request", "leave.view"], bottom: true },
  { to: "/employees", label: "employees", icon: "badge", permission: "employees.view" },
  { to: "/planning", label: "planning", icon: "calendar_month", permission: "planning.view" },
  { to: "/payroll", label: "payroll", icon: "download", permission: "payroll.export" },
];

const ADMIN: NavItem[] = [
  { to: "/admin/users", label: "users", icon: "group", permission: "users.view" },
  { to: "/admin/roles", label: "roles", icon: "admin_panel_settings", permission: "roles.manage" },
  { to: "/admin/equipment-types", label: "equipmentTypes", icon: "devices", permission: "equipment.types" },
  { to: "/admin/audit", label: "audit", icon: "history", permission: "audit.view" },
  { to: "/admin/security", label: "security", icon: "shield", permission: "security.view" },
  { to: "/admin/settings", label: "settings", icon: "settings", permission: "settings.manage" },
];

export function Layout({ me }: { me: MeResponse }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const t = useT(layoutMessages);

  useEffect(() => setDrawerOpen(false), [location.pathname]);

  const allowed = (i: NavItem) => !i.permission || [i.permission].flat().some((p) => can(me, p));
  const main = MAIN.filter(allowed);
  const admin = ADMIN.filter(allowed);
  // Open IP-blocking proposals, shown as a count next to the menu item.
  const openCount = useQuery({
    queryKey: ["security-open-count"],
    queryFn: () => api.get<{ count: number }>("/api/security/open-count"),
    enabled: can(me, "security.view"),
    refetchInterval: 60_000,
  }).data?.count ?? 0;
  // Leave requests of others waiting for a decision.
  const leaveCount = useQuery({
    queryKey: ["leave", "pending-count"],
    queryFn: () => api.get<{ count: number }>("/api/leave/pending-count"),
    enabled: can(me, "leave.approve"),
    refetchInterval: 60_000,
  }).data?.count ?? 0;

  async function signOut() {
    try {
      await api.post("/api/auth/logout");
    } finally {
      // Drop every cached query except "me", then mark the user as signed out.
      // Clearing alone leaves the mounted "me" observer with the old user, so
      // /login would redirect straight back to the app.
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
      queryClient.setQueryData(["me"], null);
      navigate("/login", { replace: true });
    }
  }

  return (
    <div className={`app ${drawerOpen ? "drawer-open" : ""}`}>
      <aside className="sidebar">
        <div className="brand">
          <BrandMark />
          <span className="brand-name">{me.organizationName || "TikKlok"}</span>
        </div>
        <div className="sidebar-clock">
          <TimeClock />
        </div>
        <nav className="nav" aria-label={t("navMain")}>
          {main.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === "/"}>
              <Icon name={i.icon} />
              {t(i.label)}
              {i.label === "leave" && leaveCount > 0 && (
                <span className="nav-count" title={t("leaveOpen", { n: leaveCount })} aria-label={t("leaveOpen", { n: leaveCount })}>
                  {leaveCount}
                </span>
              )}
            </NavLink>
          ))}
          {admin.length > 0 && (
            <>
              <div className="nav-section overline">{t("administration")}</div>
              {admin.map((i) => (
                <NavLink key={i.to} to={i.to}>
                  <Icon name={i.icon} />
                  {t(i.label)}
                  {i.label === "security" && openCount > 0 && (
                    <span className="nav-count" title={t("securityOpen", { n: openCount })} aria-label={t("securityOpen", { n: openCount })}>
                      {openCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </>
          )}
        </nav>
        <div className="sidebar-footer">
          <Link to="/profile" className="profile-link" title={t("profile")}>
            <span className="avatar">{initials(me.user.displayName)}</span>
            <div className="user-meta">
              <div>{me.user.displayName}</div>
              <div className="caption">{me.user.email}</div>
            </div>
          </Link>
          <button className="btn btn-ghost" onClick={signOut} title={t("signOut")} aria-label={t("signOut")}>
            <Icon name="logout" />
          </button>
        </div>
      </aside>
      <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} />

      <main className="content">
        <div className="content-inner">
          <Outlet />
        </div>
      </main>

      <nav className="bottom-nav" aria-label={t("navQuick")}>
        {main.filter((i) => i.bottom).map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === "/"}>
            <Icon name={i.icon} />
            {t(i.label)}
          </NavLink>
        ))}
        <TimeClock compact />
        <button onClick={() => setDrawerOpen(true)}>
          <Icon name="menu" />
          {t("menu")}
        </button>
      </nav>
    </div>
  );
}
