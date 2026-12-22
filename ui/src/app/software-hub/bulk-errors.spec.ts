import { bulkErrorText, isSignedOut } from './bulk-errors';
import { HubError } from './hub.service';

const platform = (status: number, message: string) => ({ res: { status }, data: { message } });
const many = (n: number, error: unknown) => Array.from({ length: n }, (_, i) => ({ label: `p${i + 1}`, error }));

describe('isSignedOut', () => {
  it('recognizes 401 from the hub and from the platform client', () => {
    expect(isSignedOut(new HubError(401, 'x'))).toBe(true);
    expect(isSignedOut(platform(401, 'x'))).toBe(true);
    expect(isSignedOut(platform(403, 'x'))).toBe(false);
    expect(isSignedOut(new Error('x'))).toBe(false);
  });
});

describe('bulkErrorText', () => {
  it('says once that the user is signed out, without a list of packages', () => {
    const text = bulkErrorText('remove', many(100, platform(401, 'Full authentication is required to access this resource')));
    expect(text).toBe('Could not remove 100 packages, because you are no longer signed in. Reload the page, sign in and try again.');
  });

  it('names each reason once and shortens long lists', () => {
    const text = bulkErrorText('remove', [...many(7, platform(403, 'Access is denied')), { label: 'other', error: new HubError(500, 'boom') }]);
    expect(text).toBe('Could not remove 8 packages. p1, p2, p3, p4, p5 and 2 more: Access is denied; other: boom');
  });
});
