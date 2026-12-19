import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Tab, TabFactory, gettext } from '@c8y/ngx-components';
import { HubService } from './hub.service';

export const HUB_ROOT = 'software-hub';

/**
 * Tabs of the Software hub view. A catalog owner gets My catalogs; a subscriber gets Browse,
 * Catalogs and Imported. In enterprise mode a tenant is one or the other, never both.
 */
@Injectable()
export class SoftwareHubTabFactory implements TabFactory {
  private router = inject(Router);
  private hub = inject(HubService);

  async get(): Promise<Tab[]> {
    if (!this.router.url.startsWith(`/${HUB_ROOT}/`)) return [];
    if ((await this.hub.owner()).owner) {
      return [{ path: `${HUB_ROOT}/my-catalogs`, label: gettext('My catalogs'), icon: 'book', priority: 40 }] as Tab[];
    }
    return [
      { path: `${HUB_ROOT}/browse`, label: gettext('Browse'), icon: 'search', priority: 30 },
      { path: `${HUB_ROOT}/catalogs`, label: gettext('Catalogs'), icon: 'book', priority: 20 },
      { path: `${HUB_ROOT}/imported`, label: gettext('Imported'), icon: 'download', priority: 10 },
    ] as Tab[];
  }
}

/** Opens My catalogs for an owner and Browse for everyone else. */
export const hubStartGuard = async () => {
  const hub = inject(HubService);
  const router = inject(Router);
  const { owner } = await hub.owner();
  return router.parseUrl(`/${HUB_ROOT}/${owner ? 'my-catalogs' : 'browse'}`);
};
