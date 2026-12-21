import { PackageSummary } from './hub.service';

/**
 * One row in Browse: the packages of one owner with the same kind and name, one per software type
 * (apt, apk, rpm for the same thin-edge.io plugin). A package with one type is a group of one.
 */
export interface PackageGroup {
  key: string;
  name: string;
  kind: PackageSummary['kind'];
  ownerTenant: string;
  description?: string;
  curated: boolean;
  /** Sorted by software type. */
  members: PackageSummary[];
  catalogs: { id: string; name: string }[];
  deviceTypes: string[];
  status: GroupStatus;
}

export type GroupStatus = PackageSummary['status'] | 'partly_imported';

export const groupKey = (p: Pick<PackageSummary, 'ownerTenant' | 'kind' | 'name'>) => `${p.ownerTenant}|${p.kind}|${p.name}`;

export const packageKey = (p: Pick<PackageSummary, 'ownerTenant' | 'sourceId'>) => `${p.ownerTenant}|${p.sourceId}`;

/** Groups packages by owner, kind and name, keeping the order in which each group first appears. */
export function groupPackages(packages: PackageSummary[]): PackageGroup[] {
  const byKey = new Map<string, PackageSummary[]>();
  for (const p of packages) {
    const k = groupKey(p);
    const list = byKey.get(k);
    if (list) list.push(p);
    else byKey.set(k, [p]);
  }
  return [...byKey].map(([key, list]) => {
    const members = [...list].sort((a, b) => (a.softwareType ?? '').localeCompare(b.softwareType ?? ''));
    const catalogs = new Map<string, string>();
    members.forEach((m) => m.catalogs.forEach((c) => catalogs.set(c.id, c.name)));
    const first = members[0];
    return {
      key,
      name: first.name,
      kind: first.kind,
      ownerTenant: first.ownerTenant,
      description: members.find((m) => m.description)?.description,
      curated: members.some((m) => m.curated),
      members,
      catalogs: [...catalogs].map(([id, name]) => ({ id, name })),
      deviceTypes: [...new Set(members.map((m) => m.deviceType).filter(Boolean) as string[])],
      status: groupStatus(members),
    };
  });
}

/** Update available wins; otherwise imported only when every member is. */
export function groupStatus(members: Pick<PackageSummary, 'status'>[]): GroupStatus {
  if (members.some((m) => m.status === 'update_available')) return 'update_available';
  const imported = members.filter((m) => m.status === 'imported').length;
  if (imported === members.length) return 'imported';
  return imported ? 'partly_imported' : 'not_imported';
}

/** Packages that are not imported yet: what Import selected acts on. */
export const importable = (p: Pick<PackageSummary, 'status'>) => p.status === 'not_imported';

/** Packages with a local item in this tenant: what Remove selected acts on. */
export const removable = (p: Pick<PackageSummary, 'localId'>) => !!p.localId;

/** The catalog an import is recorded against: the filtered catalog when the package is in it, else its first. */
export function importCatalog(p: Pick<PackageSummary, 'catalogs'>, filterCatalog: string): string | undefined {
  if (filterCatalog && p.catalogs.some((c) => c.id === filterCatalog)) return filterCatalog;
  return p.catalogs[0]?.id;
}

/** Runs `task` over `items` with at most `limit` running at once; results keep the input order. */
export async function runLimited<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await task(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
