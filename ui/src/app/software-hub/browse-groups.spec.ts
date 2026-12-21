import { groupPackages, groupStatus, importCatalog, importable, removable, runLimited } from './browse-groups';
import { PackageSummary } from './hub.service';

const pkg = (over: Partial<PackageSummary>): PackageSummary => ({
  ownerTenant: 't1',
  sourceId: '1',
  name: 'tedge-command-plugin',
  kind: 'software',
  catalogs: [{ id: '42', name: 'ThinEdge' }],
  versionCount: 1,
  status: 'not_imported',
  ...over,
});

describe('groupPackages', () => {
  it('groups one name across software types, sorted by type', () => {
    const groups = groupPackages([
      pkg({ sourceId: '1', softwareType: 'rpm' }),
      pkg({ sourceId: '2', softwareType: 'apt' }),
      pkg({ sourceId: '3', softwareType: 'apk' }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].members.map((m) => m.softwareType)).toEqual(['apk', 'apt', 'rpm']);
  });

  it('keeps owners and kinds apart', () => {
    const groups = groupPackages([
      pkg({ sourceId: '1' }),
      pkg({ sourceId: '2', ownerTenant: 't2' }),
      pkg({ sourceId: '3', kind: 'firmware' }),
    ]);
    expect(groups).toHaveLength(3);
  });

  it('merges catalogs and device types of the members', () => {
    const [g] = groupPackages([
      pkg({ sourceId: '1', deviceType: 'thin-edge.io', catalogs: [{ id: '42', name: 'ThinEdge' }] }),
      pkg({ sourceId: '2', deviceType: 'thin-edge.io', catalogs: [{ id: '43', name: 'Edge' }] }),
    ]);
    expect(g.catalogs.map((c) => c.id)).toEqual(['42', '43']);
    expect(g.deviceTypes).toEqual(['thin-edge.io']);
  });
});

describe('groupStatus', () => {
  it('is partly imported when only some members are', () => {
    expect(groupStatus([{ status: 'imported' }, { status: 'not_imported' }])).toBe('partly_imported');
  });

  it('shows an update before anything else', () => {
    expect(groupStatus([{ status: 'not_imported' }, { status: 'update_available' }])).toBe('update_available');
  });

  it('is imported when every member is', () => {
    expect(groupStatus([{ status: 'imported' }, { status: 'imported' }])).toBe('imported');
  });
});

describe('importCatalog', () => {
  const p = { catalogs: [{ id: '42', name: 'A' }, { id: '43', name: 'B' }] };

  it('uses the filtered catalog when the package is in it', () => {
    expect(importCatalog(p, '43')).toBe('43');
  });

  it('falls back to the first catalog', () => {
    expect(importCatalog(p, '')).toBe('42');
    expect(importCatalog(p, '99')).toBe('42');
  });
});

describe('runLimited', () => {
  it('never runs more than the limit at once and keeps the order', async () => {
    let running = 0;
    let peak = 0;
    const out = await runLimited([1, 2, 3, 4, 5, 6], 2, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return n * 10;
    });
    expect(peak).toBe(2);
    expect(out).toEqual([10, 20, 30, 40, 50, 60]);
  });
});

describe('bulk actions', () => {
  it('imports only packages that are not imported', () => {
    expect(importable({ status: 'not_imported' })).toBe(true);
    expect(importable({ status: 'imported' })).toBe(false);
    expect(importable({ status: 'update_available' })).toBe(false);
  });
  it('removes only packages with a local item', () => {
    expect(removable({ localId: '42' })).toBe(true);
    expect(removable({})).toBe(false);
  });
});
