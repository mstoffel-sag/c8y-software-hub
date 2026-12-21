import { Subject } from 'rxjs';

const KEY = 'software-hub.softwareList';

/** Which list Management > Software repository shows, kept per browser. */
export const softwareListPrefs = {
  classic(): boolean {
    try {
      return localStorage.getItem(KEY) === 'classic';
    } catch {
      return false;
    }
  },
  set(view: 'grouped' | 'classic') {
    try {
      if (view === 'classic') localStorage.setItem(KEY, 'classic');
      else localStorage.removeItem(KEY);
    } catch {
      /* private mode: the choice lasts until the next reload */
    }
    this.changed.next(view);
  },
  changed: new Subject<'grouped' | 'classic'>(),
};
