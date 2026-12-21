import { defineMessages, type AuditEntryDto } from "@tikklok/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Alert, Loading, PageHeader } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { useT } from "../i18n";
import { common } from "../i18n/common";
import { useFormat } from "../lib/format";

const messages = defineMessages({
  en: {
    title: "Audit log",
    subtitle: "Who did what and when. Entries cannot be changed or deleted in the app.",
    when: "When",
    who: "Who",
    action: "Action",
    target: "Target",
    ip: "IP",
    empty: "No entries yet.",
    older: "Load older entries",
  },
  nl: {
    title: "Auditlog",
    subtitle: "Wie wat deed en wanneer. Regels kunnen in de app niet gewijzigd of verwijderd worden.",
    when: "Wanneer",
    who: "Wie",
    action: "Actie",
    target: "Doel",
    ip: "IP",
    empty: "Nog geen regels.",
    older: "Oudere regels laden",
  },
});

const PAGE = 50;

export function AuditPage() {
  const t = useT(messages);
  const c = useT(common);
  const f = useFormat();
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
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      {q.error && <Alert kind="error">{errorMessage(q.error)}</Alert>}
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("when")}</th>
                <th>{t("who")}</th>
                <th>{t("action")}</th>
                <th className="hide-mobile">{t("target")}</th>
                <th className="hide-mobile">{t("ip")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} title={r.details ? JSON.stringify(r.details, null, 2) : undefined}>
                  <td style={{ whiteSpace: "nowrap" }}>{f.when(r.at)}</td>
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
                    {t("empty")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {q.hasNextPage && (
        <button className="btn btn-secondary" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          {q.isFetchingNextPage ? c("loading") : t("older")}
        </button>
      )}
    </>
  );
}
