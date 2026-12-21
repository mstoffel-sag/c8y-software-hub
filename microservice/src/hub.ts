// Hub logic: catalogs (owner side), subscriptions, packages and imports (subscriber side).

import { C8yClient, HttpError, type ManagedObject } from "./c8y.js";
import {
  type CallerContext,
  hubMode,
  isCatalogOwner,
  offerableTenants,
  ownersFor,
  serviceClient,
  subscribedTenants,
} from "./context.js";
import {
  CATALOG_TYPE,
  KINDS,
  PUBLISHED,
  SOURCE,
  SUBSCRIPTION_TYPE,
  type HubMode,
  type Kind,
  type OfferedTo,
  type Subtenant,
  addSubscribers,
  classifyUrl,
  copyItemFields,
  isBaseVersion,
  isId,
  isOffered,
  kindOfItem,
  latestVersion,
  localUrl,
  parseOfferedTo,
} from "./model.js";

// ---------- shapes returned by the API ----------

export interface Catalog {
  id: string;
  ownerTenant: string;
  name: string;
  description: string;
  offeredTo: OfferedTo;
  packageCount?: number;
  /** Owner view only: the tenants subscribed to this catalog. */
  subscribers?: string[];
  subscribed?: boolean;
  subscriptionId?: string;
}

function toCatalog(mo: ManagedObject, ownerTenant: string): Catalog {
  return {
    id: mo.id,
    ownerTenant,
    name: mo.name ?? "",
    description: mo.description ?? "",
    offeredTo: mo[CATALOG_TYPE]?.offeredTo ?? "all",
  };
}

function badRequest(msg: string): never {
  throw new HttpError(400, msg);
}

// ---------- owner side ----------

/** Catalog owners: the hosting tenant, and in platform mode also enterprise tenants. */
async function requireOwner(ctx: CallerContext) {
  if (!(await isCatalogOwner(ctx.tenant))) {
    throw new HttpError(403, `Tenant ${ctx.tenant} does not own catalogs`);
  }
}

async function publishedItems(client: C8yClient): Promise<ManagedObject[]> {
  const items = await client.listMos({ fragmentType: PUBLISHED });
  return items.filter((i) => kindOfItem(i));
}

export interface OwnerInfo {
  owner: boolean;
  /** Whether catalogs of some owner are visible to this tenant. In platform mode an enterprise is both. */
  subscriber: boolean;
  tenant: string;
  mode: HubMode;
  /** Tenants a catalog can be offered to; hubSubscribed says whether they can use the hub yet. */
  subtenants?: Subtenant[];
}

/** Whether the caller's tenant owns catalogs and, if so, which tenants it can offer them to. */
export async function ownerInfo(ctx: CallerContext): Promise<OwnerInfo> {
  const [owner, owners] = await Promise.all([isCatalogOwner(ctx.tenant), ownersFor(ctx.tenant)]);
  const info: OwnerInfo = { owner, subscriber: owners.length > 0, tenant: ctx.tenant, mode: hubMode() };
  if (owner) info.subtenants = await offerableTenants(ctx.tenant);
  return info;
}

/** catalog id -> tenants subscribed to it, read from each subtenant the hub runs in. */
async function catalogSubscribers(owner: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const tenants = (await subscribedTenants()).filter((t) => t !== owner);
  await Promise.all(
    tenants.map(async (tenant) => {
      try {
        if (!(await ownersFor(tenant)).includes(owner)) return;
        addSubscribers(out, tenant, await (await serviceClient(tenant)).listMos({ type: SUBSCRIPTION_TYPE }), owner);
      } catch (e) {
        console.warn(`Could not read catalog subscriptions of ${tenant}:`, (e as Error).message);
      }
    }),
  );
  return out;
}

export async function listOwnedCatalogs(ctx: CallerContext): Promise<Catalog[]> {
  await requireOwner(ctx);
  const [mos, items, subscribers] = await Promise.all([
    ctx.client.listMos({ type: CATALOG_TYPE }),
    publishedItems(ctx.client),
    catalogSubscribers(ctx.tenant),
  ]);
  return mos.map((mo) => ({
    ...toCatalog(mo, ctx.tenant),
    packageCount: items.filter((i) => (i[PUBLISHED]?.catalogs ?? []).includes(mo.id)).length,
    subscribers: (subscribers.get(mo.id) ?? []).sort(),
  }));
}

