// Platform access: the hub's own service users (one per subscribed tenant) and the caller's credentials.

import type { Request } from "express";
import { C8yClient, HttpError, basicAuth } from "./c8y.js";
import {
  type HubMode,
  type TenantInfo,
  isEnterpriseOwner,
  modeOf,
  platformOfferable,
  platformOwnersFor,
  selectSubtenants,
  toSubtenants,
  type Subtenant,
} from "./model.js";

export const config = {
  baseUrl: process.env.C8Y_BASEURL ?? "",
  bootstrapTenant: process.env.C8Y_BOOTSTRAP_TENANT ?? "",
  bootstrapUser: process.env.C8Y_BOOTSTRAP_USER ?? "",
  bootstrapPassword: process.env.C8Y_BOOTSTRAP_PASSWORD ?? "",
  port: Number(process.env.SERVER_PORT ?? process.env.PORT ?? 80),
  contextPath: "software-hub",
};

/**
 * The tenant the hub is deployed in. In enterprise mode it is the only catalog owner. In platform mode it is
 * the management tenant, and enterprise tenants own catalogs too.
 */
export function hostingTenant() {
  return config.bootstrapTenant;
}

export function hubMode(): HubMode {
  return modeOf(hostingTenant());
}

interface ServiceUser {
  tenant: string;
  name: string;
  password: string;
}

let subscriptionCache: { at: number; users: Map<string, ServiceUser> } | undefined;

async function serviceUsers(): Promise<Map<string, ServiceUser>> {
  if (subscriptionCache && Date.now() - subscriptionCache.at < 60_000) return subscriptionCache.users;
  const bootstrap = new C8yClient(config.baseUrl, {
    Authorization: basicAuth(`${config.bootstrapTenant}/${config.bootstrapUser}`, config.bootstrapPassword),
  });
  const res = await bootstrap.get<{ users: ServiceUser[] }>("/application/currentApplication/subscriptions");
  const users = new Map(res.users.map((u) => [u.tenant, u]));
  subscriptionCache = { at: Date.now(), users };
  return users;
}

/** Tenants the hub application is subscribed to (the hosting tenant included). */
export async function subscribedTenants(): Promise<string[]> {
  return [...(await serviceUsers()).keys()];
}

/** Client acting as the hub's service user in the given tenant. */
export async function serviceClient(tenant: string): Promise<C8yClient> {
  let user = (await serviceUsers()).get(tenant);
  if (!user) {
    subscriptionCache = undefined; // a subscription may have just been added
    user = (await serviceUsers()).get(tenant);
  }
  if (!user) throw new HttpError(503, `The software hub is not subscribed to tenant ${tenant}`);
  return new C8yClient(config.baseUrl, { Authorization: basicAuth(`${user.tenant}/${user.name}`, user.password) });
}

/**
 * Client acting with the caller's own credentials, so the platform's standard permissions apply.
 * Basic auth without a tenant prefix can't be resolved on the internal URL, so such calls are retried
 * against the public domain the request came in on.
 */
export function callerClient(req: Request): C8yClient {
  const headers: Record<string, string> = {};
  for (const h of ["authorization", "cookie", "x-xsrf-token"]) {
    const v = req.headers[h];
    if (typeof v === "string") headers[h] = v;
  }
  if (!headers.authorization && !headers.cookie) throw new HttpError(401, "Missing credentials");
  const host = req.headers["x-forwarded-host"];
  const fallback = typeof host === "string" && host ? `https://${host.split(",")[0].trim()}` : undefined;
  return new C8yClient(config.baseUrl, headers, fallback);
}

export interface CallerContext {
  client: C8yClient;
  tenant: string;
  domain: string;
}

const tenantCache = new Map<string, { at: number; tenant: string; domain: string }>();

/** Resolves the caller's tenant id and domain (cached briefly per credential). */
export async function callerContext(req: Request): Promise<CallerContext> {
  const client = callerClient(req);
  const key = String(req.headers.authorization ?? req.headers.cookie);
  const cached = tenantCache.get(key);
  if (cached && Date.now() - cached.at < 60_000) return { client, tenant: cached.tenant, domain: cached.domain };
  const t = await client.get<{ name: string; domainName: string }>("/tenant/currentTenant");
  if (tenantCache.size > 1000) tenantCache.clear();
  tenantCache.set(key, { at: Date.now(), tenant: t.name, domain: t.domainName });
  return { client, tenant: t.name, domain: t.domainName };
}

const parentCache = new Map<string, { at: number; parent: string | undefined }>();

/** Parent tenant of `tenant`, read with the owner's service user (needs ROLE_TENANT_MANAGEMENT_READ). */
export async function parentTenant(owner: string, tenant: string): Promise<string | undefined> {
  const key = `${owner}:${tenant}`;
  const cached = parentCache.get(key);
  if (cached && Date.now() - cached.at < 300_000) return cached.parent;
  const svc = await serviceClient(owner);
  let parent: string | undefined;
  try {
    parent = (await svc.get<{ parent?: string }>(`/tenant/tenants/${encodeURIComponent(tenant)}`)).parent;
  } catch (e) {
    if (!(e instanceof HttpError) || (e.status !== 404 && e.status !== 403)) throw e;
  }
  parentCache.set(key, { at: Date.now(), parent });
  return parent;
}

// ---------- tenant hierarchy ----------

let tableCache: { at: number; table: Map<string, TenantInfo> } | undefined;

/** Platform mode: every tenant on the instance with its parent, read with the management service user. */
async function tenantTable(): Promise<Map<string, TenantInfo>> {
  if (tableCache && Date.now() - tableCache.at < 300_000) return tableCache.table;
  const svc = await serviceClient(hostingTenant());
  const table = new Map<string, TenantInfo>();
  for (let page = 1; page < 100; page++) {
    const res = await svc.get<{ tenants: TenantInfo[] }>(`/tenant/tenants?pageSize=2000&currentPage=${page}`);
    for (const t of res.tenants) table.set(t.id, t);
    if (res.tenants.length < 2000) break;
  }
  tableCache = { at: Date.now(), table };
  return table;
}

/** Whether `tenant` owns catalogs: the hosting tenant, and in platform mode also enterprise tenants. */
export async function isCatalogOwner(tenant: string): Promise<boolean> {
  if (tenant === hostingTenant()) return true;
  if (hubMode() === "enterprise") return false;
  return isEnterpriseOwner(await tenantTable(), tenant, hostingTenant());
}

/** Owners whose catalogs `tenant` can see, limited to tenants the hub runs in (it reads catalogs there). */
export async function ownersFor(tenant: string): Promise<string[]> {
  const host = hostingTenant();
  let owners: string[];
  if (hubMode() === "platform") {
    owners = platformOwnersFor(await tenantTable(), tenant, host);
  } else {
    owners = tenant !== host && (await parentTenant(host, tenant)) === host ? [host] : [];
  }
  if (!owners.length) return owners;
  const running = new Set(await subscribedTenants());
  return owners.filter((o) => running.has(o));
}

/** Tenants `owner` can offer catalogs to, with whether the hub runs in each. */
export async function offerableTenants(owner: string): Promise<Subtenant[]> {
  const subscribed = await subscribedTenants();
  if (hubMode() === "platform") {
    return toSubtenants(platformOfferable(await tenantTable(), owner, hostingTenant()), subscribed);
  }
  const svc = await serviceClient(owner);
  const res = await svc.get<{ tenants: TenantInfo[] }>("/tenant/tenants?pageSize=2000");
  return selectSubtenants(res.tenants, owner, subscribed);
}
