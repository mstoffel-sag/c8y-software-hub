import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Tab, TabFactory, gettext } from '@c8y/ngx-components';

export const HUB_ROOT = 'software-hub';

/** Catalogs, Browse and Imported as tabs of the Software hub view. */
@Injectable()
export class SoftwareHubTabFactory implements TabFactory {
  private router = inject(Router);

  get(): Tab[] {
    if (!this.router.url.startsWith(`/${HUB_ROOT}/`)) return [];
    return [
      { path: `${HUB_ROOT}/browse`, label: gettext('Browse'), icon: 'search', priority: 30 },
      { path: `${HUB_ROOT}/catalogs`, label: gettext('Catalogs'), icon: 'book', priority: 20 },
      { path: `${HUB_ROOT}/imported`, label: gettext('Imported'), icon: 'download', priority: 10 },
    ] as Tab[];
  }
}