export async function createCatalog(ctx: CallerContext, body: any): Promise<Catalog> {
  await requireOwner(ctx);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) badRequest("name is required");
  let offeredTo: OfferedTo;
  try {
    offeredTo = parseOfferedTo(body?.offeredTo);
  } catch (e) {
    badRequest((e as Error).message);
  }
  const mo = await ctx.client.createMo({
    type: CATALOG_TYPE,
    name,
    description: typeof body?.description === "string" ? body.description : "",
    [CATALOG_TYPE]: { offeredTo },
  });
  return toCatalog(mo, ctx.tenant);
}

async function getOwnCatalog(client: C8yClient, id: string): Promise<ManagedObject> {
  if (!isId(id)) badRequest("invalid catalog id");
  const mo = await client.getMo(id);
  if (mo.type !== CATALOG_TYPE) throw new HttpError(404, `Catalog ${id} not found`);
  return mo;
}

export async function updateCatalog(ctx: CallerContext, id: string, body: any): Promise<Catalog> {
  await requireOwner(ctx);
  const mo = await getOwnCatalog(ctx.client, id);
  const update: Record<string, unknown> = {};
  if (typeof body?.name === "string" && body.name.trim()) update.name = body.name.trim();
  if (typeof body?.description === "string") update.description = body.description;
  if (body?.offeredTo !== undefined) {
    try {
      update[CATALOG_TYPE] = { ...mo[CATALOG_TYPE], offeredTo: parseOfferedTo(body.offeredTo) };
    } catch (e) {
      badRequest((e as Error).message);
    }
  }
  return toCatalog(await ctx.client.updateMo(id, update), ctx.tenant);
}

export async function deleteCatalog(ctx: CallerContext, id: string): Promise<void> {
  await requireOwner(ctx);
  await getOwnCatalog(ctx.client, id);
  for (const item of await publishedItems(ctx.client)) {
    const catalogs: string[] = item[PUBLISHED]?.catalogs ?? [];
    if (catalogs.includes(id)) await setPublished(ctx.client, item.id, catalogs.filter((c) => c !== id));
  }
  await ctx.client.deleteMo(id);
}

async function setPublished(client: C8yClient, itemId: string, catalogs: string[]) {
  await client.updateMo(itemId, { [PUBLISHED]: catalogs.length ? { catalogs } : null });
}

export async function publishPackage(ctx: CallerContext, catalogId: string, itemId: string, publish: boolean) {
  await requireOwner(ctx);
  await getOwnCatalog(ctx.client, catalogId);
  if (!isId(itemId)) badRequest("invalid package id");
  const item = await ctx.client.getMo(itemId);
  if (!kindOfItem(item)) badRequest(`${itemId} is not a software or firmware item`);
  // Republishing an imported package (curation) needs the binary to resolve through two owners: milestone 5.
  if (publish && item[SOURCE]) badRequest(`${itemId} was imported from the hub and can't be published in a catalog yet`);
  const catalogs: string[] = item[PUBLISHED]?.catalogs ?? [];
  const next = publish ? [...new Set([...catalogs, catalogId])] : catalogs.filter((c) => c !== catalogId);
  await setPublished(ctx.client, itemId, next);
  return { catalogId, sourceId: itemId, published: publish };
}

// ---------- offers and subscriptions (subscriber side) ----------

/** Catalogs of one owner offered to `tenant`, read with the owner's service user. */
async function ownerOffers(owner: string, tenant: string): Promise<Catalog[]> {
  const svc = await serviceClient(owner);
  const [mos, items] = await Promise.all([svc.listMos({ type: CATALOG_TYPE }), publishedItems(svc)]);
  return mos
    .map((mo) => toCatalog(mo, owner))
    .filter((c) => isOffered(c.offeredTo, tenant))
    .map((c) => ({ ...c, packageCount: items.filter((i) => (i[PUBLISHED]?.catalogs ?? []).includes(c.id)).length }));
}

/** Catalogs offered to `tenant` by every owner it can see (management and its enterprise, or its enterprise). */
async function offeredCatalogs(tenant: string): Promise<Catalog[]> {
  const owners = await ownersFor(tenant);
  return (await Promise.all(owners.map((o) => ownerOffers(o, tenant)))).flat();
}

