import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import path from "node:path";
import fs from "node:fs";
import router from "./routes";
import { logger } from "./lib/logger";
import { requireApiAuth, isPublicApiPath } from "./middlewares/auth";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
const corsOrigins = (process.env.CORS_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
app.use(
  corsOrigins.length > 0
    ? cors({ origin: corsOrigins, credentials: true })
    : cors(),
);
// Wide JSON limit ONLY for the KB import route (full dev-KB JSON dumps).
// Mount before the global parser so this takes precedence for that one path.
app.use("/api/knowledge/import", express.json({ limit: "25mb" }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", (req, res, next) => {
  if (isPublicApiPath(req.path)) return next();
  return requireApiAuth(req, res, next);
});
app.use("/api", router);

// Serve the built frontend (artifacts/shubham-motors) as static files and
// fall back to its index.html for client-side routing, so this single
// service can host both the API and the website (e.g. on Render).
// Resolves to artifacts/shubham-motors/dist/public whether running from
// src (tsx, dev) or the bundled dist (esbuild, prod) — both are one
// directory below artifacts/api-server.
const frontendDist = path.resolve(
  import.meta.dirname,
  "../../shubham-motors/dist/public",
);

if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));

  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(frontendDist, "index.html"));
  });
} else {
  logger.warn(
    { frontendDist },
    "Frontend build not found — serving API only. Build @workspace/shubham-motors to enable serving the website from this server.",
  );
}

export default app;
