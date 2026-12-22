import { IManagedObject } from '@c8y/client';
import { ImportInfo } from './hub.service';

export type RepositoryKind = 'software' | 'firmware';

/** What the grouped list needs from a c8y_Software or c8y_Firmware item. */
export interface RepositoryItem {
  id: string;
  kind: RepositoryKind;
  name: string;
  description?: string;
  softwareType?: string;
  deviceType?: string;
  /** Number of versions, firmware patches not included. */
  versionCount: number;
  /** Firmware patches, on top of versionCount. */
  patchCount?: number;
  legacy: boolean;
  hub?: { catalogId: string; merged: boolean; deprecated: boolean };
}

/** One row of the grouped list: the items with the same kind and name, for software usually one per software type. */
export interface RepositoryGroup {
  key: string;
  kind: RepositoryKind;
  name: string;
  description?: string;
  /** Sorted by software type, then device type. */
  members: RepositoryItem[];
  deviceTypes: string[];
}

export function toRepositoryItem(mo: IManagedObject): RepositoryItem {
  const src = mo['c8y_SoftwareHubSource'];
  return {
    id: String(mo.id),
    kind: mo['type'] === 'c8y_Firmware' ? 'firmware' : 'software',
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

/** Groups items by kind and name, case kept as is; groups come in the order of their first item. */
export function groupItems(items: RepositoryItem[]): RepositoryGroup[] {
  const byName = new Map<string, RepositoryItem[]>();
  for (const item of items) {
    const key = `${item.kind}|${item.name}`;
    const list = byName.get(key);
    if (list) list.push(item);
    else byName.set(key, [item]);
  }
  return [...byName].map(([key, list]) => {
    const members = [...list].sort((a, b) => (a.softwareType ?? '').localeCompare(b.softwareType ?? '') || (a.deviceType ?? '').localeCompare(b.deviceType ?? '') || a.id.localeCompare(b.id));
    return {
      key,
      kind: members[0].kind,
      name: members[0].name,
      description: members.find((m) => m.description)?.description,
      members,
      deviceTypes: [...new Set(members.map((m) => m.deviceType).filter(Boolean) as string[])],
    };
  });
}

export interface RepositoryFilter {
  q: string;
  kind: '' | RepositoryKind;
  softwareType: string;
  deviceType: string;
  /** '' all, 'hub' from the software hub, 'local' the tenant's own. */
  origin: '' | 'hub' | 'local';
}

/** Filters apply to single items, so a software type filter leaves only that type in each row. */
export function filterItems(items: RepositoryItem[], f: RepositoryFilter): RepositoryItem[] {
  const q = f.q.trim().toLowerCase();
  return items.filter(
    (i) =>
      (!q || i.name.toLowerCase().includes(q) || (i.description ?? '').toLowerCase().includes(q)) &&
      (!f.kind || i.kind === f.kind) &&
      (!f.softwareType || i.softwareType === f.softwareType) &&
      (!f.deviceType || i.deviceType === f.deviceType) &&
      (!f.origin || (f.origin === 'hub') === !!i.hub),
  );
}

/**
 * Moves firmware patches out of versionCount: patches are child additions of the item just like base
 * versions, so the children count holds both. `patches` are the version objects, with their parents.
 */
export function splitPatches(items: RepositoryItem[], patches: IManagedObject[]): RepositoryItem[] {
  const perItem = new Map<string, number>();
  for (const p of patches) {
    for (const ref of p['additionParents']?.references ?? []) {
      const id = String(ref.managedObject?.id);
      perItem.set(id, (perItem.get(id) ?? 0) + 1);
    }
  }
  return items.map((i) => {
    const patchCount = perItem.get(i.id);
    return patchCount ? { ...i, patchCount, versionCount: Math.max(0, i.versionCount - patchCount) } : i;
  });
}

/** Software hub status of one row, over its members that came from the hub. */
export interface HubSummary {
  withdrawn: number;
  /** New versions at the owners that are not imported yet. */
  updates: number;
  mode: 'follow' | 'pinned' | 'mixed' | null;
}

/** Null when no member came from the hub. Until `imports` is loaded, only withdrawn is known. */
export function hubSummary(members: RepositoryItem[], imports: Map<string, ImportInfo>): HubSummary | null {
  const fromHub = members.filter((m) => m.hub);
  if (!fromHub.length) return null;
  const infos = fromHub.map((m) => imports.get(m.id)).filter(Boolean) as ImportInfo[];
  const modes = new Set(infos.map((i) => i.mode));
  return {
    withdrawn: fromHub.filter((m) => imports.get(m.id)?.deprecated ?? m.hub!.deprecated).length,
    updates: infos.reduce((n, i) => n + (i.deprecated ? 0 : (i.updatesAvailable ?? 0)), 0),
    mode: modes.size > 1 ? 'mixed' : ([...modes][0] ?? null),
  };
}

/** The owner has new versions of the item, or withdrew it. Until `imports` is loaded, only withdrawn is known. */
export function needsAttention(item: RepositoryItem, imports: Map<string, ImportInfo>): boolean {
  const h = hubSummary([item], imports);
  return !!h && (h.withdrawn > 0 || h.updates > 0);
}

/** Items whose pin status can change to `mode`: from the hub, not withdrawn, and not in that mode yet. */
export function canSwitchTo(mode: ImportInfo['mode'], items: RepositoryItem[], imports: Map<string, ImportInfo>): RepositoryItem[] {
  return items.filter((i) => {
    const imp = imports.get(i.id);
    return !!imp && !imp.deprecated && imp.mode !== mode;
  });
}