/** The owner a request means: as given, or the only owner this tenant can see. */
async function resolveOwner(ctx: CallerContext, given: unknown): Promise<string> {
  if (typeof given === "string" && given) return given;
  const owners = await ownersFor(ctx.tenant);
  if (owners.length === 1) return owners[0];
  badRequest(owners.length ? "ownerTenant is required" : `No catalogs are offered to tenant ${ctx.tenant}`);
}

async function subscriptionMos(ctx: CallerContext) {
  return ctx.client.listMos({ type: SUBSCRIPTION_TYPE });
}

export async function listOfferedCatalogs(ctx: CallerContext): Promise<Catalog[]> {
  const [offered, subs] = await Promise.all([offeredCatalogs(ctx.tenant), subscriptionMos(ctx)]);
  return offered.map((c) => {
    const sub = subs.find((s) => s[SUBSCRIPTION_TYPE]?.catalogId === c.id && s[SUBSCRIPTION_TYPE]?.ownerTenant === c.ownerTenant);
    return { ...c, subscribed: !!sub, subscriptionId: sub?.id };
  });
}

export async function listSubscriptions(ctx: CallerContext) {
  return (await subscriptionMos(ctx)).map((s) => ({ id: s.id, ...s[SUBSCRIPTION_TYPE] }));
}

export async function subscribe(ctx: CallerContext, body: any) {
  const catalogId = body?.catalogId;
  if (!isId(catalogId)) badRequest("catalogId is required");
  const ownerTenant = await resolveOwner(ctx, body?.ownerTenant);
  const catalog = (await offeredCatalogs(ctx.tenant)).find((c) => c.id === catalogId && c.ownerTenant === ownerTenant);
  if (!catalog) throw new HttpError(404, `Catalog ${catalogId} is not offered to tenant ${ctx.tenant}`);
  const existing = (await subscriptionMos(ctx)).find(
    (s) => s[SUBSCRIPTION_TYPE]?.catalogId === catalogId && s[SUBSCRIPTION_TYPE]?.ownerTenant === ownerTenant,
  );
  if (existing) return { id: existing.id, ...existing[SUBSCRIPTION_TYPE] };
  const mo = await ctx.client.createMo({
    type: SUBSCRIPTION_TYPE,
    name: `Software hub subscription: ${catalog.name}`,
    [SUBSCRIPTION_TYPE]: { ownerTenant, catalogId, catalogName: catalog.name, subscribedAt: new Date().toISOString() },
  });
  return { id: mo.id, ...mo[SUBSCRIPTION_TYPE] };
}

export async function unsubscribe(ctx: CallerContext, id: string) {
  if (!isId(id)) badRequest("invalid subscription id");
  const mo = await ctx.client.getMo(id);
  if (mo.type !== SUBSCRIPTION_TYPE) throw new HttpError(404, `Subscription ${id} not found`);
  // Imported packages stay as they are (open question in the design doc).
  await ctx.client.deleteMo(id);
}

// ---------- packages ----------

interface Access {
  owner: string;
  svc: C8yClient;
  /** catalog id -> catalog, for catalogs that are both subscribed and still offered */
  catalogs: Map<string, Catalog>;
}

/** Per owner: the catalogs this tenant subscribed to that are still offered. Owners with none are left out. */
async function subscribedAccess(ctx: CallerContext): Promise<Map<string, Access>> {
  const [offered, subs] = await Promise.all([offeredCatalogs(ctx.tenant), subscriptionMos(ctx)]);
  const subscribed = new Set(subs.map((s) => `${s[SUBSCRIPTION_TYPE]?.ownerTenant}:${s[SUBSCRIPTION_TYPE]?.catalogId}`));
  const out = new Map<string, Access>();
  for (const c of offered.filter((c) => subscribed.has(`${c.ownerTenant}:${c.id}`))) {
    let access = out.get(c.ownerTenant);
    if (!access) {
      access = { owner: c.ownerTenant, svc: await serviceClient(c.ownerTenant), catalogs: new Map() };
      out.set(c.ownerTenant, access);
    }
    access.catalogs.set(c.id, c);
  }
  return out;
}

function visibleCatalogs(item: ManagedObject, access: Access): Catalog[] {
  return (item[PUBLISHED]?.catalogs ?? []).map((id: string) => access.catalogs.get(id)).filter(Boolean) as Catalog[];
}

