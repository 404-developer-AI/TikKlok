import type { AuditEntryDto } from "@tikklok/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Alert, Loading, PageHeader } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { formatWhen } from "../lib/format";

const PAGE = 50;

export function AuditPage() {
  const q = useInfiniteQuery({
    queryKey: ["audit"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api.get<AuditEntryDto[]>(`/api/admin/audit?limit=${PAGE}${pageParam ? `&before=${pageParam}` : ""}`),
    getNextPageParam: (last) => (last.length === PAGE ? last[last.length - 1]!.id : undefined),
  });

  if (q.isLoading) return <Loading />;
  const rows = q.data?.pages.flat() ?? [];

  return (
    <>
      <PageHeader title="Audit log" subtitle="Who did what and when. Entries cannot be changed or deleted in the app." />
      {q.error && <Alert kind="error">{errorMessage(q.error)}</Alert>}
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>Action</th>
                <th className="hide-mobile">Target</th>
                <th className="hide-mobile">IP</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} title={r.details ? JSON.stringify(r.details, null, 2) : undefined}>
                  <td style={{ whiteSpace: "nowrap" }}>{formatWhen(r.at)}</td>
                  <td>{r.actor ?? <span className="empty">—</span>}</td>
                  <td>
                    <code>{r.action}</code>
                  </td>
                  <td className="hide-mobile">{r.targetType ? `${r.targetType}` : <span className="empty">—</span>}</td>
                  <td className="hide-mobile">{r.ip ?? <span className="empty">—</span>}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty">
                    No entries yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {q.hasNextPage && (
        <button className="btn btn-secondary" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          {q.isFetchingNextPage ? "Loading…" : "Load older entries"}
        </button>
      )}
    </>
  );
}
