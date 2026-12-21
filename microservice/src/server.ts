import express, { type NextFunction, type Request, type Response } from "express";
import { HttpError } from "./c8y.js";
import { streamBinary } from "./binaries.js";
import { callerContext, config, hostingTenant, hubMode } from "./context.js";
import * as hub from "./hub.js";
import { normalizeIds } from "./model.js";
import { startSync } from "./sync.js";

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use((req, _res, next) => {
  req.body = normalizeIds(req.body);
  next();
});

type Handler = (req: Request, res: Response) => Promise<unknown>;

/** Wraps an async handler: JSON result, 204 for undefined, errors to the error handler. */
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) =>
  fn(req, res).then((out) => {
    if (res.headersSent) return;
    if (out === undefined) res.status(204).end();
    else res.json(out);
  }, next);

app.get("/health", (_req, res) => {
  res.json({ status: "UP", hostingTenant: hostingTenant(), mode: hubMode() });
});

// Whether the caller owns catalogs, and the tenants it can offer them to
app.get("/owner", h(async (req) => hub.ownerInfo(await callerContext(req))));

// Catalogs: owned (hosting tenant) or offered (subtenants)
app.get(
  "/catalogs",
  h(async (req) => {
    const ctx = await callerContext(req);
    return req.query.scope === "owned" ? hub.listOwnedCatalogs(ctx) : hub.listOfferedCatalogs(ctx);
  }),
);
app.post("/catalogs", h(async (req, res) => {
  res.status(201);
  return hub.createCatalog(await callerContext(req), req.body);
}));
app.patch("/catalogs/:id", h(async (req) => hub.updateCatalog(await callerContext(req), String(req.params.id), req.body)));
app.delete("/catalogs/:id", h(async (req) => hub.deleteCatalog(await callerContext(req), String(req.params.id))));
app.put(
  "/catalogs/:id/packages/:sourceId",
  h(async (req) => hub.publishPackage(await callerContext(req), String(req.params.id), String(req.params.sourceId), true)),
);
app.delete(
  "/catalogs/:id/packages/:sourceId",
  h(async (req) => {
    await hub.publishPackage(await callerContext(req), String(req.params.id), String(req.params.sourceId), false);
  }),
);

// Catalog subscriptions
app.get("/subscriptions", h(async (req) => hub.listSubscriptions(await callerContext(req))));
app.post("/subscriptions", h(async (req, res) => {
  res.status(201);
  return hub.subscribe(await callerContext(req), req.body);
}));
app.delete("/subscriptions/:id", h(async (req) => hub.unsubscribe(await callerContext(req), String(req.params.id))));

// Packages from subscribed catalogs
app.get("/packages", h(async (req) => hub.listPackages(await callerContext(req), req.query as Record<string, unknown>)));
app.get(
  "/packages/:ownerTenant/:sourceId",
  h(async (req) => hub.getPackage(await callerContext(req), String(req.params.ownerTenant), String(req.params.sourceId))),
);

// Imports into the caller's own repository
app.get("/imports", h(async (req) => hub.listImports(await callerContext(req))));
app.get("/imports/:localId", h(async (req) => hub.getImport(await callerContext(req), String(req.params.localId))));
app.post("/imports", h(async (req, res) => {
  res.status(201);
  return hub.importPackage(await callerContext(req), req.body);
}));
app.patch("/imports/:localId", h(async (req) => hub.updateImport(await callerContext(req), String(req.params.localId), req.body)));
app.delete("/imports/:localId", h(async (req) => hub.deleteImport(await callerContext(req), String(req.params.localId))));
app.post("/imports/:localId/sync", h(async (req) => hub.syncOne(await callerContext(req), String(req.params.localId))));

// Binary download for devices
app.get("/binaries/:sourceVersionId", h(async (req, res) => {
  await streamBinary(await callerContext(req), String(req.params.sourceVersionId), res);
  return undefined;
}));

app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  const status = err instanceof HttpError ? err.status : 500;
  if (status >= 500) console.error(`${req.method} ${req.path}:`, err);
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res.status(status).json({ error: status >= 500 && !(err instanceof HttpError) ? "Internal error" : (err as Error).message });
});

app.listen(config.port, () => {
  startSync();
  console.log(`software-hub listening on ${config.port}, hosting tenant ${hostingTenant()} (${hubMode()} mode)`);
});
