// Binary download for devices: check access with the device's own credentials, then stream from the owner.

import { Readable } from "node:stream";
import type { Response } from "express";
import { HttpError } from "./c8y.js";
import { type CallerContext, ownersFor, serviceClient } from "./context.js";
import { CATALOG_TYPE, KINDS, PUBLISHED, SOURCE, classifyUrl, isId, isOffered } from "./model.js";

/**
 * Streams the binary of source version `sourceVersionId` to the caller. The caller must be able to read
 * a local version imported from it, so the platform's own inventory permissions decide, and devices can't
 * pull binaries their tenant hasn't imported.
 *
 * The local version's c8y_SoftwareHubSource is written in the caller's tenant, so it is not trusted on its
 * own: the owner it names must be one the caller's tenant can see, and the source version must belong to
 * an item that owner publishes in a catalog offered to that tenant.
 */
export async function streamBinary(ctx: CallerContext, sourceVersionId: string, res: Response) {
  if (!isId(sourceVersionId)) throw new HttpError(400, "invalid version id");
  const notAvailable = () => new HttpError(404, `Version ${sourceVersionId} is not imported in this tenant`);
  const local = await ctx.client.listMos({ query: `${SOURCE}.sourceId eq '${sourceVersionId}'` });
  const version = local.find((m) => m.type === KINDS.software.versionType || m.type === KINDS.firmware.versionType);
  if (!version) throw notAvailable();

  const owner = String(version[SOURCE]?.ownerTenant ?? "");
  if (!(await ownersFor(ctx.tenant)).includes(owner)) throw notAvailable();
  const svc = await serviceClient(owner);
  let source;
  try {
    source = await svc.get(`/inventory/managedObjects/${sourceVersionId}?withParents=true`);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) throw notAvailable();
    throw e;
  }
  const offered = new Set(
    (await svc.listMos({ type: CATALOG_TYPE })).filter((c) => isOffered(c[CATALOG_TYPE]?.offeredTo, ctx.tenant)).map((c) => c.id),
  );
  const parentIds: string[] = (source.additionParents?.references ?? []).map((r: any) => String(r.managedObject?.id));
  const parents = parentIds.length ? await svc.listMos({ ids: parentIds.join(",") }) : [];
  if (!parents.some((p) => (p[PUBLISHED]?.catalogs ?? []).some((id: string) => offered.has(id)))) throw notAvailable();
  const fragment = source.type === KINDS.firmware.versionType ? KINDS.firmware.fragment : KINDS.software.fragment;
  const ref = classifyUrl(source[fragment]?.url);

  if (ref.kind === "external") {
    res.redirect(302, ref.url);
    return;
  }
  if (ref.kind === "provided") throw new HttpError(404, "This version has no binary; the device resolves it itself");

  const upstream = await svc.fetchRaw("GET", `/inventory/binaries/${ref.binaryId}`);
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
