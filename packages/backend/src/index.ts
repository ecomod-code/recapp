import "reflect-metadata";

import { DistributedActorSystem } from "ts-actors";
import { WebsocketDistributor } from "ts-actors/lib/src/WebsocketDistributor";
import { SessionStore } from "./actors/SessionStore";
import { Container } from "typedi";
import { UserStore } from "./actors/UserStore";
import { bearerValid, systemName } from "./utils";

import koaRouter from "@koa/router";
import koa from "koa"; // koa@2
import cors from "@koa/cors";
import session from "koa-session";
import koaBody from "koa-bodyparser";
import multer from "@koa/multer";
import type { File } from "@koa/multer";
import type { IncomingMessage } from "http";
import koaLogger from "koa-logger-winston";
import {
  authLogin,
  authLogout,
  authProviderCallback,
  authRefresh,
  authTempAccount,
} from "./middlewares/authRoutes";
import { errorHandler } from "./middlewares/errorHandler";
import { logger } from "./logger";
import { authenticationMiddleware } from "./middlewares/authMiddleware";
import { QuizActor } from "./actors/QuizActor";
import { ErrorActor } from "./actors/ErrorActor";
import { createReadStream, existsSync } from "fs";
import * as path from "path";
import { FingerprintStore } from "./actors/FingerprintStore";
import { isExportFileName } from "./downloadNames";

const config = {
  port: parseInt(process.env.SERVER_PORT ?? "3123"),
  host: process.env.SERVER_HOST ?? "127.0.0.1",
  frontend: process.env.FRONTEND_URI
    ? process.env.FRONTEND_URI + "/Dashboard"
    : "http://localhost:5173/Dashboard",
};

if (!process.env.API_KEYS) {
  throw new Error("API_KEYS environment variable is required but not set");
}
Container.set<string[]>("api-keys", process.env.API_KEYS.split(","));
Container.set("config", config);

// Upload and download carry quiz data; require a live session (Authorization: Bearer <token>)
const requireSession = async (ctx: koa.Context, next: koa.Next) => {
  try {
    await bearerValid(ctx.get("authorization").replace(/^Bearer\s+/i, ""));
  } catch {
    ctx.throw(401, "Authorization required");
  }
  await next();
};

const router = new koaRouter();
const app = new koa();

const upload = multer({
  dest: "./downloads",
  fileFilter: (
    _req: IncomingMessage,
    file: File,
    callback: (error: Error | null, acceptFile: boolean) => void
  ) => {
    if (
      ![".json"].includes(path.extname(file.originalname).toLocaleLowerCase())
    ) {
      logger.warn(
        `File ${file.originalname} cannot be uploaded. Wrong file format`
      );
      callback(
        new Error(
          `File ${file.originalname} cannot be uploaded. Wrong file format`
        ),
        false
      );
      return;
    }
    callback(null, true);
  },
  limits: {
    fileSize: 1_048_576, // 1 MB
  },
});

router
  .get("/auth/login", authLogin)
  .get("/auth/callback", authProviderCallback)
  .get("/auth/logout", authLogout)
  .get("/auth/refresh", authRefresh)
  .get("/auth/temp", authTempAccount)
  .get("/ping", (ctx) => {
    ctx.status = 200;
    ctx.body = "PONG";
  })
  .get("/download/:name", requireSession, (ctx) => {
    try {
      const fn = ctx.params?.name?.toString();
      // Only serve generated exports; the router decodes %2F, so an unchecked
      // name could walk out of ./downloads
      if (!isExportFileName(fn) || !existsSync(path.join("./downloads/", fn))) {
        ctx.throw(404);
        return;
      }
      const stream = createReadStream(path.join("./downloads/", fn));
      ctx.body = stream;
      ctx.set("Content-disposition", "attachment; filename=" + fn);
      ctx.set("Content-type", "application/txt");
      ctx.status = 200;
    } catch {
      ctx.throw(404);
    }
  })
  .post("/upload", requireSession, upload.single("file"), async (ctx) => {
    const file = ctx.request.file;
    ctx.body = file.filename;
    ctx.status = 200;
  });

const start = async () => {
  try {
    app.use(errorHandler);
    // Log every request except the health check, which the Docker HEALTHCHECK
    // hits every ~10s and would otherwise flood the logs.
    const requestLogger = koaLogger(logger);
    app.use((ctx, next) => (ctx.path === "/ping" ? next() : requestLogger(ctx, next)));
    app.use(koaBody());
    app.keys = [process.env.OID_CLIENT_SECRET as string];
    app.use(session({}, app));
    app.use(cors({ credentials: true }));
    // ─── Protect /Dashboard ──────────────────────────────────
    app.use(async (ctx, next) => {
      // Only intercept Dashboard routes
      if (ctx.path.startsWith("/Dashboard")) {
        // Pull the bearer cookie that your authRefresh/authProviderCallback set
        const token = ctx.cookies.get("bearer");
        if (!token) {
          // No token → bounce to the login flow
          ctx.redirect("/auth/login");
          return;
        }
      }
      await next();
    });
    // ────────────────────────────────────────────────────────
    app.use(router.routes());
    app.use(router.allowedMethods());

    if (process.env.DEBUG_RECAPP === "1" || process.env.LOG_LEVEL === "debug") {
      logger.debug("Registered routes:");
      router.stack.forEach(layer => {
        const names = layer.stack.map(fn => fn.name || "<anonymous>");
        logger.debug(`${layer.methods.join(",")} ${layer.path} -> [${names.join(", ")}]`);
      });
    }

    const httpServer = app.listen(3123, "0.0.0.0");

    const distributor = new WebsocketDistributor(systemName, {
      server: httpServer,
      authenticationMiddleware,
      headers: {
        Authorization: "apikey=" + Container.get<string[]>("api-keys")[0]
      },
    });
    const system = await DistributedActorSystem.create({
      distributor,
      systemName,
      logger,
    });
    Container.set("actor-system", system);
    await system.createActor(SessionStore, {
      name: "SessionStore",
      strategy: "Restart",
    });
    await system.createActor(FingerprintStore, {
      name: "FingerprintStore",
      strategy: "Restart",
    });
    await system.createActor(UserStore, {
      name: "UserStore",
      strategy: "Restart",
    });
    await system.createActor(QuizActor, {
      name: "QuizActor",
      strategy: "Restart",
    });
    await system.createActor(ErrorActor, {
      name: "ErrorActor",
      strategy: "Restart",
      errorReceiver: true,
    });
  } catch (err) {
    logger.error(err instanceof Error ? err.stack ?? err.message : String(err));
    process.exit(1);
  }
};

start();
