import { IManagedObject } from '@c8y/client';
import { ImportInfo } from './hub.service';
import { canSwitchTo, RepositoryItem, filterItems, groupItems, hubSummary, needsAttention, splitPatches, toRepositoryItem } from './repository-groups';

const item = (over: Partial<RepositoryItem>): RepositoryItem => ({ id: '1', kind: 'software', name: 'tedge-command-plugin', versionCount: 1, legacy: false, ...over });
const noFilter = { q: '', kind: '', softwareType: '', deviceType: '', origin: '' } as const;

describe('toRepositoryItem', () => {
  it('reads type, device type, versions and hub origin', () => {
    const mo = {
      id: 7,
      name: 'gittyup',
      softwareType: 'apt',
      c8y_Filter: { type: 'thin-edge.io' },
      childAdditions: { references: [{}, {}] },
      c8y_SoftwareHubSource: { sourceId: '9', catalogId: 42, merged: false },
    } as unknown as IManagedObject;
    expect(toRepositoryItem(mo)).toEqual({
      id: '7',
      kind: 'software',
      name: 'gittyup',
      description: undefined,
      softwareType: 'apt',
      deviceType: 'thin-edge.io',
      versionCount: 2,
      legacy: false,
      hub: { catalogId: '42', merged: false, deprecated: false },
    });
  });

  it('prefers the children count over the references', () => {
    expect(toRepositoryItem({ id: 1, name: 'a', childAdditions: { count: 3, references: [] } } as unknown as IManagedObject).versionCount).toBe(3);
  });

  it('treats an item with its own URL as legacy', () => {
    expect(toRepositoryItem({ id: 1, name: 'old', url: 'https://x/a.deb' } as unknown as IManagedObject).legacy).toBe(true);
  });
});

describe('groupItems', () => {
  it('puts one name with several software types in one row, sorted by type', () => {
    const groups = groupItems([item({ id: '1', softwareType: 'rpm' }), item({ id: '2', softwareType: 'apk' }), item({ id: '3', name: 'other' })]);
    expect(groups.map((g) => g.name)).toEqual(['tedge-command-plugin', 'other']);
    expect(groups[0].members.map((m) => m.softwareType)).toEqual(['apk', 'rpm']);
  });

  it('keeps two items of the same name and type as two members', () => {
    expect(groupItems([item({ id: '1', softwareType: 'apt' }), item({ id: '2', softwareType: 'apt' })])[0].members).toHaveLength(2);
  });
});

describe('groupItems across kinds', () => {
  it('keeps software and firmware of the same name in separate rows', () => {
    const groups = groupItems([item({ id: '1' }), item({ id: '2', kind: 'firmware' })]);
    expect(groups.map((g) => g.kind)).toEqual(['software', 'firmware']);
  });
});

describe('needsAttention', () => {
  const hub = { catalogId: '42', merged: false, deprecated: false };
  const info = (over: Partial<ImportInfo>) => ({ mode: 'pinned', updatesAvailable: 0, ...over }) as ImportInfo;

  it('is true for new versions and withdrawn packages only', () => {
    expect(needsAttention(item({ hub }), new Map([['1', info({ updatesAvailable: 1 })]]))).toBe(true);
    expect(needsAttention(item({ hub: { ...hub, deprecated: true } }), new Map())).toBe(true);
    expect(needsAttention(item({ hub }), new Map([['1', info({})]]))).toBe(false);
    expect(needsAttention(item({}), new Map())).toBe(false);
  });
});

describe('filterItems', () => {
  const items = [
    item({ id: '1', softwareType: 'apt', hub: { catalogId: '42', merged: false, deprecated: false } }),
    item({ id: '2', softwareType: 'apk' }),
    item({ id: '3', name: 'nodered', softwareType: 'container-group', description: 'Flow editor' }),
  ];

  it('filters single items, so a type filter leaves that type in the row', () => {
    expect(filterItems(items, { ...noFilter, softwareType: 'apk' }).map((i) => i.id)).toEqual(['2']);
  });

  it('filters by kind', () => {
    const both = [item({ id: '1' }), item({ id: '2', kind: 'firmware' })];
    expect(filterItems(both, { ...noFilter, kind: 'firmware' }).map((i) => i.id)).toEqual(['2']);
  });

  it('separates local items from hub items', () => {
    expect(filterItems(items, { ...noFilter, origin: 'hub' }).map((i) => i.id)).toEqual(['1']);
    expect(filterItems(items, { ...noFilter, origin: 'local' }).map((i) => i.id)).toEqual(['2', '3']);
  });

  it('searches name and description, any case', () => {
    expect(filterItems(items, { ...noFilter, q: 'FLOW' }).map((i) => i.id)).toEqual(['3']);
  });
});

describe('splitPatches', () => {
  it('counts firmware patches apart from base versions', () => {
    const patch = { c8y_Patch: { dependency: '1.0' }, additionParents: { references: [{ managedObject: { id: 1 } }] } } as unknown as IManagedObject;
    const [a, b] = splitPatches([item({ id: '1', versionCount: 3 }), item({ id: '2', versionCount: 2 })], [patch, patch]);
    expect([a.versionCount, a.patchCount]).toEqual([1, 2]);
    expect([b.versionCount, b.patchCount]).toEqual([2, undefined]);
  });
});

describe('hubSummary', () => {
  const hub = { catalogId: '42', merged: false, deprecated: false };
  const info = (over: Partial<ImportInfo>) => ({ mode: 'pinned', updatesAvailable: 0, ...over }) as ImportInfo;

  it('is null for a row of local items', () => {
    expect(hubSummary([item({})], new Map())).toBeNull();
  });

  it('adds up updates and reports mixed modes', () => {
    const members = [item({ id: '1', hub }), item({ id: '2', hub }), item({ id: '3' })];
    const imports = new Map([['1', info({ updatesAvailable: 2 })], ['2', info({ mode: 'follow', updatesAvailable: 1 })]]);
    expect(hubSummary(members, imports)).toEqual({ withdrawn: 0, updates: 3, mode: 'mixed' });
  });

  it('does not offer updates of a withdrawn package', () => {
    const imports = new Map([['1', info({ deprecated: true, updatesAvailable: 2 })]]);
    expect(hubSummary([item({ id: '1', hub })], imports)).toEqual({ withdrawn: 1, updates: 0, mode: 'pinned' });
  });

  it('shows a withdrawn item before the imports are loaded', () => {
    expect(hubSummary([item({ id: '1', hub: { ...hub, deprecated: true } })], new Map())).toEqual({ withdrawn: 1, updates: 0, mode: null });
  });
});

describe('canSwitchTo', () => {
  const info = (over: Partial<ImportInfo>) => ({ mode: 'pinned', ...over }) as ImportInfo;
  const items = ['pinned', 'unpinned', 'withdrawn', 'local'].map((id) => ({ id, kind: 'software', name: id, versionCount: 1, legacy: false }) as RepositoryItem);
  const imports = new Map([['pinned', info({})], ['unpinned', info({ mode: 'follow' })], ['withdrawn', info({ deprecated: true })]]);

  it('leaves out local, withdrawn and already matching items', () => {
    expect(canSwitchTo('follow', items, imports).map((i) => i.id)).toEqual(['pinned']);
    expect(canSwitchTo('pinned', items, imports).map((i) => i.id)).toEqual(['unpinned']);
  });
});
