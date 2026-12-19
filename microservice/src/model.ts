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

/** Base versions only: firmware patches (c8y_Patch) are out of scope for milestone 1. */
export function isBaseVersion(mo: ManagedObject, kind: Kind): boolean {
  return mo.type === KINDS[kind].versionType && !mo.c8y_Patch;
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
  | { kind: "external"; url: string }
  | { kind: "provided" };

/** Where a version's binary lives: uploaded to the owner tenant, at an external URL, or resolved by the device. */
export function classifyUrl(url: unknown): BinaryRef {
  if (typeof url !== "string" || url.trim() === "") return { kind: "provided" };
  const m = url.match(/^(?:https?:\/\/[^/]+)?\/inventory\/binaries\/(\d+)(?:[/?#]|$)/);
  if (m) return { kind: "platform", binaryId: m[1] };
  return { kind: "external", url };
}

/** URL stored in a subscriber's version: uploaded binaries go through the hub, others are copied as is. */
export function localUrl(sourceUrl: unknown, subscriberDomain: string, sourceVersionId: string): string {
  const ref = classifyUrl(sourceUrl);
  if (ref.kind === "platform") return `https://${subscriberDomain}/service/software-hub/binaries/${sourceVersionId}`;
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
