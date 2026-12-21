// Pure helpers: types, fragment names, URL handling. No I/O, so they are unit tested directly.

import type { ManagedObject } from "./c8y.js";

export const CATALOG_TYPE = "c8y_SoftwareHubCatalog";
export const SUBSCRIPTION_TYPE = "c8y_SoftwareHubSubscription";
export const PUBLISHED = "c8y_SoftwareHubPublished";
export const SOURCE = "c8y_SoftwareHubSource";

export type Kind = "software" | "firmware";

export const KINDS: Record<Kind, { itemType: string; versionType: string; fragment: string }> = {
  software: { itemType: "c8y_Software", versionType: "c8y_SoftwareBinary", fragment: "c8y_Software" },
  firmware: { itemType: "c8y_Firmware", versionType: "c8y_FirmwareBinary", fragment: "c8y_Firmware" },
};

export function kindOfItem(mo: ManagedObject): Kind | undefined {
  if (mo.type === KINDS.software.itemType) return "software";
  if (mo.type === KINDS.firmware.itemType) return "firmware";
  return undefined;
}

/** Base versions only (no firmware patch). */
export function isBaseVersion(mo: ManagedObject, kind: Kind): boolean {
  return mo.type === KINDS[kind].versionType && !mo.c8y_Patch;
}

/** Versions the hub offers: base versions, and for firmware also patches (c8y_Patch). */
export function isOfferedVersion(mo: ManagedObject, kind: Kind): boolean {
  return mo.type === KINDS[kind].versionType && (kind === "firmware" || !mo.c8y_Patch);
}

/** The base version a firmware patch depends on, or undefined for a base version. */
export function patchOf(mo: ManagedObject): string | undefined {
  const dep = mo.c8y_Patch?.dependency;
  return typeof dep === "string" && dep ? dep : undefined;
}

/** Source version ids recorded as removed on purpose in an import's c8y_SoftwareHubSource. */
export function excludedVersions(item: ManagedObject): Set<string> {
  return new Set((item[SOURCE]?.excluded ?? []).map(String));
}

/** Source versions not imported yet and not removed on purpose: what an update or follow would add. */
export function missing(sourceVersionIds: string[], imported: Set<string>, excluded: Set<string>): string[] {
  return sourceVersionIds.filter((id) => !imported.has(id) && !excluded.has(id));
}

export interface SourceVersion {
  id: string;
  version: string;
  url: unknown;
  /** Set on firmware patches: the base version they depend on. */
  patchOf?: string;
}

/**
 * Adds to the chosen version ids the base version of every chosen patch, unless the tenant already
 * has a local version with that version number. A patch can't install without its base.
 */
export function withPatchBases(chosen: string[], available: SourceVersion[], localVersions: Set<string>): string[] {
  const out = new Set(chosen);
  for (const id of chosen) {
    const dep = available.find((v) => v.id === id)?.patchOf;
    if (!dep || localVersions.has(dep)) continue;
    const base = available.find((v) => !v.patchOf && v.version === dep);
    if (base) out.add(base.id);
  }
  return [...out];
}

export type OfferedTo = "all" | string[];

export function parseOfferedTo(value: unknown): OfferedTo {
  if (value === undefined || value === "all") return "all";
  if (Array.isArray(value) && value.every((v) => typeof v === "string" && /^[A-Za-z0-9_-]+$/.test(v))) {
    return [...new Set(value as string[])];
  }
  throw new Error('offeredTo must be "all" or a list of tenant ids');
}

export function isOffered(offeredTo: OfferedTo | undefined, tenant: string): boolean {
  const o = offeredTo ?? "all";
  return o === "all" || o.includes(tenant);
}

export type BinaryRef =
  | { kind: "platform"; binaryId: string }
  /** The owner imported this version itself (a curated package): its binary is behind the owner's hub. */
  | { kind: "hub"; sourceVersionId: string }
  | { kind: "external"; url: string }
  | { kind: "provided" };

/**
 * Where a version's binary lives: uploaded to the owner tenant, behind the owner's own hub endpoint
 * (curated packages), at an external URL, or resolved by the device.
 */
