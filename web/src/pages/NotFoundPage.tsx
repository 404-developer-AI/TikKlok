import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <div className="center-screen">
      <div style={{ textAlign: "center" }}>
        <h4>Page not found</h4>
        <p className="muted">This page does not exist, or you do not have access to it.</p>
        <Link to="/">Go to Home</Link>
      </div>
    </div>
  );
}
