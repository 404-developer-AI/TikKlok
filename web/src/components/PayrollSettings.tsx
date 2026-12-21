import { defineMessages, type PayrollExportSettings } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useT } from "../i18n";
import { common } from "../i18n/common";
import { api, errorMessage } from "../lib/api";
import { Alert, Field } from "./ui";

const messages = defineMessages({
  en: {
    title: "Payroll export",
    text: "The numbers of your company at the social secretariat, used in every payroll XML. The internal number and contract number per person are under Employees → the employee → Administrative data.",
    officeCode: "Office code",
    functionalNumber: "Functional number",
    costCenterType: "Cost center type",
    costCenterHint: "Usually COSTCENTER.",
    saved: "Saved.",
  },
  nl: {
    title: "Loonexport",
    text: "De nummers van je bedrijf bij het sociaal secretariaat, gebruikt in elke loon-XML. Het interne nummer en contractnummer per persoon staan onder Werknemers → de werknemer → Administratieve gegevens.",
    officeCode: "Kantoorcode",
    functionalNumber: "Functioneel nummer",
    costCenterType: "Type kostenplaats",
    costCenterHint: "Meestal COSTCENTER.",
    saved: "Opgeslagen.",
  },
});

export function PayrollSettingsCard() {
  const t = useT(messages);
  const c = useT(common);
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["payroll-settings"], queryFn: () => api.get<PayrollExportSettings>("/api/payroll/settings") });
  const [form, setForm] = useState<PayrollExportSettings | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data) setForm(q.data);
  }, [q.data]);
  if (q.error) return <Alert kind="error">{errorMessage(q.error)}</Alert>;
  if (!form) return null;

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      await api.put("/api/payroll/settings", form);
      setMessage({ kind: "ok", text: t("saved") });
      await queryClient.invalidateQueries({ queryKey: ["payroll-settings"] });
      await queryClient.invalidateQueries({ queryKey: ["payroll"] });
    } catch (err) {
      setMessage({ kind: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h4>{t("title")}</h4>
      <p className="muted">{t("text")}</p>
      {message && <Alert kind={message.kind}>{message.text}</Alert>}
      <div className="grid-2">
        <Field label={t("officeCode")} htmlFor="pe-office">
          <input id="pe-office" className="input" inputMode="numeric" maxLength={10} value={form.officeCode} onChange={(e) => setForm({ ...form, officeCode: e.target.value })} />
        </Field>
        <Field label={t("functionalNumber")} htmlFor="pe-functional">
          <input
            id="pe-functional"
            className="input"
            inputMode="numeric"
            maxLength={10}
            value={form.functionalNumber}
            onChange={(e) => setForm({ ...form, functionalNumber: e.target.value })}
          />
        </Field>
        <Field label={t("costCenterType")} htmlFor="pe-cc" hint={t("costCenterHint")}>
          <input id="pe-cc" className="input" maxLength={40} value={form.costCenterType} onChange={(e) => setForm({ ...form, costCenterType: e.target.value })} />
        </Field>
      </div>
      <button className="btn btn-primary" onClick={save} disabled={busy}>
        {busy ? c("saving") : c("save")}
      </button>
    </div>
  );
}
