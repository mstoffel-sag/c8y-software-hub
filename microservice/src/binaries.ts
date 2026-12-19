// Binary download for devices: check access with the device's own credentials, then stream from the owner.

import { Readable } from "node:stream";
import type { Response } from "express";
import { C8yClient, HttpError } from "./c8y.js";
import { serviceClient } from "./context.js";
import { KINDS, SOURCE, classifyUrl, isId } from "./model.js";

/**
 * Streams the binary of source version `sourceVersionId` to the caller. The caller must be able to read
 * a local version imported from it, so the platform's own inventory permissions decide, and devices can't
 * pull binaries their tenant hasn't imported.
 */
export async function streamBinary(caller: C8yClient, sourceVersionId: string, res: Response) {
  if (!isId(sourceVersionId)) throw new HttpError(400, "invalid version id");
  const local = await caller.listMos({ query: `${SOURCE}.sourceId eq '${sourceVersionId}'` });
  const version = local.find((m) => m.type === KINDS.software.versionType || m.type === KINDS.firmware.versionType);
  if (!version) throw new HttpError(404, `Version ${sourceVersionId} is not imported in this tenant`);

  const owner: string = version[SOURCE].ownerTenant;
  const svc = await serviceClient(owner);
  const source = await svc.getMo(sourceVersionId);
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
