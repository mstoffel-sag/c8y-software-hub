// Binary download for devices: check access with the device's own credentials, then stream from the owner.

import { Readable } from "node:stream";
import type { Response } from "express";
import { C8yClient, HttpError, type ManagedObject } from "./c8y.js";
import { type CallerContext, ownersFor, serviceClient } from "./context.js";
import { CATALOG_TYPE, KINDS, PUBLISHED, SOURCE, classifyUrl, isId, isOffered } from "./model.js";

const notAvailable = (id: string) => new HttpError(404, `Version ${id} is not imported in this tenant`);

/**
 * One hop from a tenant's local version to the owner's version it came from. The local version's
 * c8y_SoftwareHubSource is written in that tenant, so it is not trusted on its own: the owner it names must
 * be one the tenant can see, and the owner's version must belong to an item the owner publishes in a
 * catalog offered to the tenant (offered to all tenants, for the second hop of a curated package).
 */
async function hop(tenant: string, local: ManagedObject, sourceVersionId: string, requireOpenCatalog: boolean) {
  if (String(local[SOURCE]?.sourceId ?? "") !== sourceVersionId) throw notAvailable(sourceVersionId);
  const owner = String(local[SOURCE]?.ownerTenant ?? "");
  if (!(await ownersFor(tenant)).includes(owner)) throw notAvailable(sourceVersionId);
  const svc = await serviceClient(owner);
  let source: ManagedObject;
  try {
    source = await svc.get(`/inventory/managedObjects/${sourceVersionId}?withParents=true`);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) throw notAvailable(sourceVersionId);
    throw e;
  }
  const offered = new Set(
    (await svc.listMos({ type: CATALOG_TYPE }))
      .filter((c) => {
        const to = c[CATALOG_TYPE]?.offeredTo ?? "all";
        return requireOpenCatalog ? to === "all" : isOffered(to, tenant);
      })
      .map((c) => c.id),
  );
  const parentIds: string[] = (source.additionParents?.references ?? []).map((r: any) => String(r.managedObject?.id));
  const parents = parentIds.length ? await svc.listMos({ ids: parentIds.join(",") }) : [];
  if (!parents.some((p) => (p[PUBLISHED]?.catalogs ?? []).some((id: string) => offered.has(String(id))))) {
    throw notAvailable(sourceVersionId);
  }
  return { owner, svc, source };
}

function versionUrl(mo: ManagedObject): unknown {
  const fragment = mo.type === KINDS.firmware.versionType ? KINDS.firmware.fragment : KINDS.software.fragment;
  return mo[fragment]?.url;
}

/**
 * Streams the binary of source version `sourceVersionId` to the caller. The caller must be able to read
 * a local version imported from it, so the platform's own inventory permissions decide, and devices can't
 * pull binaries their tenant hasn't imported. A curated package takes a second hop: the enterprise's
 * version points at its own hub endpoint, and the hub follows it to the binary in management.
 */
export async function streamBinary(ctx: CallerContext, sourceVersionId: string, res: Response) {
  if (!isId(sourceVersionId)) throw new HttpError(400, "invalid version id");
  const local = (await ctx.client.listMos({ query: `${SOURCE}.sourceId eq '${sourceVersionId}'` })).find(
    (m) => m.type === KINDS.software.versionType || m.type === KINDS.firmware.versionType,
  );
  if (!local) throw notAvailable(sourceVersionId);

  let { owner, svc, source } = await hop(ctx.tenant, local, sourceVersionId, false);
  let ref = classifyUrl(versionUrl(source));
  if (ref.kind === "hub") {
    ({ svc, source } = await hop(owner, source, ref.sourceVersionId, true));
    ref = classifyUrl(versionUrl(source));
    if (ref.kind === "hub") throw new HttpError(404, "Packages curated more than once are not supported");
  }

  if (ref.kind === "external") {
    res.redirect(302, ref.url);
    return;
  }
  if (ref.kind === "provided") throw new HttpError(404, "This version has no binary; the device resolves it itself");
  await pipe(svc, ref.binaryId, res);
}

async function pipe(svc: C8yClient, binaryId: string, res: Response) {
  const upstream = await svc.fetchRaw("GET", `/inventory/binaries/${binaryId}`);
  for (const h of ["content-type", "content-length", "content-disposition"]) {
    const v = upstream.headers.get(h);
    if (v) res.setHeader(h, v);
  }
  if (!upstream.body) {
    res.end();
    return;
  }
  // Stream without buffering, so large firmware images don't fill the microservice's memory.
  await new Promise<void>((resolve, reject) => {
    Readable.fromWeb(upstream.body as any)
      .on("error", reject)
      .pipe(res)
      .on("finish", resolve)
      .on("error", reject);
  });
}
