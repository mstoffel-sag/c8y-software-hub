import { planRemoval, removalText } from './remove-items';
import { RepositoryItem } from './repository-groups';

const item = (over: Partial<RepositoryItem>): RepositoryItem => ({ id: '1', kind: 'software', name: 'a', versionCount: 1, legacy: false, ...over });
const hub = { catalogId: '42', merged: false, deprecated: false };
const local = item({ id: '1', name: 'mine' });
const fromHub = item({ id: '2', name: 'theirs', softwareType: 'apt', hub });
const merged = item({ id: '3', name: 'both', hub: { ...hub, merged: true } });

describe('planRemoval', () => {
  it('keeps combined items and their own versions by default', () => {
    const p = planRemoval([local, fromHub, merged], false);
    expect(p.remove.map((i) => i.id)).toEqual(['1', '2']);
    expect(p.unlink.map((i) => i.id)).toEqual(['3']);
  });

  it('deletes combined items only when asked to', () => {
    const p = planRemoval([merged], true);
    expect(p.remove).toEqual([merged]);
    expect(p.unlink).toEqual([]);
  });
});

describe('removalText', () => {
  it('warns that local packages are gone for good', () => {
    expect(removalText([local])).toContain('cannot be restored');
    expect(removalText([local])).not.toContain('added again');
  });

  it('says a hub package can be added again, unless it was withdrawn', () => {
    expect(removalText([fromHub])).toContain('theirs (apt)');
    expect(removalText([fromHub])).toContain('added again');
    expect(removalText([item({ hub: { ...hub, deprecated: true } })])).not.toContain('added again');
  });

  it('says a combined item stays', () => {
    expect(removalText([merged])).toContain('only the hub versions of both');
  });
});
