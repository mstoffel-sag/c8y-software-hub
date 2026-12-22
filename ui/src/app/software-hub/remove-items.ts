import { ModalService, Status } from '@c8y/ngx-components';
import { RepositoryItem } from './repository-groups';

export interface RemovePlan {
  /** Deleted with all their versions. */
  remove: RepositoryItem[];
  /** Combined items that only lose their hub versions. */
  unlink: RepositoryItem[];
}

/** Splits what to remove: items combined with hub versions stay, unless `everything` is set. */
export function planRemoval(items: RepositoryItem[], everything: boolean): RemovePlan {
  const keep = (i: RepositoryItem) => !everything && !!i.hub?.merged;
  return { remove: items.filter((i) => !keep(i)), unlink: items.filter(keep) };
}

export const itemLabel = (i: RepositoryItem) => {
  const type = i.kind === 'software' ? i.softwareType : i.deviceType;
  return `${i.name}${type ? ` (${type})` : ''}`;
};

/** What the dialog says before anything is removed. */
export function removalText(items: RepositoryItem[]): string {
  const { remove, unlink } = planRemoval(items, false);
  const names = (list: RepositoryItem[]) => list.slice(0, 5).map(itemLabel).join(', ') + (list.length > 5 ? ` and ${list.length - 5} more` : '');
  const parts: string[] = [];
  if (remove.length) {
    parts.push(`This deletes ${names(remove)} with all versions${remove.some((i) => i.kind === 'firmware') ? ' and patches' : ''} from this tenant. Devices can no longer install ${remove.length === 1 ? 'it' : 'them'}.`);
  }
  if (unlink.length) {
    parts.push(`This removes only the hub versions of ${names(unlink)}. ${unlink.length === 1 ? 'The item and its' : 'The items and their'} own versions stay.`);
  }
  if (remove.some((i) => !i.hub)) parts.push('Local packages cannot be restored.');
  if (remove.some((i) => i.hub && !i.hub.deprecated)) parts.push('Packages from the hub can be added again while their catalog offers them.');
  return parts.join(' ');
}

/** Asks before packages are removed; null when the user cancels. */
export async function confirmRemoval(modal: ModalService, items: RepositoryItem[]): Promise<RemovePlan | null> {
  const merged = items.some((i) => i.hub?.merged);
  try {
    const answer = await modal.confirm(
      items.length === 1 ? 'Remove package' : `Remove ${items.length} packages`,
      removalText(items),
      Status.DANGER,
      { ok: 'Remove', cancel: 'Cancel' },
      merged ? { everything: { text: 'Also delete own versions of packages combined with hub versions', checked: false } } : undefined,
    );
    return planRemoval(items, typeof answer === 'object' && !!answer.confirmOptions?.['everything']);
  } catch {
    return null;
  }
}