interface LocalImport {
  item: ManagedObject;
  /** source version id -> local version */
  versions: Map<string, ManagedObject>;
}

/** The caller's imported items and versions, keyed by owner tenant and source item id. */
async function localImports(ctx: CallerContext): Promise<Map<string, LocalImport>> {
  const mos = await ctx.client.listMos({ fragmentType: SOURCE });
  const out = new Map<string, LocalImport>();
  for (const mo of mos.filter((m) => kindOfItem(m))) {
    out.set(`${mo[SOURCE].ownerTenant}:${mo[SOURCE].sourceId}`, { item: mo, versions: new Map() });
  }
  for (const mo of mos.filter((m) => !kindOfItem(m))) {
    const imp = out.get(`${mo[SOURCE]?.ownerTenant}:${mo[SOURCE]?.sourceItemId}`);
    if (imp) imp.versions.set(String(mo[SOURCE].sourceId), mo);
  }
  return out;
}

function sourceVersions(versions: ManagedObject[], kind: Kind) {
  return versions
    .filter((v) => isBaseVersion(v, kind))
    .map((v) => ({ id: v.id, version: String(v[KINDS[kind].fragment]?.version ?? ""), url: v[KINDS[kind].fragment]?.url }));
}

/** How a subscriber's devices get the binary: through the hub, from an external URL, or resolved by the device. */
function binaryMode(url: unknown): "hub" | "external" | "provided" {
  const k = classifyUrl(url).kind;
  return k === "platform" ? "hub" : k;
}

function status(imp: LocalImport | undefined, sourceVersionIds: string[]) {
  if (!imp) return "not_imported";
  return sourceVersionIds.some((id) => !imp.versions.has(id)) ? "update_available" : "imported";
}

export async function listPackages(ctx: CallerContext, q: Record<string, unknown>) {
  const [accesses, imports] = await Promise.all([subscribedAccess(ctx), localImports(ctx)]);
  const perOwner = await Promise.all([...accesses.values()].map((a) => ownerPackages(a, imports, q)));
  return perOwner.flat();
}

async function ownerPackages(access: Access, imports: Map<string, LocalImport>, q: Record<string, unknown>) {
  const items = await publishedItems(access.svc);
  const text = typeof q.q === "string" ? q.q.toLowerCase() : "";
  const filtered = items.filter((item) => {
    const cats = visibleCatalogs(item, access);
    if (!cats.length) return false;
    if (q.catalog && !cats.some((c) => c.id === q.catalog)) return false;
    if (q.kind && kindOfItem(item) !== q.kind) return false;
    if (q.softwareType && item.softwareType !== q.softwareType) return false;
    if (q.deviceType && item.c8y_Filter?.type !== q.deviceType) return false;
    if (text && !`${item.name} ${item.description ?? ""}`.toLowerCase().includes(text)) return false;
    return true;
  });
  return Promise.all(
    filtered.map(async (item) => {
      const kind = kindOfItem(item)!;
      const versions = sourceVersions(await access.svc.childAdditions(item.id), kind);
      const imp = imports.get(`${access.owner}:${item.id}`);
      return {
        ownerTenant: access.owner,
        sourceId: item.id,
        kind,
        name: item.name,
        description: item.description ?? "",
        softwareType: item.softwareType,
        deviceType: item.c8y_Filter?.type,
        catalogs: visibleCatalogs(item, access).map((c) => ({ id: c.id, name: c.name })),
        versionCount: versions.length,
        latestVersion: latestVersion(versions.map((v) => v.version)),
        status: status(imp, versions.map((v) => v.id)),
        localId: imp?.item.id,
      };
    }),
  );
}

async function accessiblePackage(ctx: CallerContext, ownerTenant: string, sourceId: string) {
  if (!isId(sourceId)) badRequest("invalid package id");
  const access = (await subscribedAccess(ctx)).get(ownerTenant);
  if (!access) throw new HttpError(404, `No subscribed catalogs from tenant ${ownerTenant}`);
  let item: ManagedObject;
  try {
    item = await access.svc.getMo(sourceId);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) throw new HttpError(404, `Package ${sourceId} not found`);
    throw e;
  }
  const kind = kindOfItem(item);
  const catalogs = visibleCatalogs(item, access);
  if (!kind || !catalogs.length) throw new HttpError(404, `Package ${sourceId} is not in a subscribed catalog`);
  const versions = sourceVersions(await access.svc.childAdditions(item.id), kind);
  return { access, item, kind, catalogs, versions };
}

