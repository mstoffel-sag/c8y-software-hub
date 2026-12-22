import { ImportInfo, SyncOutcome } from './hub.service';

/**
 * The only words for the update mode: a pinned package keeps its versions, one that isn't pinned gets the
 * owner's new versions automatically. The API calls the latter "follow".
 */
export const PIN_STATUS: Record<ImportInfo['mode'] | 'mixed', string> = { pinned: 'Pinned', follow: 'Not pinned', mixed: 'Partly pinned' };

/** "1 version", "3 versions", "the 2 hub versions" style counts for dialogs. */
export function versionsText(n: number, noun: string) {
  return `${n === 1 ? 'its' : `the ${n}`} ${noun}${n === 1 ? '' : 's'}`;
}

/** What to tell the user after Sync now; a warning when the package can't be kept up to date. */
export function syncMessage(name: string, r: Pick<SyncOutcome, 'added' | 'deprecated' | 'notSubscribed' | 'updatesAvailable'>): { type: 'success' | 'warning'; text: string } {
  if (r.added.length) return { type: 'success', text: `${name}: added ${r.added.join(', ')}.` };
  if (r.deprecated) return { type: 'warning', text: `${name}: the owner withdrew or deleted this package, so there are no new versions to add.` };
  if (r.notSubscribed) {
    const n = r.updatesAvailable;
    const waiting = n ? ` The owner has ${n} new ${n === 1 ? 'version' : 'versions'}.` : '';
    return { type: 'warning', text: `${name}: nothing added, because this tenant is not subscribed to a catalog with this package.${waiting} Subscribe on the Catalogs tab to get new versions.` };
  }
  if (r.updatesAvailable === undefined) return { type: 'warning', text: `${name}: could not read the versions at the owner. Try again later.` };
  if (r.updatesAvailable) return { type: 'warning', text: `${name}: nothing added, because this item already has its own versions with the same numbers.` };
  return { type: 'success', text: `${name} is up to date.` };
}
