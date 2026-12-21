import { VERSION, buildApp } from "./app.js";
import { syncBuiltInRoles } from "./auth/rbac.js";
import { purgeExpiredSessions } from "./auth/session.js";
import { config } from "./config.js";
import { pool, runMigrations } from "./db/index.js";
import { startIpBlocking } from "./security/service.js";
import { startCalendarSync } from "./calendar/sync.js";
import { startAccruals } from "./leave/accruals.js";
import { startAutoClockOut } from "./time/autoClockOut.js";

const app = await buildApp();

await runMigrations();
await syncBuiltInRoles();
await purgeExpiredSessions();
await startIpBlocking(app.log);
startAutoClockOut(app.log);
startAccruals(app.log);
startCalendarSync(app.log);
setInterval(() => void purgeExpiredSessions().catch((err) => app.log.error({ err }, "Session purge failed")), 3600_000).unref();

await app.listen({ port: config.port, host: config.host });
app.log.info(`TikKlok ${VERSION} listening on ${config.host}:${config.port}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    app.log.info(`${signal} received, shutting down`);
    await app.close();
    await pool.end();
    process.exit(0);
  });
}