export async function getPackage(ctx: CallerContext, ownerTenant: string, sourceId: string) {
  const { access, item, kind, catalogs, versions } = await accessiblePackage(ctx, ownerTenant, sourceId);
  const imp = (await localImports(ctx)).get(`${access.owner}:${item.id}`);
  return {
    ownerTenant: access.owner,
    sourceId: item.id,
    kind,
    name: item.name,
    description: item.description ?? "",
    softwareType: item.softwareType,
    deviceType: item.c8y_Filter?.type,
    catalogs: catalogs.map((c) => ({ id: c.id, name: c.name })),
    status: status(imp, versions.map((v) => v.id)),
    localId: imp?.item.id,
    mode: imp?.item[SOURCE]?.mode,
    versions: versions.map((v) => ({
      sourceId: v.id,
      version: v.version,
      binary: binaryMode(v.url),
      imported: !!imp?.versions.has(v.id),
      localId: imp?.versions.get(v.id)?.id,
    })),
  };
}

// ---------- imports ----------

function pickVersions(requested: unknown, available: { id: string }[]): string[] {
  if (requested === undefined || requested === "all") return available.map((v) => v.id);
  if (!Array.isArray(requested) || !requested.every(isId)) badRequest('versions must be "all" or a list of source version ids');
  const known = new Set(available.map((v) => v.id));
  const unknown = (requested as string[]).filter((id) => !known.has(id));
  if (unknown.length) badRequest(`Unknown versions for this package: ${unknown.join(", ")}`);
  return [...new Set(requested as string[])];
}

async function createLocalVersions(
  ctx: CallerContext,
  localItemId: string,
  kind: Kind,
  owner: string,
  sourceItemId: string,
  versions: { id: string; version: string; url: unknown }[],
) {
  for (const v of versions) {
    await ctx.client.createChildAddition(localItemId, {
      type: KINDS[kind].versionType,
      c8y_Global: {},
      [KINDS[kind].fragment]: { version: v.version, url: localUrl(v.url, ctx.domain, v.id) },
      [SOURCE]: { ownerTenant: owner, sourceItemId, sourceId: v.id, sourceVersion: v.version },
    });
  }
}

export async function importPackage(ctx: CallerContext, body: any) {
  const ownerTenant = await resolveOwner(ctx, body?.ownerTenant);
  const mode = body?.mode ?? "pinned";
  if (mode !== "pinned" && mode !== "follow") badRequest('mode must be "pinned" or "follow"');
  const { access, item, kind, catalogs, versions } = await accessiblePackage(ctx, ownerTenant, String(body?.sourceId));
  const catalogId = body?.catalogId ?? catalogs[0].id;
  if (!catalogs.some((c) => c.id === catalogId)) badRequest(`Package is not in subscribed catalog ${catalogId}`);
  const wanted = pickVersions(body?.versions, versions);

  const existing = (await localImports(ctx)).get(`${access.owner}:${item.id}`);
  if (existing) throw new HttpError(409, `Package already imported as ${existing.item.id}; use PATCH /imports/${existing.item.id}`);
  const clash = (
    await ctx.client.listMos({ query: `type eq '${item.type}' and name eq '${String(item.name).replace(/'/g, "''")}'` })
  ).filter((m) => !m[SOURCE]);
  const now = new Date().toISOString();
  const meta = { ownerTenant: access.owner, catalogId, sourceId: item.id, mode, importedAt: now, lastSync: now };
  const chosen = versions.filter((v) => wanted.includes(v.id));

  if (clash.length) {
    // A local item with this name exists (created by hand or reported by devices). Merge only when asked:
    // link it to the source and add the hub versions next to its own, which stay untouched.
    if (body?.merge !== true) {
      throw new HttpError(409, `A local ${kind} item named "${item.name}" already exists (${clash[0].id}); send "merge": true to link it`);
    }
    const target = clash[0];
    const own = new Set((await ctx.client.childAdditions(target.id)).map((v) => String(v[KINDS[kind].fragment]?.version)));
    const skipped = chosen.filter((v) => own.has(v.version)).map((v) => v.version);
    await ctx.client.updateMo(target.id, { [SOURCE]: { ...meta, merged: true } });
    await createLocalVersions(ctx, target.id, kind, access.owner, item.id, chosen.filter((v) => !own.has(v.version)));
    return { ...(await getImport(ctx, target.id)), merged: true, skippedVersions: skipped };
  }

  const local = await ctx.client.createMo({ ...copyItemFields(item), [SOURCE]: meta } as Omit<ManagedObject, "id">);
  await createLocalVersions(ctx, local.id, kind, access.owner, item.id, chosen);
  return getImport(ctx, local.id);
}

