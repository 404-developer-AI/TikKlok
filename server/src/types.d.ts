import type { SessionUser } from "./auth/session.js";

declare module "fastify" {
  interface FastifyRequest {
    /** Signed-in user for /api requests, or null. Set in the onRequest hook in app.ts. */
    user: SessionUser | null;
  }
}
