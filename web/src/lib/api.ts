import { currentLanguage } from "../i18n";

/**
 * Thin fetch wrapper. Every call sends the CSRF header the server requires and
 * the UI language, so messages from the server come in that language.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    /** The whole error body, for errors that carry extra fields. */
    public readonly data?: Record<string, unknown>,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: {
      "X-Requested-With": "tikklok",
      "X-Tikklok-Language": currentLanguage(),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) {
    const err = (data ?? {}) as { error?: string; message?: string };
    throw new ApiError(
      res.status,
      err.error ?? "error",
      err.message ?? `${currentLanguage() === "nl" ? "Aanvraag mislukt" : "Request failed"} (${res.status}).`,
      err as Record<string, unknown>,
    );
  }
  return data as T;
}

async function upload<T>(url: string, form: FormData): Promise<T> {
  const res = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "X-Requested-With": "tikklok", "X-Tikklok-Language": currentLanguage() }, body: form });
  const data = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? "error", data?.message ?? `${currentLanguage() === "nl" ? "Upload mislukt" : "Upload failed"} (${res.status}).`);
  return data as T;
}

/** POST that returns a file; saves it in the browser. Errors carry the JSON body like other calls. */
async function download(url: string, body: unknown): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "X-Requested-With": "tikklok", "X-Tikklok-Language": currentLanguage(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = ((await res.json().catch(() => null)) ?? {}) as { error?: string; message?: string };
    throw new ApiError(res.status, err.error ?? "error", err.message ?? `${currentLanguage() === "nl" ? "Aanvraag mislukt" : "Request failed"} (${res.status}).`, err as Record<string, unknown>);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "export";
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return name;
}

export const api = {
  upload,
  download,
  get: <T>(url: string) => request<T>("GET", url),
  post: <T>(url: string, body?: unknown) => request<T>("POST", url, body ?? {}),
  put: <T>(url: string, body: unknown) => request<T>("PUT", url, body),
  patch: <T>(url: string, body: unknown) => request<T>("PATCH", url, body),
  del: <T>(url: string) => request<T>("DELETE", url),
};

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : currentLanguage() === "nl" ? "Er ging iets mis." : "Something went wrong.";
}
