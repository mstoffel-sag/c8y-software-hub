import { ModalService, Status } from '@c8y/ngx-components';
import { ImportInfo } from './hub.service';
import { versionsText } from './text';

/** Asks before an import is removed; false when the user cancels. */
export async function confirmRemoveImport(modal: ModalService, i: Pick<ImportInfo, 'name' | 'merged' | 'versions'>): Promise<boolean> {
  const what = i.merged
    ? `This removes ${versionsText(i.versions.length, 'hub version')} from "${i.name}". The item and its own versions stay.`
    : `This deletes "${i.name}" and ${versionsText(i.versions.length, 'version')} from this tenant's repository. Devices can no longer install them.`;
  try {
    await modal.confirm('Remove import', what, Status.DANGER, { ok: 'Remove', cancel: 'Cancel' });
    return true;
  } catch {
    return false;
  }
}
