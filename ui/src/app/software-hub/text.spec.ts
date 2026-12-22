import { syncMessage } from './text';

describe('syncMessage', () => {
  it('lists added versions', () => {
    expect(syncMessage('a', { added: ['1.2', '1.3'], updatesAvailable: 0 })).toEqual({ type: 'success', text: 'a: added 1.2, 1.3.' });
  });

  it('says up to date only when nothing is missing', () => {
    expect(syncMessage('a', { added: [], updatesAvailable: 0 })).toEqual({ type: 'success', text: 'a is up to date.' });
  });

  it('names the missing subscription and what is waiting', () => {
    const m = syncMessage('a', { added: [], notSubscribed: true, updatesAvailable: 1 });
    expect(m.type).toBe('warning');
    expect(m.text).toContain('not subscribed');
    expect(m.text).toContain('1 new version.');
    expect(m.text).toContain('Catalogs tab');
  });

  it('warns about withdrawn packages and unreadable owners', () => {
    expect(syncMessage('a', { added: [], deprecated: true, updatesAvailable: 0 }).text).toContain('withdrew');
    expect(syncMessage('a', { added: [] }).text).toContain('could not read');
  });
});
