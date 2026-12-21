import { IManagedObject } from '@c8y/client';

/** What the grouped software list needs from a c8y_Software item. */
export interface SoftwareItem {
  id: string;
  name: string;
  description?: string;
  softwareType?: string;
  deviceType?: string;
  /** Number of versions (child additions). */
  versionCount: number;
  legacy: boolean;
  hub?: { catalogId: string; merged: boolean; deprecated: boolean };
}

/** One row of the grouped software list: the items with the same name, one per software type. */
export interface SoftwareGroup {
  key: string;
  name: string;
  description?: string;
  /** Sorted by software type. */
  members: SoftwareItem[];
  deviceTypes: string[];
}

export function toSoftwareItem(mo: IManagedObject): SoftwareItem {
  const src = mo['c8y_SoftwareHubSource'];
  return {
    id: String(mo.id),
    name: mo['name'] ?? '',
    description: mo['description'] || undefined,
    softwareType: mo['softwareType'] || undefined,
    deviceType: mo['c8y_Filter']?.type || undefined,
    // The list asks for withChildrenCount, which fills count and leaves references empty.
    versionCount: mo['childAdditions']?.count ?? mo['childAdditions']?.references?.length ?? 0,
    // Same rule as RepositoryService.isLegacyEntry: legacy items carry their binary URL themselves.
    legacy: !!mo['url'],
    hub: src?.sourceId
      ? { catalogId: String(src.catalogId ?? ''), merged: src.merged === true, deprecated: src.deprecated === true }
      : undefined,
  };
}

/** Groups items by name, case kept as is; groups come in the order of their first item. */
export function groupSoftware(items: SoftwareItem[]): SoftwareGroup[] {
  const byName = new Map<string, SoftwareItem[]>();
  for (const item of items) {
    const list = byName.get(item.name);
    if (list) list.push(item);
    else byName.set(item.name, [item]);
  }
  return [...byName].map(([name, list]) => {
    const members = [...list].sort((a, b) => (a.softwareType ?? '').localeCompare(b.softwareType ?? '') || a.id.localeCompare(b.id));
    return {
      key: name,
      name,
      description: members.find((m) => m.description)?.description,
      members,
      deviceTypes: [...new Set(members.map((m) => m.deviceType).filter(Boolean) as string[])],
    };
  });
}

export interface SoftwareFilter {
  q: string;
  softwareType: string;
  deviceType: string;
  /** '' all, 'hub' from the software hub, 'local' the tenant's own. */
  origin: '' | 'hub' | 'local';
}

/** Filters apply to single items, so a software type filter leaves only that type in each row. */
export function filterSoftware(items: SoftwareItem[], f: SoftwareFilter): SoftwareItem[] {
  const q = f.q.trim().toLowerCase();
  return items.filter(
    (i) =>
      (!q || i.name.toLowerCase().includes(q) || (i.description ?? '').toLowerCase().includes(q)) &&
      (!f.softwareType || i.softwareType === f.softwareType) &&
      (!f.deviceType || i.deviceType === f.deviceType) &&
      (!f.origin || (f.origin === 'hub') === !!i.hub),
  );
}
