import type { MeResponse } from "@tikklok/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { api } from "../lib/api";
import { can } from "../lib/auth";
import { BrandMark, Icon, initials } from "./ui";

interface NavItem {
  to: string;
  label: string;
  icon: string;
  permission?: string;
  /** Shown in the phone's bottom bar. */
  bottom?: boolean;
}

/**
 * Employee functions (time clock, leave) are added here with `bottom: true`
 * so they are one tap away on a phone, for every role.
 */
const MAIN: NavItem[] = [
  { to: "/", label: "Home", icon: "home", bottom: true },
  { to: "/employees", label: "Employees", icon: "badge", permission: "employees.view" },
];

const ADMIN: NavItem[] = [
  { to: "/admin/users", label: "Users", icon: "group", permission: "users.view" },
  { to: "/admin/roles", label: "Roles", icon: "admin_panel_settings", permission: "roles.manage" },
  { to: "/admin/equipment-types", label: "Equipment types", icon: "devices", permission: "equipment.types" },
  { to: "/admin/audit", label: "Audit log", icon: "history", permission: "audit.view" },
  { to: "/admin/settings", label: "Settings", icon: "settings", permission: "settings.manage" },
];

export function Layout({ me }: { me: MeResponse }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => setDrawerOpen(false), [location.pathname]);

  const allowed = (i: NavItem) => !i.permission || can(me, i.permission);
  const main = MAIN.filter(allowed);
  const admin = ADMIN.filter(allowed);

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
        <nav className="nav" aria-label="Main">
          {main.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === "/"}>
              <Icon name={i.icon} />
              {i.label}
            </NavLink>
          ))}
          {admin.length > 0 && (
            <>
              <div className="nav-section overline">Administration</div>
              {admin.map((i) => (
                <NavLink key={i.to} to={i.to}>
                  <Icon name={i.icon} />
                  {i.label}
                </NavLink>
              ))}
            </>
          )}
        </nav>
        <div className="sidebar-footer">
          <span className="avatar">{initials(me.user.displayName)}</span>
          <div className="user-meta">
            <div>{me.user.displayName}</div>
            <div className="caption">{me.user.email}</div>
          </div>
          <button className="btn btn-ghost" onClick={signOut} title="Sign out" aria-label="Sign out">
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

      <nav className="bottom-nav" aria-label="Quick">
        {main.filter((i) => i.bottom).map((i) => (
          <NavLink key={i.to} to={i.to} end>
            <Icon name={i.icon} />
            {i.label}
          </NavLink>
        ))}
        <button onClick={() => setDrawerOpen(true)}>
          <Icon name="menu" />
          Menu
        </button>
      </nav>
    </div>
  );
}
