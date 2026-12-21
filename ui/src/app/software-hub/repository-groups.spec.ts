import { IManagedObject } from '@c8y/client';
import { SoftwareItem, filterSoftware, groupSoftware, toSoftwareItem } from './repository-groups';

const item = (over: Partial<SoftwareItem>): SoftwareItem => ({ id: '1', name: 'tedge-command-plugin', versionCount: 1, legacy: false, ...over });
const noFilter = { q: '', softwareType: '', deviceType: '', origin: '' } as const;

describe('toSoftwareItem', () => {
  it('reads type, device type, versions and hub origin', () => {
    const mo = {
      id: 7,
      name: 'gittyup',
      softwareType: 'apt',
      c8y_Filter: { type: 'thin-edge.io' },
      childAdditions: { references: [{}, {}] },
      c8y_SoftwareHubSource: { sourceId: '9', catalogId: 42, merged: false },
    } as unknown as IManagedObject;
    expect(toSoftwareItem(mo)).toEqual({
      id: '7',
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
    expect(toSoftwareItem({ id: 1, name: 'a', childAdditions: { count: 3, references: [] } } as unknown as IManagedObject).versionCount).toBe(3);
  });

  it('treats an item with its own URL as legacy', () => {
    expect(toSoftwareItem({ id: 1, name: 'old', url: 'https://x/a.deb' } as unknown as IManagedObject).legacy).toBe(true);
  });
});

describe('groupSoftware', () => {
  it('puts one name with several software types in one row, sorted by type', () => {
    const groups = groupSoftware([item({ id: '1', softwareType: 'rpm' }), item({ id: '2', softwareType: 'apk' }), item({ id: '3', name: 'other' })]);
    expect(groups.map((g) => g.name)).toEqual(['tedge-command-plugin', 'other']);
    expect(groups[0].members.map((m) => m.softwareType)).toEqual(['apk', 'rpm']);
  });

  it('keeps two items of the same name and type as two members', () => {
    expect(groupSoftware([item({ id: '1', softwareType: 'apt' }), item({ id: '2', softwareType: 'apt' })])[0].members).toHaveLength(2);
  });
});

describe('filterSoftware', () => {
  const items = [
    item({ id: '1', softwareType: 'apt', hub: { catalogId: '42', merged: false, deprecated: false } }),
    item({ id: '2', softwareType: 'apk' }),
    item({ id: '3', name: 'nodered', softwareType: 'container-group', description: 'Flow editor' }),
  ];

  it('filters single items, so a type filter leaves that type in the row', () => {
    expect(filterSoftware(items, { ...noFilter, softwareType: 'apk' }).map((i) => i.id)).toEqual(['2']);
  });

  it('separates local items from hub items', () => {
    expect(filterSoftware(items, { ...noFilter, origin: 'hub' }).map((i) => i.id)).toEqual(['1']);
    expect(filterSoftware(items, { ...noFilter, origin: 'local' }).map((i) => i.id)).toEqual(['2', '3']);
  });

  it('searches name and description, any case', () => {
    expect(filterSoftware(items, { ...noFilter, q: 'FLOW' }).map((i) => i.id)).toEqual(['3']);
  });
});
