import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import { sql } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ZodError } from "zod";
import pkg from "../../package.json" with { type: "json" };
import { loadSessionUser } from "./auth/session.js";
import { config } from "./config.js";
import { db } from "./db/index.js";
import { HttpError } from "./lib/errors.js";
import { isMessageKey, languageOf, tr, translate } from "./lib/messages.js";
import { adminRoutes } from "./routes/admin.js";
import { authRoutes } from "./routes/auth.js";
import { employeeRoutes } from "./routes/employees.js";
import { equipmentRoutes } from "./routes/equipment.js";
import { setupRoutes } from "./routes/setup.js";

export const VERSION: string = pkg.version;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: config.logLevel },
    // Only the Sophos XGS may set X-Forwarded-For / -Proto. See docs/DEPLOYMENT.md.
    trustProxy: config.trustProxy,
    bodyLimit: 1024 * 1024,
  });

  app.decorateRequest("user", null);

  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        fontSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  });
  await app.register(rateLimit, { global: false });
  await app.register(multipart, { limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 5 } });

  app.addHook("onRequest", async (req) => {
    if (!req.url.startsWith("/api/")) return;
    // CSRF: state-changing API calls must carry a custom header, which a
    // cross-site form or link cannot send (no CORS is enabled).
    if (!SAFE_METHODS.has(req.method) && req.headers["x-requested-with"] !== "tikklok") {
      throw new HttpError(403, "csrf", "csrf");
    }
    req.user = await loadSessionUser(req);
  });

  app.setErrorHandler((err, req, reply) => {
    const lang = languageOf(req);
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({ error: err.code, message: translate(lang, err.key, err.vars) });
    }
    if (err instanceof ZodError) {
      const issue = err.issues[0];
      const field = issue?.path.join(".") ?? "";
      let message: string;
      if (issue && isMessageKey(issue.message)) {
        // A custom message from our schemas: a key in lib/messages.ts.
        const min = (issue as { minimum?: number | bigint }).minimum;
        message = translate(lang, issue.message, min !== undefined ? { min: Number(min) } : undefined);
      } else if (lang === "en") {
        message = field ? `${field}: ${issue?.message}` : (issue?.message ?? translate(lang, "invalidInput"));
      } else {
        message = field ? translate(lang, "invalidValue", { field }) : translate(lang, "invalidInput");
      }
      return reply.status(400).send({ error: "validation", message });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) {
      return reply.status(status).send({ error: "request", message: (err as Error).message });
    }
    req.log.error({ err }, "Unhandled error");
    return reply.status(500).send({ error: "internal", message: translate(lang, "internal") });
  });

  app.get("/api/health", async (_req, reply) => {
    try {
      await db.execute(sql`SELECT 1`);
      return { status: "ok", version: VERSION };
    } catch {
      return reply.status(503).send({ status: "db_unavailable", version: VERSION });
    }
  });

  await app.register(setupRoutes);
  await app.register(authRoutes);
  await app.register(adminRoutes);
  await app.register(employeeRoutes);
  await app.register(equipmentRoutes);

  // The built web app (web/dist). Unknown non-API GET routes fall back to
  // index.html so the client-side router can handle them.
  const hasWeb = existsSync(join(config.webDist, "index.html"));
  if (hasWeb) {
    await app.register(fastifyStatic, {
      root: config.webDist,
      setHeaders(res, filePath) {
        const hashed = /[\\/]assets[\\/]/.test(filePath);
        res.header("Cache-Control", hashed ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
  } else {
    app.log.warn(`No web build found at ${config.webDist}; only the API is served.`);
  }

  app.setNotFoundHandler((req, reply) => {
    if (hasWeb && req.method === "GET" && !req.url.startsWith("/api/")) {
      reply.header("Cache-Control", "no-cache");
      return reply.sendFile("index.html");
    }
    return reply.status(404).send({ error: "not_found", message: tr(req, "notFound") });
  });

  return app;
}
