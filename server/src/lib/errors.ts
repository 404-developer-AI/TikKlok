import { translate, type MessageKey, type MessageVars } from "./messages.js";

/**
 * An error with an HTTP status and a message that is safe to show to the user.
 * The message is a key in lib/messages.ts; the error handler sends it in the
 * language of the request. `message` holds the English text for logs.
 */
export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    public readonly key: MessageKey,
    public readonly vars?: MessageVars,
    /** Extra fields for the client, sent next to `error` and `message`. */
    public readonly extra?: Record<string, unknown>,
  ) {
    super(translate("en", key, vars));
  }
}

export const badRequest = (key: MessageKey, vars?: MessageVars, code = "bad_request") => new HttpError(400, code, key, vars);
export const unauthorized = (key: MessageKey = "unauthorized") => new HttpError(401, "unauthorized", key);
export const forbidden = (key: MessageKey = "forbidden") => new HttpError(403, "forbidden", key);
export const notFound = (key: MessageKey = "notFound") => new HttpError(404, "not_found", key);
export const conflict = (key: MessageKey, code = "conflict", vars?: MessageVars) => new HttpError(409, code, key, vars);