export function classifyUrl(url: unknown): BinaryRef {
  if (typeof url !== "string" || url.trim() === "") return { kind: "provided" };
  const m = url.match(/^(?:https?:\/\/[^/]+)?\/inventory\/binaries\/(\d+)(?:[/?#]|$)/);
  if (m) return { kind: "platform", binaryId: m[1] };
  const h = url.match(/^https?:\/\/[^/]+\/service\/software-hub\/binaries\/(\d+)$/);
  if (h) return { kind: "hub", sourceVersionId: h[1] };
  return { kind: "external", url };
}

/** URL stored in a subscriber's version: binaries in the platform go through the hub, others are copied as is. */
export function localUrl(sourceUrl: unknown, subscriberDomain: string, sourceVersionId: string): string {
  const ref = classifyUrl(sourceUrl);
  if (ref.kind === "platform" || ref.kind === "hub") return `https://${subscriberDomain}/service/software-hub/binaries/${sourceVersionId}`;
  if (ref.kind === "external") return ref.url;
  return "";
}

/** Natural version order: 1.2.10 after 1.2.9. */
export function compareVersions(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export function latestVersion(versions: string[]): string | undefined {
  return [...versions].sort(compareVersions).at(-1);
}

export function isId(v: unknown): v is string {
  return typeof v === "string" && /^\d+$/.test(v);
}

/** Item fields copied from the owner to a subscriber on import. */
export function copyItemFields(source: ManagedObject): Record<string, unknown> {
  const out: Record<string, unknown> = {
    type: source.type,
    name: source.name,
    description: source.description ?? "",
    c8y_Global: {},
  };
  if (source.softwareType) out.softwareType = source.softwareType;
  if (source.c8y_Filter) out.c8y_Filter = source.c8y_Filter;
  return out;
}

/** JSON clients often send ids as numbers; the hub works with string ids, as the platform returns them. */
export function normalizeIds(body: unknown): unknown {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  const out: Record<string, unknown> = { ...(body as Record<string, unknown>) };
  const str = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? String(v) : v);
  for (const k of ["catalogId", "sourceId"]) out[k] = str(out[k]);
  for (const k of ["versions", "addVersions", "removeVersions"]) if (Array.isArray(out[k])) out[k] = (out[k] as unknown[]).map(str);
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

export interface TenantInfo {
  id: string;
  domain?: string;
  company?: string;
  parent?: string;
  /** Set on enterprise tenants: they may create subtenants. */
  allowCreateTenants?: boolean;
}

export type HubMode = "platform" | "enterprise";

/** The hub runs in platform mode when it is hosted in the management tenant. */
export function modeOf(hostingTenant: string): HubMode {
  return hostingTenant === "management" ? "platform" : "enterprise";
}

/** Parent in the management tenant's view; a tenant listed without one sits directly under management. */
function parentIn(table: Map<string, TenantInfo>, tenant: string, mgmt: string): string | undefined {
  const t = table.get(tenant);
  return t ? (t.parent ?? mgmt) : undefined;
}

/** Platform mode: an enterprise owner is a tenant directly under management that may create subtenants. */
export function isEnterpriseOwner(table: Map<string, TenantInfo>, tenant: string, mgmt: string): boolean {
  return tenant !== mgmt && parentIn(table, tenant, mgmt) === mgmt && table.get(tenant)?.allowCreateTenants === true;
}

/**
 * Platform mode: owners whose catalogs `tenant` can see. Every tenant sees management's; a tenant under an
 * enterprise owner also sees that enterprise's, never another enterprise's. Management sees none.
 */
export function platformOwnersFor(table: Map<string, TenantInfo>, tenant: string, mgmt: string): string[] {
  if (tenant === mgmt) return [];
  const parent = parentIn(table, tenant, mgmt);
  if (parent === undefined) return [];
  return parent !== mgmt && isEnterpriseOwner(table, parent, mgmt) ? [mgmt, parent] : [mgmt];
}

/** Platform mode: tenants an owner can offer catalogs to. Management: every tenant; an enterprise: its subtenants. */
export function platformOfferable(table: Map<string, TenantInfo>, owner: string, mgmt: string): TenantInfo[] {
  return [...table.values()].filter((t) => t.id !== owner && (owner === mgmt || parentIn(table, t.id, mgmt) === owner));
}

export interface Subtenant {
  id: string;
  domain?: string;
  company?: string;
  /** Whether the hub is subscribed there, so the tenant can use a catalog yet. */
  hubSubscribed: boolean;
}

/**
 * Tenants the owner can offer catalogs to: its direct subtenants. A tenant without a parent is
 * listed too, because the tenant API only returns a parent to the management tenant.
 */
export function selectSubtenants(tenants: TenantInfo[], owner: string, hubTenants: string[]): Subtenant[] {
  return toSubtenants(tenants.filter((t) => t.id !== owner && (!t.parent || t.parent === owner)), hubTenants);
}

export function toSubtenants(tenants: TenantInfo[], hubTenants: string[]): Subtenant[] {
  return tenants
    .map((t) => ({ id: t.id, domain: t.domain, company: t.company, hubSubscribed: hubTenants.includes(t.id) }))
    .sort((a, b) => (a.domain ?? a.id).localeCompare(b.domain ?? b.id));
}

/** Adds the owner's catalogs a tenant subscribed to (its subscription objects) to a catalog id -> tenants map. */
export function addSubscribers(
  into: Map<string, string[]>,
  tenant: string,
  subscriptions: ManagedObject[],
  owner: string,
): Map<string, string[]> {
  for (const s of subscriptions) {
    const sub = s[SUBSCRIPTION_TYPE] as { ownerTenant?: string; catalogId?: unknown } | undefined;
    const id = String(sub?.catalogId ?? "");
    if (sub?.ownerTenant !== owner || !isId(id)) continue;
    const list = into.get(id) ?? [];
    if (!list.includes(tenant)) into.set(id, [...list, tenant]);
  }
  return into;
}