async function getLocalImport(ctx: CallerContext, localId: string): Promise<LocalImport> {
  if (!isId(localId)) badRequest("invalid import id");
  const imp = [...(await localImports(ctx)).values()].find((i) => i.item.id === localId);
  if (!imp) throw new HttpError(404, `Import ${localId} not found`);
  return imp;
}

function describeImport(imp: LocalImport, sourceVersionIds?: string[]) {
  const src = imp.item[SOURCE];
  return {
    localId: imp.item.id,
    name: imp.item.name,
    kind: kindOfItem(imp.item),
    ownerTenant: src.ownerTenant,
    catalogId: src.catalogId,
    sourceId: src.sourceId,
    mode: src.mode,
    importedAt: src.importedAt,
    lastSync: src.lastSync,
    merged: src.merged === true || undefined,
    versions: [...imp.versions.values()].map((v) => ({
      localId: v.id,
      sourceId: v[SOURCE].sourceId,
      version: v[SOURCE].sourceVersion,
    })),
    updatesAvailable: sourceVersionIds ? sourceVersionIds.filter((id) => !imp.versions.has(id)).length : undefined,
  };
}

export async function getImport(ctx: CallerContext, localId: string) {
  const imp = await getLocalImport(ctx, localId);
  const svc = await serviceClient(imp.item[SOURCE].ownerTenant);
  const kind = kindOfItem(imp.item)!;
  const ids = await svc
    .childAdditions(imp.item[SOURCE].sourceId)
    .then((vs) => sourceVersions(vs, kind).map((v) => v.id))
    .catch(() => undefined); // source deleted at the owner: still list the local import
  return describeImport(imp, ids);
}

export async function listImports(ctx: CallerContext) {
  const imports = [...(await localImports(ctx)).values()];
  return Promise.all(imports.map((i) => getImport(ctx, i.item.id)));
}

export async function updateImport(ctx: CallerContext, localId: string, body: any) {
  const imp = await getLocalImport(ctx, localId);
  const src = imp.item[SOURCE];
  const { kind, versions } = await accessiblePackage(ctx, src.ownerTenant, String(src.sourceId));
  const update: Record<string, unknown> = { ...src, lastSync: new Date().toISOString() };
  if (body?.mode !== undefined) {
    if (body.mode !== "pinned" && body.mode !== "follow") badRequest('mode must be "pinned" or "follow"');
    update.mode = body.mode;
  }
  if (body?.addVersions !== undefined) {
    const add = pickVersions(body.addVersions, versions).filter((id) => !imp.versions.has(id));
    await createLocalVersions(ctx, imp.item.id, kind, src.ownerTenant, String(src.sourceId), versions.filter((v) => add.includes(v.id)));
  }
  if (body?.removeVersions !== undefined) {
    if (!Array.isArray(body.removeVersions) || !body.removeVersions.every(isId)) badRequest("removeVersions must be a list of source version ids");
    for (const id of body.removeVersions as string[]) {
      const local = imp.versions.get(id);
      if (local) await ctx.client.deleteMo(local.id);
    }
  }
  await ctx.client.updateMo(imp.item.id, { [SOURCE]: update });
  return getImport(ctx, imp.item.id);
}

export async function deleteImport(ctx: CallerContext, localId: string) {
  const imp = await getLocalImport(ctx, localId);
  for (const v of imp.versions.values()) await ctx.client.deleteMo(v.id);
  // A merged item existed before the import: unlink it and keep it with its own versions.
  if (imp.item[SOURCE].merged) await ctx.client.updateMo(imp.item.id, { [SOURCE]: null });
  else await ctx.client.deleteMo(imp.item.id);
}
