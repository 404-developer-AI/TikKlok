import type { ProvidersResponse } from "@tikklok/shared";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { Alert, Loading } from "./components/ui";
import { api, errorMessage } from "./lib/api";
import { LanguageProvider, useT } from "./i18n";
import { common } from "./i18n/common";
import { can, useMe } from "./lib/auth";
import { AuditPage } from "./pages/AuditPage";
import { EmployeeDetailPage } from "./pages/EmployeeDetailPage";
import { EmployeesPage } from "./pages/EmployeesPage";
import { EquipmentTypesPage } from "./pages/EquipmentTypesPage";
import { HomePage } from "./pages/HomePage";
import { LeavePage } from "./pages/LeavePage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { PayrollPage } from "./pages/PayrollPage";
import { PlanningPage } from "./pages/PlanningPage";
import { ProfilePage } from "./pages/ProfilePage";
import { RolesPage } from "./pages/RolesPage";
import { SecurityPage } from "./pages/SecurityPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SetupPage } from "./pages/SetupPage";
import { TimePage, TimesheetPage } from "./pages/TimePage";
import { UsersPage } from "./pages/UsersPage";

export function App() {
  const me = useMe();
  return (
    <LanguageProvider language={me.data?.user.language}>
      <AppRoutes />
    </LanguageProvider>
  );
}

function AppRoutes() {
  const t = useT(common);
  const providers = useQuery({
    queryKey: ["providers"],
    queryFn: () => api.get<ProvidersResponse>("/api/auth/providers"),
  });
  const me = useMe();

  if (providers.isLoading || me.isLoading) return <Loading />;
  if (providers.error || me.error) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <Alert kind="error">{t("serverUnreachable", { error: errorMessage(providers.error ?? me.error) })}</Alert>
        </div>
      </div>
    );
  }

  const user = me.data;
  if (providers.data?.needsSetup) {
    return (
      <Routes>
        <Route path="*" element={<SetupPage />} />
      </Routes>
    );
  }

  const guard = (permission: string, element: ReactNode) => (can(user, permission) ? element : <NotFoundPage />);

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage providers={providers.data!} />} />
      <Route path="/setup" element={<Navigate to="/" replace />} />
      {user ? (
        <Route element={<Layout me={user} />}>
          <Route index element={<HomePage me={user} />} />
          <Route path="profile" element={<ProfilePage me={user} />} />
          <Route path="employees" element={guard("employees.view", <EmployeesPage me={user} />)} />
          <Route path="employees/:id/*" element={guard("employees.view", <EmployeeDetailPage me={user} />)} />
          <Route path="time" element={can(user, "time.view") || can(user, "time.clock") ? <TimePage me={user} /> : <NotFoundPage />} />
          <Route path="time/:employeeId" element={<TimesheetPage me={user} />} />
          <Route path="leave" element={can(user, "leave.request") || can(user, "leave.view") ? <LeavePage me={user} /> : <NotFoundPage />} />
          <Route path="planning" element={guard("planning.view", <PlanningPage me={user} />)} />
          <Route path="payroll" element={guard("payroll.export", <PayrollPage />)} />
          <Route path="admin/users" element={guard("users.view", <UsersPage me={user} />)} />
          <Route path="admin/roles" element={guard("roles.manage", <RolesPage />)} />
          <Route path="admin/equipment-types" element={guard("equipment.types", <EquipmentTypesPage />)} />
          <Route path="admin/audit" element={guard("audit.view", <AuditPage />)} />
          <Route path="admin/security" element={guard("security.view", <SecurityPage me={user} />)} />
          <Route path="admin/settings" element={guard("settings.manage", <SettingsPage />)} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      ) : (
        <Route path="*" element={<Navigate to="/login" replace />} />
      )}
    </Routes>
  );
}
