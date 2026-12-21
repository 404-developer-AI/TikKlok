import type { MeResponse } from "@tikklok/shared";
import { Link } from "react-router";
import { Alert, PageHeader } from "../components/ui";
import { can } from "../lib/auth";

export function HomePage({ me }: { me: MeResponse }) {
  const firstName = me.user.displayName.split(" ")[0];
  return (
    <>
      <PageHeader title={`Welcome, ${firstName}`} subtitle={me.organizationName} />
      <div className="card">
        <h4>Time clock and leave</h4>
        <p className="muted">
          Clocking in and out and requesting leave arrive in a later version. This page will show your status for today and
          your open requests.
        </p>
      </div>
      {me.isAdmin && me.user.authMethod === "local" && (
        <Alert kind="info">
          You are signed in with the local administrator account. Connect Microsoft Entra ID in{" "}
          <Link to="/admin/settings">Settings</Link> so everyone signs in with their work account.
        </Alert>
      )}
      {can(me, "users.view") && (
        <div className="card">
          <h4>Administration</h4>
          <p className="muted">Manage who has access and what they may do.</p>
          <Link className="btn btn-secondary" to="/admin/users">
            Open users
          </Link>
        </div>
      )}
    </>
  );
}
